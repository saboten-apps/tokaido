// 広重風のリアルな木（松・杉）の手続き型生成モジュール。
// ?trees=real（かつ ?lite=1 でない）のときだけ動的 import() で読み込まれる。
// 幹・枝・小枝を再帰的に生成し、平たい雲状の葉群（松）や段状の枝葉（杉）を
// 3段 toon 材質＋頂点カラーで表現する。輪郭線（墨の細い線）は幹と枝にだけ引き、葉には引かない。

import * as THREE from 'three'

export interface TreeCtx {
  g: THREE.Group
  rand: () => number
  mood: string
  gradientMap: THREE.DataTexture | null
  effects: Array<(t: number, dt: number) => void>
}

export interface RealTreeKit {
  buildBigPine(c: TreeCtx, variant?: string): void
  buildPineLane(c: TreeCtx): void
  buildCedar(c: TreeCtx): void
  buildPine(c: TreeCtx, x: number, z: number, h: number): void
}

interface TreeArchetype {
  wood: THREE.BufferGeometry
  foliage: THREE.BufferGeometry
}

interface Placement {
  variant: number
  matrix: THREE.Matrix4
  tint: number
}

// 決定的な擬似乱数（archetype の形を毎回安定させるため Math.random は使わない）
function seededRng(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** 複数の図形を 1 つの BufferGeometry（頂点カラー付き）にまとめるビルダー */
class GeomBuf {
  pos: number[] = []
  norm: number[] = []
  col: number[] = []
  idx: number[] = []
  private tmpCol = new THREE.Color()

  pushVertex(x: number, y: number, z: number, nx: number, ny: number, nz: number, r: number, g: number, b: number): number {
    const id = this.pos.length / 3
    this.pos.push(x, y, z)
    this.norm.push(nx, ny, nz)
    this.col.push(r, g, b)
    return id
  }

  pushTri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c)
  }

  /** 折れ線に沿って細くなる管（幹・枝・小枝）を追加。平行移動フレームでねじれを防ぐ */
  addTube(
    pts: THREE.Vector3[],
    radii: number[],
    radialSegs: number,
    baseColorHex: number,
    tipColorHex: number,
    flareBase = false,
  ): void {
    if (pts.length < 2) return
    const cBase = new THREE.Color(baseColorHex)
    const cTip = new THREE.Color(tipColorHex)
    const cCur = new THREE.Color()

    const tan = new THREE.Vector3()
    const normal = new THREE.Vector3()
    const binormal = new THREE.Vector3()
    const prevTan = new THREE.Vector3()
    const axis = new THREE.Vector3()

    const rings: number[][] = []
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]
      if (i === 0) {
        tan.subVectors(pts[1], pts[0]).normalize()
      } else if (i === pts.length - 1) {
        tan.subVectors(pts[i], pts[i - 1]).normalize()
      } else {
        tan.subVectors(pts[i + 1], pts[i - 1]).normalize()
      }

      if (i === 0) {
        const upRef = Math.abs(tan.y) < 0.92 ? new THREE.Vector3(0, 1, 0) : new THREE.Vector3(1, 0, 0)
        normal.crossVectors(tan, upRef).normalize()
        binormal.crossVectors(tan, normal).normalize()
      } else {
        const dot = Math.max(-1, Math.min(1, prevTan.dot(tan)))
        if (dot < 0.9999) {
          axis.crossVectors(prevTan, tan)
          if (axis.lengthSq() > 1e-8) {
            axis.normalize()
            const angle = Math.acos(dot)
            normal.applyAxisAngle(axis, angle).normalize()
            binormal.crossVectors(tan, normal).normalize()
          }
        }
      }
      prevTan.copy(tan)

      const t = i / (pts.length - 1)
      cCur.copy(cBase).lerp(cTip, t)
      const rBase = radii[i]
      const ring: number[] = []
      for (let k = 0; k < radialSegs; k++) {
        const a = (k / radialSegs) * Math.PI * 2
        const ca = Math.cos(a)
        const sa = Math.sin(a)
        // 根元の張り（松の根上がり・力強い幹元）
        const flare = flareBase && i === 0 ? 1.4 + 0.16 * Math.cos(a * 3) : flareBase && i === 1 ? 1.08 : 1.0
        const r = rBase * flare
        const nx = normal.x * ca + binormal.x * sa
        const ny = normal.y * ca + binormal.y * sa
        const nz = normal.z * ca + binormal.z * sa
        ring.push(this.pushVertex(p.x + nx * r, p.y + ny * r, p.z + nz * r, nx, ny, nz, cCur.r, cCur.g, cCur.b))
      }
      rings.push(ring)
    }

    for (let i = 0; i < rings.length - 1; i++) {
      const r0 = rings[i]
      const r1 = rings[i + 1]
      for (let k = 0; k < radialSegs; k++) {
        const kn = (k + 1) % radialSegs
        this.pushTri(r0[k], r0[kn], r1[kn])
        this.pushTri(r0[k], r1[kn], r1[k])
      }
    }

    // 先端を閉じる
    const lastRing = rings[rings.length - 1]
    const lastPt = pts[pts.length - 1]
    const capIdx = this.pushVertex(lastPt.x, lastPt.y, lastPt.z, tan.x, tan.y, tan.z, cTip.r, cTip.g, cTip.b)
    for (let k = 0; k < radialSegs; k++) {
      const kn = (k + 1) % radialSegs
      this.pushTri(lastRing[k], lastRing[kn], capIdx)
    }
  }

  /**
   * 広重風の松の葉の「かたまり」（玉散らし・平たい雲のような塊）を追加。
   * 下面は平たく、上面はふっくらした波形の段（近景 18 三角形・遠景 10 三角形）。
   */
  addPinePad(
    center: THREE.Vector3,
    rx: number,
    ry: number,
    rz: number,
    tiltX: number,
    tiltZ: number,
    yaw: number,
    colorHex: number,
    phase: number,
    detailed: boolean,
  ): void {
    this.tmpCol.setHex(colorHex)
    const { r, g, b } = this.tmpCol
    const euler = new THREE.Euler(tiltX, yaw, tiltZ, 'YXZ')
    const v = new THREE.Vector3()
    const n = new THREE.Vector3()

    const put = (lx: number, ly: number, lz: number, nx: number, ny: number, nz: number): number => {
      v.set(lx, ly, lz).applyEuler(euler).add(center)
      n.set(nx, ny, nz).normalize().applyEuler(euler)
      return this.pushVertex(v.x, v.y, v.z, n.x, n.y, n.z, r, g, b)
    }

    const segs = detailed ? 5 : 5
    const bot = put(0, -ry * 0.22, 0, 0, -1, 0)
    const top = put(0, ry * 0.9, 0, 0, 1, 0)

    if (!detailed) {
      // 遠景 LOD：波形 1 段（10 三角形）
      const ring: number[] = []
      for (let k = 0; k < segs; k++) {
        const a = (k / segs) * Math.PI * 2
        const lobe = 1 + 0.14 * Math.sin(a * 3 + phase)
        const ca = Math.cos(a)
        const sa = Math.sin(a)
        ring.push(put(ca * rx * lobe, ry * 0.08, sa * rz * lobe, ca * 0.85, 0.35, sa * 0.85))
      }
      for (let k = 0; k < segs; k++) {
        const kn = (k + 1) % segs
        this.pushTri(bot, ring[kn], ring[k])
        this.pushTri(ring[k], ring[kn], top)
      }
      return
    }

    // 近景・中景：2段の雲状ドーム（20 三角形）
    const lower: number[] = []
    const upper: number[] = []
    for (let k = 0; k < segs; k++) {
      const a = (k / segs) * Math.PI * 2
      const lobe1 = 1 + 0.15 * Math.sin(a * 3 + phase)
      const lobe2 = 0.74 + 0.1 * Math.cos(a * 2 - phase)
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      lower.push(put(ca * rx * lobe1, -ry * 0.05, sa * rz * lobe1, ca * 0.9, -0.15, sa * 0.9))
      upper.push(put(ca * rx * lobe2, ry * 0.54, sa * rz * lobe2, ca * 0.62, 0.72, sa * 0.62))
    }

    for (let k = 0; k < segs; k++) {
      const kn = (k + 1) % segs
      this.pushTri(bot, lower[kn], lower[k])
      this.pushTri(lower[k], lower[kn], upper[kn])
      this.pushTri(lower[k], upper[kn], upper[k])
      this.pushTri(upper[k], upper[kn], top)
    }
  }

  /**
   * 杉の段状の枝葉（わずかに垂れ、先が少し反る扇状の葉群）を追加（8 三角形）。
   */
  addCedarFrond(
    origin: THREE.Vector3,
    yaw: number,
    len: number,
    width: number,
    droop: number,
    colorHex: number,
  ): void {
    this.tmpCol.setHex(colorHex)
    const { r, g, b } = this.tmpCol
    const cy = Math.cos(yaw)
    const sy = Math.sin(yaw)

    const put = (fwd: number, up: number, side: number, nf: number, nu: number, ns: number): number => {
      const wx = origin.x + cy * fwd - sy * side
      const wy = origin.y + up
      const wz = origin.z + sy * fwd + cy * side
      const wnx = cy * nf - sy * ns
      const wny = nu
      const wnz = sy * nf + cy * ns
      const nl = Math.hypot(wnx, wny, wnz) || 1
      return this.pushVertex(wx, wy, wz, wnx / nl, wny / nl, wnz / nl, r, g, b)
    }

    const pBase = put(0, 0.12, 0, -0.2, 0.9, 0)
    const pMidTop = put(len * 0.5, -droop * 0.3 + width * 0.28, 0, 0.1, 0.98, 0)
    const pMidBot = put(len * 0.5, -droop * 0.68 - width * 0.16, 0, 0.1, -0.95, 0)
    const pMidL = put(len * 0.56, -droop * 0.52, -width * 0.6, 0.1, 0.25, -0.9)
    const pMidR = put(len * 0.56, -droop * 0.52, width * 0.6, 0.1, 0.25, 0.9)
    const pTip = put(len, -droop * 0.72 + 0.14, 0, 0.75, 0.6, 0)

    this.pushTri(pBase, pMidL, pMidTop)
    this.pushTri(pBase, pMidTop, pMidR)
    this.pushTri(pMidTop, pMidL, pTip)
    this.pushTri(pMidTop, pTip, pMidR)
    this.pushTri(pBase, pMidBot, pMidL)
    this.pushTri(pBase, pMidR, pMidBot)
    this.pushTri(pMidBot, pTip, pMidL)
    this.pushTri(pMidBot, pMidR, pTip)
  }

  toGeometry(): THREE.BufferGeometry {
    const geo = new THREE.BufferGeometry()
    geo.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3))
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(this.norm, 3))
    geo.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3))
    geo.setIndex(this.idx)
    geo.userData.noOutline = true
    return geo
  }
}

// 広重風の松・杉の色（濃淡4色）
const PINE_GREENS = [0x173623, 0x224c31, 0x2f603d, 0x41744a] as const
const PINE_WINTER_GREENS = [0x163122, 0x20442d, 0x2b5537, 0x386643] as const
const CEDAR_GREENS = [0x153121, 0x1e432d, 0x285538, 0x346644] as const

const BARK_PINE_BASE = 0x3b2618
const BARK_PINE_TIP = 0x573a26
const BARK_CEDAR_BASE = 0x462d1e
const BARK_CEDAR_TIP = 0x5c3c27

interface PineSpec {
  seed: number
  height: number
  baseRadius: number
  leanX: number
  leanZ: number
  swayS: number
  forkCrown: boolean
  boughCount: number
  boughStartFrac: number
  heroReachX?: number
  detailed: boolean
  winter?: boolean
  snow?: boolean
}

/** 枝先に松の葉のかたまり（3個の重なる平たい雲：濃淡3段）を置く */
function addPineCloudCluster(
  foliage: GeomBuf,
  center: THREE.Vector3,
  radius: number,
  rand: () => number,
  palette: readonly number[],
  detailed: boolean,
  snow: boolean,
): void {
  if (!detailed) {
    const col = palette[1 + Math.floor(rand() * 2)]
    foliage.addPinePad(center, radius * 1.25, radius * 0.44, radius * 1.05, 0, 0, rand() * Math.PI * 2, col, rand() * 6, false)
    return
  }

  // 下段の濃い影パッド
  foliage.addPinePad(
    new THREE.Vector3(center.x, center.y - radius * 0.14, center.z),
    radius * 1.12,
    radius * 0.36,
    radius * 0.96,
    (rand() - 0.5) * 0.12,
    (rand() - 0.5) * 0.12,
    rand() * Math.PI * 2,
    palette[0],
    rand() * 6,
    true,
  )

  // 中〜上段の2枚の雲パッド（濃淡を塊ごとに変える）
  for (let i = 0; i < 2; i++) {
    const a = i * Math.PI + rand() * 1.1
    const dist = radius * (0.28 + rand() * 0.22)
    const ox = Math.cos(a) * dist
    const oz = Math.sin(a) * dist
    const oy = (i === 1 ? 0.24 : 0.05) * radius
    const sc = i === 1 ? 0.76 + rand() * 0.14 : 0.88 + rand() * 0.16
    const colIdx = i === 1 ? (rand() < 0.5 ? 3 : 2) : 1
    foliage.addPinePad(
      new THREE.Vector3(center.x + ox, center.y + oy, center.z + oz),
      radius * sc * 1.1,
      radius * sc * 0.4,
      radius * sc * 0.94,
      (rand() - 0.5) * 0.14,
      (rand() - 0.5) * 0.14,
      rand() * Math.PI * 2,
      palette[colIdx],
      rand() * 6,
      true,
    )
  }

  if (snow && rand() < 0.7) {
    foliage.addPinePad(
      new THREE.Vector3(center.x, center.y + radius * 0.34, center.z),
      radius * 0.8,
      radius * 0.24,
      radius * 0.72,
      0,
      0,
      rand() * Math.PI * 2,
      0xeaf2f8,
      rand() * 6,
      false,
    )
  }
}

/** 再帰的に松の枝→小枝を伸ばし、枝先に雲状の葉を付ける */
function growPineBranch(
  wood: GeomBuf,
  foliage: GeomBuf,
  origin: THREE.Vector3,
  dir: THREE.Vector3,
  length: number,
  radiusStart: number,
  depth: number,
  maxDepth: number,
  rand: () => number,
  palette: readonly number[],
  detailed: boolean,
  snow: boolean,
): void {
  const segs = depth === 1 ? (detailed ? 3 : 2) : 2
  const pts: THREE.Vector3[] = [origin.clone()]
  const radii: number[] = [radiusStart]
  const cur = origin.clone()
  const stepDir = dir.clone().normalize()

  for (let s = 1; s <= segs; s++) {
    const u = s / segs
    // 松の枝は一度わずかに垂れ、先が少し上を向く（J字・横張り）
    const curveY = u < 0.6 ? -0.06 : 0.16
    stepDir.y += curveY
    stepDir.x += (rand() - 0.5) * 0.12
    stepDir.z += (rand() - 0.5) * 0.12
    stepDir.normalize()
    cur.addScaledVector(stepDir, length / segs)
    pts.push(cur.clone())
    radii.push(Math.max(0.032, radiusStart * (1 - u * 0.62)))
  }

  wood.addTube(pts, radii, 4, BARK_PINE_BASE, BARK_PINE_TIP, false)

  if (depth < maxDepth) {
    // 小枝を分岐し、小枝先に葉のかたまりを置く（三角形を抑えつつ自然な広がり）
    const subCount = detailed ? 2 : 1
    for (let k = 0; k < subCount; k++) {
      const attachIdx = Math.max(1, Math.min(pts.length - 1, Math.floor(pts.length * (0.55 + k * 0.35))))
      const sideSign = k % 2 === 0 ? 1 : -1
      const yawOff = sideSign * (0.48 + rand() * 0.42)
      const subDir = stepDir.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), yawOff)
      subDir.y = Math.max(0.08, Math.min(0.4, subDir.y + 0.14))
      subDir.normalize()
      growPineBranch(
        wood,
        foliage,
        pts[attachIdx],
        subDir,
        length * (0.48 + rand() * 0.16),
        radii[attachIdx] * 0.72,
        depth + 1,
        maxDepth,
        rand,
        palette,
        detailed,
        snow,
      )
    }
    return
  }

  const padRadius = (depth === 1 ? 1.32 : 1.08) * (0.88 + rand() * 0.28)
  const tipPos = pts[pts.length - 1].clone()
  tipPos.y += padRadius * 0.12
  addPineCloudCluster(foliage, tipPos, padRadius, rand, palette, detailed, snow)
}

/** 1 種類の松（クロマツ）の原型を生成 */
function buildPineArchetype(spec: PineSpec): TreeArchetype {
  const rand = seededRng(spec.seed)
  const wood = new GeomBuf()
  const foliage = new GeomBuf()
  const palette = spec.winter ? PINE_WINTER_GREENS : PINE_GREENS
  const snow = Boolean(spec.snow)

  // 1. 曲がりのある主幹（S字・風による傾き・根元の張り）
  const trunkSegs = spec.detailed ? 5 : 3
  const trunkPts: THREE.Vector3[] = []
  const trunkRadii: number[] = []
  for (let i = 0; i <= trunkSegs; i++) {
    const u = i / trunkSegs
    const y = i === 0 ? -0.18 : u * spec.height
    const curveX = spec.leanX * Math.pow(u, 1.25) + Math.sin(u * Math.PI * 1.45) * spec.swayS
    const curveZ = spec.leanZ * Math.pow(u, 1.2) + Math.cos(u * Math.PI * 1.1) * spec.swayS * 0.35
    trunkPts.push(new THREE.Vector3(curveX, y, curveZ))
    trunkRadii.push(Math.max(0.08, spec.baseRadius * (1 - u * 0.72)))
  }
  wood.addTube(trunkPts, trunkRadii, spec.detailed ? 5 : 4, BARK_PINE_BASE, BARK_PINE_TIP, true)

  const maxDepth = spec.detailed ? 2 : 1

  // 2. 主枝（幹の中ほど〜上部から横に大きく張り出す）
  for (let b = 0; b < spec.boughCount; b++) {
    const frac = spec.boughStartFrac + (b / Math.max(1, spec.boughCount - 1)) * (0.94 - spec.boughStartFrac)
    const idxFloat = frac * trunkSegs
    const idx0 = Math.min(trunkSegs - 1, Math.floor(idxFloat))
    const alpha = idxFloat - idx0
    const origin = new THREE.Vector3().lerpVectors(trunkPts[idx0], trunkPts[idx0 + 1], alpha)
    const rTrunk = THREE.MathUtils.lerp(trunkRadii[idx0], trunkRadii[idx0 + 1], alpha)

    const yaw = b * 2.39996 + (rand() - 0.5) * 0.45
    const pitch = 0.05 + frac * 0.22 + (rand() - 0.5) * 0.12
    const dir = new THREE.Vector3(Math.cos(yaw), pitch, Math.sin(yaw)).normalize()
    const bLen = (2.1 + (1 - frac * 0.45) * 1.8) * (0.88 + rand() * 0.25)

    growPineBranch(wood, foliage, origin, dir, bLen, rTrunk * 0.62, 1, maxDepth, rand, palette, spec.detailed, snow)
  }

  // 街道へ長く張り出す主役の横枝（吉原・浜松など）
  if (spec.heroReachX) {
    const reachIdx = Math.max(2, Math.floor(trunkSegs * 0.64))
    const origin = trunkPts[reachIdx].clone()
    const signX = Math.sign(spec.heroReachX)
    const dir = new THREE.Vector3(signX * 0.96, 0.14, (rand() - 0.5) * 0.26).normalize()
    growPineBranch(
      wood,
      foliage,
      origin,
      dir,
      Math.abs(spec.heroReachX),
      trunkRadii[reachIdx] * 0.72,
      1,
      maxDepth,
      rand,
      palette,
      spec.detailed,
      snow,
    )
  }

  // 二股の副幹（古松の貫禄）
  if (spec.forkCrown) {
    const forkIdx = Math.floor(trunkSegs * 0.58)
    const origin = trunkPts[forkIdx].clone()
    const dir = new THREE.Vector3(-Math.sign(spec.leanX || 1) * 0.56, 0.78, 0.2).normalize()
    growPineBranch(
      wood,
      foliage,
      origin,
      dir,
      spec.height * 0.34,
      trunkRadii[forkIdx] * 0.74,
      1,
      maxDepth,
      rand,
      palette,
      spec.detailed,
      snow,
    )
  }

  // 樹冠の頂上クラウド（傘のように広がる松の冠）
  const topPt = trunkPts[trunkPts.length - 1].clone()
  addPineCloudCluster(foliage, new THREE.Vector3(topPt.x, topPt.y + 0.35, topPt.z), spec.detailed ? 1.65 : 1.85, rand, palette, spec.detailed, snow)

  return { wood: wood.toGeometry(), foliage: foliage.toGeometry() }
}

interface CedarSpec {
  seed: number
  height: number
  baseRadius: number
  sway: number
  tiers: number
  detailed: boolean
}

/** 1 種類の杉（スギ）の原型を生成：まっすぐな幹＋段になった短い枝葉 */
function buildCedarArchetype(spec: CedarSpec): TreeArchetype {
  const rand = seededRng(spec.seed)
  const wood = new GeomBuf()
  const foliage = new GeomBuf()

  // 1. まっすぐ伸びる幹（わずかな自然なゆらぎ）
  const trunkSegs = spec.detailed ? 4 : 3
  const trunkPts: THREE.Vector3[] = []
  const trunkRadii: number[] = []
  for (let i = 0; i <= trunkSegs; i++) {
    const u = i / trunkSegs
    const y = i === 0 ? -0.15 : u * spec.height
    const sx = Math.sin(u * Math.PI) * spec.sway
    const sz = Math.cos(u * Math.PI * 0.8) * spec.sway * 0.4
    trunkPts.push(new THREE.Vector3(sx, y, sz))
    trunkRadii.push(Math.max(0.04, spec.baseRadius * (1 - u * 0.86)))
  }
  wood.addTube(trunkPts, trunkRadii, spec.detailed ? 5 : 4, BARK_CEDAR_BASE, BARK_CEDAR_TIP, true)

  // 2. 段になった枝（中腹〜梢まで輪生状に配置）
  const startFrac = 0.24
  for (let t = 0; t < spec.tiers; t++) {
    const frac = startFrac + (t / Math.max(1, spec.tiers - 1)) * (0.94 - startFrac)
    const idxFloat = frac * trunkSegs
    const idx0 = Math.min(trunkSegs - 1, Math.floor(idxFloat))
    const alpha = idxFloat - idx0
    const origin = new THREE.Vector3().lerpVectors(trunkPts[idx0], trunkPts[idx0 + 1], alpha)

    // 下段ほど広く、上段も適度に厚みのある杉の円錐段シルエット
    const normT = (frac - startFrac) / (1 - startFrac)
    const tierScale = 1.0 - Math.pow(normT, 1.25) * 0.72
    const boughLen = (1.75 + rand() * 0.32) * tierScale
    const branchesInTier = spec.detailed ? (normT < 0.75 ? 4 : 3) : 3
    const yawOffset = t * 0.95 + rand() * 0.3

    for (let k = 0; k < branchesInTier; k++) {
      const yaw = yawOffset + (k / branchesInTier) * Math.PI * 2 + (rand() - 0.5) * 0.26
      const droop = boughLen * (0.26 + rand() * 0.12)

      if (spec.detailed && k % 2 === 0 && t < spec.tiers - 1) {
        const bEnd = new THREE.Vector3(
          origin.x + Math.cos(yaw) * boughLen * 0.7,
          origin.y - droop * 0.5,
          origin.z + Math.sin(yaw) * boughLen * 0.7,
        )
        wood.addTube([origin, bEnd], [0.055 * tierScale + 0.022, 0.02], 4, BARK_CEDAR_BASE, BARK_CEDAR_TIP, false)
      }

      const colIdx = Math.min(CEDAR_GREENS.length - 1, Math.floor((frac * 2.5 + rand() * 1.2) % CEDAR_GREENS.length))
      foliage.addCedarFrond(origin, yaw, boughLen, boughLen * 0.88, droop, CEDAR_GREENS[colIdx])
    }
  }

  // 梢（先端のふっくらした尖り冠）
  const tipPt = trunkPts[trunkPts.length - 1]
  foliage.addPinePad(new THREE.Vector3(tipPt.x, tipPt.y + 0.05, tipPt.z), 0.62, 0.78, 0.62, 0, 0, 0.4, CEDAR_GREENS[1], 0, false)
  foliage.addPinePad(new THREE.Vector3(tipPt.x, tipPt.y + 0.52, tipPt.z), 0.36, 0.65, 0.36, 0, 0, 1.2, CEDAR_GREENS[2], 1, false)

  return { wood: wood.toGeometry(), foliage: foliage.toGeometry() }
}

/** 頂点カラー付き 3 段 toon 材質 */
function makeVertexToon(gradientMap: THREE.DataTexture | null): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial(
    gradientMap ? { color: 0xffffff, vertexColors: true, gradientMap } : { color: 0xffffff, vertexColors: true },
  )
}

/**
 * 複数の原型を InstancedMesh で描画し、幹と枝にだけ墨色の輪郭線（1 つの LineSegments）を引く。
 * 葉（foliage）には輪郭線を引かない。
 */
function addInstancedGroves(
  c: TreeCtx,
  archetypes: TreeArchetype[],
  placements: Placement[],
  drawWoodOutlines: boolean,
): void {
  const byVar: Placement[][] = archetypes.map(() => [])
  for (const p of placements) {
    if (p.variant >= 0 && p.variant < archetypes.length) byVar[p.variant].push(p)
  }

  const woodMat = makeVertexToon(c.gradientMap)
  const foliageMat = makeVertexToon(c.gradientMap)
  const tmpColor = new THREE.Color()

  // 幹と枝の輪郭線セグメントを全インスタンス分まとめて 1 描画にする
  const outlineVerts: number[] = []
  const vStart = new THREE.Vector3()
  const vEnd = new THREE.Vector3()

  for (let vi = 0; vi < archetypes.length; vi++) {
    const list = byVar[vi]
    if (list.length === 0) continue
    const arch = archetypes[vi]

    const woodInst = new THREE.InstancedMesh(arch.wood, woodMat, list.length)
    const folInst = new THREE.InstancedMesh(arch.foliage, foliageMat, list.length)
    for (let i = 0; i < list.length; i++) {
      woodInst.setMatrixAt(i, list[i].matrix)
      folInst.setMatrixAt(i, list[i].matrix)
      tmpColor.setHex(list[i].tint)
      folInst.setColorAt(i, tmpColor)
    }
    woodInst.instanceMatrix.needsUpdate = true
    folInst.instanceMatrix.needsUpdate = true
    if (folInst.instanceColor) folInst.instanceColor.needsUpdate = true
    c.g.add(woodInst, folInst)

    if (drawWoodOutlines) {
      const edges = new THREE.EdgesGeometry(arch.wood, 25)
      const posAttr = edges.getAttribute('position')
      for (const p of list) {
        for (let k = 0; k < posAttr.count; k += 2) {
          vStart.fromBufferAttribute(posAttr, k).applyMatrix4(p.matrix)
          vEnd.fromBufferAttribute(posAttr, k + 1).applyMatrix4(p.matrix)
          outlineVerts.push(vStart.x, vStart.y, vStart.z, vEnd.x, vEnd.y, vEnd.z)
        }
      }
      edges.dispose()
    }
  }

  if (outlineVerts.length > 0) {
    const lineGeo = new THREE.BufferGeometry()
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(outlineVerts, 3))
    lineGeo.userData.noOutline = true
    const lineMat = new THREE.LineBasicMaterial({ color: 0x1a2236 })
    c.g.add(new THREE.LineSegments(lineGeo, lineMat))
  }
}

function makeMatrix(x: number, y: number, z: number, ry: number, sx: number, sy: number, sz: number, rz = 0): THREE.Matrix4 {
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, rz, 'YXZ'))
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz))
  return m
}

const LEAF_TINTS = [0xffffff, 0xf2f8ee, 0xecf4e8, 0xf8f6ea] as const

function makePineArchetypes(snow: boolean): { near: TreeArchetype[]; far: TreeArchetype[] } {
  const near: TreeArchetype[] = [
    // 0: 街道の反り松（優雅に曲がり横に張る）
    buildPineArchetype({
      seed: 101,
      height: 10.0,
      baseRadius: 0.42,
      leanX: 1.5,
      leanZ: -0.3,
      swayS: 0.52,
      forkCrown: false,
      boughCount: 4,
      boughStartFrac: 0.52,
      heroReachX: 3.3,
      detailed: true,
      snow,
    }),
    // 1: 街道に大きく張り出す横張り大松（吉原の右主役）
    buildPineArchetype({
      seed: 202,
      height: 9.4,
      baseRadius: 0.46,
      leanX: 2.15,
      leanZ: 0.22,
      swayS: 0.62,
      forkCrown: true,
      boughCount: 4,
      boughStartFrac: 0.48,
      heroReachX: 4.0,
      detailed: true,
      snow,
    }),
    // 2: 背の高い二股の古松（吉原の左主役：下幹がすっきりして左富士を遮らない）
    buildPineArchetype({
      seed: 303,
      height: 11.4,
      baseRadius: 0.48,
      leanX: 0.72,
      leanZ: -0.18,
      swayS: 0.38,
      forkCrown: false,
      boughCount: 4,
      boughStartFrac: 0.68,
      heroReachX: 3.1,
      detailed: true,
      snow,
    }),
  ]
  const far: TreeArchetype[] = [
    buildPineArchetype({
      seed: 404,
      height: 8.6,
      baseRadius: 0.34,
      leanX: 1.1,
      leanZ: 0.1,
      swayS: 0.35,
      forkCrown: false,
      boughCount: 3,
      boughStartFrac: 0.58,
      detailed: false,
      snow,
    }),
    buildPineArchetype({
      seed: 505,
      height: 7.8,
      baseRadius: 0.32,
      leanX: -0.9,
      leanZ: -0.15,
      swayS: 0.3,
      forkCrown: false,
      boughCount: 3,
      boughStartFrac: 0.56,
      detailed: false,
      snow,
    }),
  ]
  return { near, far }
}

/**
 * 大松：吉原（bigpine:lane）の松並木と、浜松（bigpine:bonfire）の冬枯れ大松
 */
export function buildBigPine(c: TreeCtx, variant?: string): void {
  const snow = c.mood === 'snow'

  if (variant === 'bonfire') {
    // 浜松「冬枯ノ図」：焚き火を覆う孤高の古松
    const hero = buildPineArchetype({
      seed: 707,
      height: 9.8,
      baseRadius: 0.56,
      leanX: -2.4,
      leanZ: -0.3,
      swayS: 0.72,
      forkCrown: true,
      boughCount: 5,
      boughStartFrac: 0.5,
      heroReachX: -4.4,
      detailed: true,
      winter: true,
      snow,
    })
    addInstancedGroves(
      c,
      [hero],
      [{ variant: 0, matrix: makeMatrix(3.8, 0, -2.2, 0.12, 1.0, 1.0, 1.0), tint: 0xffffff }],
      true,
    )
    return
  }

  // 吉原「左富士」：広重の構図に合わせた街道の松並木
  // 手前左の背の高い古松（左富士の白頂を遮らない窓を確保）＋手前右の覆いかぶさる大松群＋奥へ続く松並木
  const { near, far } = makePineArchetypes(snow)
  const nearPlacements: Placement[] = [
    // 手前左の主役松（高い位置で右へ枝を張り、左側の富士の視界を広く抜く）
    { variant: 2, matrix: makeMatrix(-3.2, 0, 4.6, -0.12, 1.04, 1.08, 1.04), tint: LEAF_TINTS[0] },
    // 手前右の主役松（街道の馬と旅人の上に太い枝と雲状の葉を張り出す）
    { variant: 1, matrix: makeMatrix(3.7, 0, 3.6, Math.PI - 0.14, 1.08, 1.06, 1.08), tint: LEAF_TINTS[1] },
    // 手前右奥の控え松（二重の幹の奥行き）
    { variant: 0, matrix: makeMatrix(5.1, 0, 0.2, Math.PI + 0.25, 0.96, 0.98, 0.96), tint: LEAF_TINTS[2] },
    // 中景・右側の松並木
    { variant: 0, matrix: makeMatrix(3.9, 0, -4.4, Math.PI - 0.35, 0.88, 0.92, 0.88), tint: LEAF_TINTS[0] },
    { variant: 1, matrix: makeMatrix(4.2, 0, -9.2, Math.PI + 0.15, 0.84, 0.88, 0.84), tint: LEAF_TINTS[3] },
    { variant: 0, matrix: makeMatrix(3.8, 0, -14.2, Math.PI - 0.2, 0.78, 0.84, 0.78), tint: LEAF_TINTS[1] },
    // 中景・左側の松並木（少し背を抑え、左富士の裾野を優雅に引き立てる）
    { variant: 0, matrix: makeMatrix(-4.3, 0, -2.8, -0.22, 0.7, 0.68, 0.7), tint: LEAF_TINTS[2] },
    { variant: 0, matrix: makeMatrix(-4.7, 0, -8.4, 0.35, 0.66, 0.64, 0.66), tint: LEAF_TINTS[1] },
    { variant: 2, matrix: makeMatrix(-4.9, 0, -14.2, -0.15, 0.64, 0.62, 0.64), tint: LEAF_TINTS[0] },
  ]

  // 遠景の松並木（LOD：簡略化した松を緩やかなカーブで奥へ並べる）
  const farPlacements: Placement[] = []
  for (let i = 0; i < 9; i++) {
    const z = -19 - i * 3.5
    const curve = Math.max(0, (i - 1) * 0.65)
    for (const side of [-1, 1] as const) {
      const x = side * (3.8 + (c.rand() - 0.5) * 0.6) - curve
      const sc = Math.max(0.46, 0.68 - i * 0.022) * (0.9 + c.rand() * 0.2)
      const ry = side > 0 ? Math.PI + (c.rand() - 0.5) * 0.9 : (c.rand() - 0.5) * 0.9
      farPlacements.push({
        variant: (i + (side > 0 ? 1 : 0)) % far.length,
        matrix: makeMatrix(x, 0, z, ry, sc, sc, sc),
        tint: LEAF_TINTS[(i + (side > 0 ? 2 : 0)) % LEAF_TINTS.length],
      })
    }
  }

  addInstancedGroves(c, near, nearPlacements, true)
  addInstancedGroves(c, far, farPlacements, false)
}

/**
 * 街道の松並木（pinelane）：従来の松の高さ（3.5〜5.0）に合わせて景観を遮らず、
 * 近景は細かい枝葉＋墨線、遠景は軽量 LOD で InstancedMesh 配置
 */
export function buildPineLane(c: TreeCtx): void {
  const { near, far } = makePineArchetypes(c.mood === 'snow')
  const nearPlacements: Placement[] = []
  const farPlacements: Placement[] = []

  let idx = 0
  for (let z = 10; z > -46; z -= 3.6) {
    for (const side of [-1, 1] as const) {
      const x = side * (3.9 + c.rand() * 0.6)
      // 従来の pinelane（高さ 3.2〜4.8）と調和させ、城や焚き火を隠さないスケール
      const hScale = 0.36 + c.rand() * 0.14
      const ry = side > 0 ? Math.PI + (c.rand() - 0.5) * 0.8 : (c.rand() - 0.5) * 0.8
      const tint = LEAF_TINTS[idx % LEAF_TINTS.length]
      if (z > -8) {
        nearPlacements.push({
          variant: idx % near.length,
          matrix: makeMatrix(x, 0, z, ry, hScale, hScale, hScale),
          tint,
        })
      } else {
        farPlacements.push({
          variant: idx % far.length,
          matrix: makeMatrix(x, 0, z, ry, hScale, hScale, hScale),
          tint,
        })
      }
      idx += 1
    }
  }

  addInstancedGroves(c, near, nearPlacements, true)
  addInstancedGroves(c, far, farPlacements, false)
}

/**
 * 杉林（cedar：箱根の山道・三島・岡部・坂下・鈴鹿峠）：まっすぐな幹＋段状の枝葉
 */
export function buildCedar(c: TreeCtx): void {
  const near: TreeArchetype[] = [
    buildCedarArchetype({ seed: 801, height: 9.0, baseRadius: 0.28, sway: 0.14, tiers: 7, detailed: true }),
    buildCedarArchetype({ seed: 802, height: 8.2, baseRadius: 0.25, sway: -0.12, tiers: 6, detailed: true }),
    buildCedarArchetype({ seed: 803, height: 9.8, baseRadius: 0.3, sway: 0.08, tiers: 7, detailed: true }),
  ]
  const far: TreeArchetype[] = [
    buildCedarArchetype({ seed: 901, height: 8.6, baseRadius: 0.26, sway: 0.08, tiers: 5, detailed: false }),
    buildCedarArchetype({ seed: 902, height: 7.8, baseRadius: 0.24, sway: -0.08, tiers: 4, detailed: false }),
  ]

  const nearPlacements: Placement[] = []
  const farPlacements: Placement[] = []

  for (let i = 0; i < 68; i++) {
    const side = c.rand() < 0.5 ? -1 : 1
    const x = side * (4.4 + c.rand() * 12)
    const z = 8 - c.rand() * 48
    const sc = 0.72 + c.rand() * 0.5
    const ry = c.rand() * Math.PI * 2
    const tint = LEAF_TINTS[i % LEAF_TINTS.length]
    if (z > -14) {
      nearPlacements.push({ variant: i % near.length, matrix: makeMatrix(x, 0, z, ry, sc, sc, sc), tint })
    } else {
      farPlacements.push({ variant: i % far.length, matrix: makeMatrix(x, 0, z, ry, sc, sc, sc), tint })
    }
  }

  addInstancedGroves(c, near, nearPlacements, true)
  addInstancedGroves(c, far, farPlacements, false)
}

/** 単体の松（城の周りなど） */
export function buildPine(c: TreeCtx, x: number, z: number, h: number): void {
  const arch = buildPineArchetype({
    seed: Math.abs(Math.round(x * 31 + z * 17)) + 601,
    height: 8.4,
    baseRadius: 0.38,
    leanX: x > 0 ? -0.9 : 0.9,
    leanZ: 0.15,
    swayS: 0.35,
    forkCrown: false,
    boughCount: 4,
    boughStartFrac: 0.54,
    detailed: true,
    snow: c.mood === 'snow',
  })
  const sc = h / 8.4
  addInstancedGroves(c, [arch], [{ variant: 0, matrix: makeMatrix(x, 0, z, c.rand() * Math.PI * 2, sc, sc, sc), tint: 0xffffff }], true)
}
