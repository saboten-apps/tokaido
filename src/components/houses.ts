// 広重風の江戸の家屋セット（町家・旅籠・番所/本陣・農家/茶屋・蔵）の手続き型生成モジュール。
// ?houses=real（かつ ?lite=1 でない）のときだけ動的 import() で読み込まれる。
// 壁・柱・梁・格子・障子・反りのある瓦屋根/茅葺き屋根・庇・暖簾・提灯・なまこ壁を部品として組み合わせ、
// 3段 toon 材質＋頂点カラー＋InstancedMesh（近景・遠景 LOD）で軽く並べる。
// 輪郭線（墨色の線）は家の外形と屋根の縁だけに引き、格子や瓦の筋には引かない。

import * as THREE from 'three'

export interface HouseZone {
  side: -1 | 0 | 1
  zMin: number
  zMax: number
}

export interface HouseCtx {
  g: THREE.Group
  rand: () => number
  mood: string
  gradientMap: THREE.DataTexture | null
  reserved: HouseZone[]
}

export interface RealHouseKit {
  buildStreet(c: HouseCtx, variant?: string): void
  buildMachiya(c: HouseCtx): void
  buildArimatsuShop(c: HouseCtx): void
  buildInn(c: HouseCtx): void
  buildTeahouse(c: HouseCtx, variant?: string): void
  buildHonjin(c: HouseCtx, variant?: string): void
  buildSekisho(c: HouseCtx, variant?: string): void
  buildHouse(c: HouseCtx, x: number, z: number, w: number, d: number, floors: number, side: number): void
}

interface HouseArchetype {
  geo: THREE.BufferGeometry
  outlineEdges: Float32Array
}

interface Placement {
  variant: number
  matrix: THREE.Matrix4
  tint: number
}

/** 頂点カラー付き三角形バッファ */
class GeomBuf {
  pos: number[] = []
  norm: number[] = []
  col: number[] = []
  idx: number[] = []
  private tmpCol = new THREE.Color()

  pushV(x: number, y: number, z: number, nx: number, ny: number, nz: number, r: number, g: number, b: number): number {
    const id = this.pos.length / 3
    this.pos.push(x, y, z)
    this.norm.push(nx, ny, nz)
    this.col.push(r, g, b)
    return id
  }

  pushTri(a: number, b: number, c: number): void {
    this.idx.push(a, b, c)
  }

  addQuad(
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    p3: [number, number, number],
    colorHex: number,
  ): void {
    this.tmpCol.setHex(colorHex)
    const { r, g, b } = this.tmpCol
    const ux = p1[0] - p0[0]
    const uy = p1[1] - p0[1]
    const uz = p1[2] - p0[2]
    const vx = p2[0] - p0[0]
    const vy = p2[1] - p0[1]
    const vz = p2[2] - p0[2]
    let nx = uy * vz - uz * vy
    let ny = uz * vx - ux * vz
    let nz = ux * vy - uy * vx
    const nl = Math.hypot(nx, ny, nz) || 1
    nx /= nl
    ny /= nl
    nz /= nl
    const i0 = this.pushV(p0[0], p0[1], p0[2], nx, ny, nz, r, g, b)
    const i1 = this.pushV(p1[0], p1[1], p1[2], nx, ny, nz, r, g, b)
    const i2 = this.pushV(p2[0], p2[1], p2[2], nx, ny, nz, r, g, b)
    const i3 = this.pushV(p3[0], p3[1], p3[2], nx, ny, nz, r, g, b)
    this.pushTri(i0, i1, i2)
    this.pushTri(i0, i2, i3)
  }

  addTriPts(
    p0: [number, number, number],
    p1: [number, number, number],
    p2: [number, number, number],
    colorHex: number,
  ): void {
    this.tmpCol.setHex(colorHex)
    const { r, g, b } = this.tmpCol
    const ux = p1[0] - p0[0]
    const uy = p1[1] - p0[1]
    const uz = p1[2] - p0[2]
    const vx = p2[0] - p0[0]
    const vy = p2[1] - p0[1]
    const vz = p2[2] - p0[2]
    let nx = uy * vz - uz * vy
    let ny = uz * vx - ux * vz
    let nz = ux * vy - uy * vx
    const nl = Math.hypot(nx, ny, nz) || 1
    nx /= nl
    ny /= nl
    nz /= nl
    const i0 = this.pushV(p0[0], p0[1], p0[2], nx, ny, nz, r, g, b)
    const i1 = this.pushV(p1[0], p1[1], p1[2], nx, ny, nz, r, g, b)
    const i2 = this.pushV(p2[0], p2[1], p2[2], nx, ny, nz, r, g, b)
    this.pushTri(i0, i1, i2)
  }

  addBox(cx: number, cy: number, cz: number, w: number, h: number, d: number, colorHex: number): void {
    const x0 = cx - w * 0.5
    const x1 = cx + w * 0.5
    const y0 = cy - h * 0.5
    const y1 = cy + h * 0.5
    const z0 = cz - d * 0.5
    const z1 = cz + d * 0.5
    // +X
    this.addQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], colorHex)
    // -X
    this.addQuad([x0, y0, z0], [x0, y0, z1], [x0, y1, z1], [x0, y1, z0], colorHex)
    // +Y
    this.addQuad([x0, y1, z1], [x1, y1, z1], [x1, y1, z0], [x0, y1, z0], colorHex)
    // -Y
    this.addQuad([x0, y0, z0], [x1, y0, z0], [x1, y0, z1], [x0, y0, z1], colorHex)
    // +Z
    this.addQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], colorHex)
    // -Z
    this.addQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], colorHex)
  }

  /** 細い角柱（前面＋両側面のみ：格子・桟の三角形数を半分に抑える） */
  addSlenderBarXFace(xFace: number, cy: number, cz: number, depthX: number, h: number, thickZ: number, colorHex: number): void {
    const x0 = xFace
    const x1 = xFace + depthX
    const y0 = cy - h * 0.5
    const y1 = cy + h * 0.5
    const z0 = cz - thickZ * 0.5
    const z1 = cz + thickZ * 0.5
    this.addQuad([x1, y0, z1], [x1, y0, z0], [x1, y1, z0], [x1, y1, z1], colorHex)
    this.addQuad([x0, y0, z1], [x1, y0, z1], [x1, y1, z1], [x0, y1, z1], colorHex)
    this.addQuad([x1, y0, z0], [x0, y0, z0], [x0, y1, z0], [x1, y1, z0], colorHex)
  }

  /** 多角柱（丸柱・提灯・幟柱用） */
  addCylinder(cx: number, cy: number, cz: number, rt: number, rb: number, h: number, segs: number, colorHex: number): void {
    this.tmpCol.setHex(colorHex)
    const { r, g, b } = this.tmpCol
    const y0 = cy - h * 0.5
    const y1 = cy + h * 0.5
    const bot: number[] = []
    const top: number[] = []
    for (let k = 0; k < segs; k++) {
      const a = (k / segs) * Math.PI * 2
      const ca = Math.cos(a)
      const sa = Math.sin(a)
      bot.push(this.pushV(cx + ca * rb, y0, cz + sa * rb, ca, 0, sa, r, g, b))
      top.push(this.pushV(cx + ca * rt, y1, cz + sa * rt, ca, 0, sa, r, g, b))
    }
    for (let k = 0; k < segs; k++) {
      const kn = (k + 1) % segs
      this.pushTri(bot[k], bot[kn], top[kn])
      this.pushTri(bot[k], top[kn], top[k])
    }
    const cTop = this.pushV(cx, y1, cz, 0, 1, 0, r, g, b)
    const cBot = this.pushV(cx, y0, cz, 0, -1, 0, r, g, b)
    for (let k = 0; k < segs; k++) {
      const kn = (k + 1) % segs
      this.pushTri(top[k], top[kn], cTop)
      this.pushTri(bot[kn], bot[k], cBot)
    }
  }

  append(other: GeomBuf): void {
    const base = this.pos.length / 3
    for (let i = 0; i < other.pos.length; i++) this.pos.push(other.pos[i])
    for (let i = 0; i < other.norm.length; i++) this.norm.push(other.norm[i])
    for (let i = 0; i < other.col.length; i++) this.col.push(other.col[i])
    for (let i = 0; i < other.idx.length; i++) this.idx.push(other.idx[i] + base)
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

/** 外形（輪郭線あり）と細部（格子・瓦の筋など輪郭線なし）を分けて組むバッファ */
interface SplitBuf {
  shell: GeomBuf
  detail: GeomBuf
}

function createSplit(): SplitBuf {
  return { shell: new GeomBuf(), detail: new GeomBuf() }
}

function finalizeArchetype(buf: SplitBuf, edgeAngle = 32): HouseArchetype {
  const shellGeo = buf.shell.toGeometry()
  const edges = new THREE.EdgesGeometry(shellGeo, edgeAngle)
  const attr = edges.getAttribute('position')
  const outlineEdges = new Float32Array(attr.array.length)
  outlineEdges.set(attr.array as Float32Array)
  edges.dispose()
  shellGeo.dispose()

  const merged = new GeomBuf()
  merged.append(buf.shell)
  merged.append(buf.detail)
  return { geo: merged.toGeometry(), outlineEdges }
}

// 広重風の江戸建築パレット
const COL = {
  shikkui: 0xf1ece0, // 白壁（漆喰）
  shikkuiWarm: 0xe6decb, // やや落ち着いた白壁
  tsuchiLight: 0xdccaa2, // 明るい土壁（黄土寄り）
  tsuchiMid: 0xcbb388, // 江戸町家の土壁
  itakabe: 0x4f3b2b, // 板壁・下見板張り
  woodDark: 0x3b2a1e, // 柱・梁・格子（濃い墨茶）
  woodMid: 0x5c422c, // 縁側・縁台・看板枠
  woodLight: 0x7c5c3c, // 明るい木部・建具
  kawaraDark: 0x2f3540, // 瓦屋根（濃鼠〜藍鼠）
  kawaraMid: 0x3f4754, // 瓦屋根（やや明るい面）
  kawaraRib: 0x242a33, // 瓦の筋（陰影）
  ridgeLight: 0xded9cc, // 漆喰大棟
  ridgeDark: 0x262b33, // 瓦大棟・鬼瓦
  thatchBase: 0x675844, // 茅葺き（主体）
  thatchDark: 0x4d4030, // 茅葺き（軒下・陰）
  thatchRidge: 0x7d6b52, // 茅葺きの棟押さえ
  shojiDay: 0xf4ecd4, // 障子（昼）
  shojiGlow: 0xfbe098, // 障子（夕・夜の明かり）
  interiorDark: 0x231b16, // 格子の奥・土間
  norenIndigo: 0x1b3962, // 藍の暖簾
  norenKaki: 0x9b432b, // 柿渋・朱茶の暖簾
  norenOchre: 0xb68b44, // 山吹・からし色の暖簾
  lanternRed: 0xc9422e, // 朱提灯
  lanternWarm: 0xf5dc9d, // 暖かい提灯
  namakoBase: 0x2b2e33, // なまこ壁の平瓦
  yoshizu: 0xb79f68, // 葭簀（よしず）
  clothRed: 0xa93226, // 緋毛氈（茶屋の縁台）
} as const

// ============================================================
// 再利用する建築部品（屋根・壁・真壁・格子・障子・庇・暖簾・なまこ壁・提灯）
// ============================================================

interface KawaraRoofOpts {
  /** 棟の向き：'z' = 街道に平行な平入り（町家の基本）、'x' = 妻入り／正面横長（本陣・番所） */
  ridgeAxis: 'z' | 'x'
  cx: number
  yBase: number
  cz: number
  /** 棟と直角な幅 */
  spanAcross: number
  /** 棟に沿った長さ */
  spanAlong: number
  ridgeH: number
  overhangAcross: number
  overhangAlong: number
  roofColor: number
  ridgeColor: number
  gableWallColor: number
  /** 瓦の筋を入れるか（近景のみ true、遠景 LOD は false） */
  tileRibs: boolean
  /** 軒先の下に白い漆喰・木部の軒裏を添えるか */
  hippedEnds?: boolean
}

/**
 * 反りのある江戸瓦屋根（切妻・入母屋）。
 * 斜面を3段に曲げて緩やかな反りを作り、大棟・鬼瓦を外形（shell）に、
 * 瓦の筋を細部（detail、輪郭線なし）に配置する。
 */
function addCurvedKawaraRoof(buf: SplitBuf, o: KawaraRoofOpts): void {
  const halfAcross = o.spanAcross * 0.5 + o.overhangAcross
  const halfAlong = o.spanAlong * 0.5 + o.overhangAlong
  const segs = o.tileRibs ? 3 : 2
  const thick = 0.14

  // 座標変換：ローカル (a=棟と直角, y, l=棟に沿う) → ワールド (x, y, z)
  const toW = (a: number, y: number, l: number): [number, number, number] =>
    o.ridgeAxis === 'z' ? [o.cx + a, y, o.cz + l] : [o.cx + l, y, o.cz + a]

  // 反り曲線：u=0（棟）→ u=1（軒先）。1.36乗で棟近くは急、軒先が緩やかに反る
  const yAt = (u: number): number => o.yBase + o.ridgeH * Math.pow(1 - u, 1.38)
  const aAt = (side: -1 | 1, u: number): number => side * (u * halfAcross)

  for (const side of [-1, 1] as const) {
    for (let i = 0; i < segs; i++) {
      const u0 = i / segs
      const u1 = (i + 1) / segs
      const a0 = aAt(side, u0)
      const a1 = aAt(side, u1)
      const y0 = yAt(u0)
      const y1 = yAt(u1)
      // 入母屋風（hippedEnds）の場合、上段の棟側を少し絞る
      const l0 = o.hippedEnds ? halfAlong * (0.76 + 0.24 * u0) : halfAlong
      const l1 = o.hippedEnds ? halfAlong * (0.76 + 0.24 * u1) : halfAlong

      if (side > 0) {
        buf.shell.addQuad(toW(a0, y0, -l0), toW(a1, y1, -l1), toW(a1, y1, l1), toW(a0, y0, l0), o.roofColor)
      } else {
        buf.shell.addQuad(toW(a0, y0, l0), toW(a1, y1, l1), toW(a1, y1, -l1), toW(a0, y0, -l0), o.roofColor)
      }
    }
    // 軒先の厚み（破風・瓦先）
    const ae = aAt(side, 1)
    const ye = yAt(1)
    if (side > 0) {
      buf.shell.addQuad(toW(ae, ye, -halfAlong), toW(ae, ye - thick, -halfAlong), toW(ae, ye - thick, halfAlong), toW(ae, ye, halfAlong), COL.ridgeDark)
    } else {
      buf.shell.addQuad(toW(ae, ye, halfAlong), toW(ae, ye - thick, halfAlong), toW(ae, ye - thick, -halfAlong), toW(ae, ye, -halfAlong), COL.ridgeDark)
    }

    // 瓦の筋（detail に追加 → 輪郭線を引かず軽く、3段 toon で陰影が出る）
    if (o.tileRibs) {
      const ribCount = Math.max(5, Math.min(12, Math.round(o.spanAlong * 2.1)))
      const ribW = 0.055
      const ribH = 0.055
      const maxL = o.hippedEnds ? halfAlong * 0.74 : halfAlong - 0.14
      for (let r = 0; r < ribCount; r++) {
        const frac = ribCount === 1 ? 0 : (r / (ribCount - 1)) * 2 - 1
        const l = frac * maxL
        for (let i = 0; i < segs; i++) {
          const u0 = i / segs
          const u1 = (i + 1) / segs
          const a0 = aAt(side, u0)
          const a1 = aAt(side, u1)
          const y0 = yAt(u0) + 0.015
          const y1 = yAt(u1) + 0.015
          // 断面が山形の2面（4三角形/段）
          const c0 = toW(a0, y0 + ribH, l)
          const c1 = toW(a1, y1 + ribH, l)
          const l0p = toW(a0, y0, l - ribW)
          const l1p = toW(a1, y1, l - ribW)
          const r0p = toW(a0, y0, l + ribW)
          const r1p = toW(a1, y1, l + ribW)
          if (side > 0) {
            buf.detail.addQuad(l0p, l1p, c1, c0, COL.kawaraRib)
            buf.detail.addQuad(c0, c1, r1p, r0p, COL.kawaraMid)
          } else {
            buf.detail.addQuad(c0, c1, l1p, l0p, COL.kawaraRib)
            buf.detail.addQuad(r0p, r1p, c1, c0, COL.kawaraMid)
          }
        }
      }
    }
  }

  // 妻壁（両端の三角形または入母屋斜面）
  const wallHalfA = o.spanAcross * 0.5
  const wallHalfL = o.spanAlong * 0.5
  for (const end of [-1, 1] as const) {
    if (o.hippedEnds) {
      // 入母屋の両端斜面
      const lTop = end * halfAlong * 0.76
      const lBot = end * halfAlong
      const yTop = yAt(0)
      const yBot = yAt(1)
      if (end > 0) {
        buf.shell.addQuad(toW(-halfAcross * 0.25, yTop, lTop), toW(-halfAcross, yBot, lBot), toW(halfAcross, yBot, lBot), toW(halfAcross * 0.25, yTop, lTop), o.roofColor)
      } else {
        buf.shell.addQuad(toW(halfAcross * 0.25, yTop, lTop), toW(halfAcross, yBot, lBot), toW(-halfAcross, yBot, lBot), toW(-halfAcross * 0.25, yTop, lTop), o.roofColor)
      }
    } else {
      const lEnd = end * wallHalfL
      const pTop = toW(0, o.yBase + o.ridgeH * 0.94, lEnd)
      const pL = toW(-wallHalfA, o.yBase, lEnd)
      const pR = toW(wallHalfA, o.yBase, lEnd)
      if (end > 0) buf.shell.addTriPts(pL, pR, pTop, o.gableWallColor)
      else buf.shell.addTriPts(pR, pL, pTop, o.gableWallColor)
    }
  }

  // 大棟（屋根頂上の太い棟）＋両端の鬼瓦
  const ridgeLen = o.hippedEnds ? halfAlong * 1.54 : halfAlong * 2 + 0.08
  const ridgeY = o.yBase + o.ridgeH + 0.1
  if (o.ridgeAxis === 'z') {
    buf.shell.addBox(o.cx, ridgeY, o.cz, 0.26, 0.24, ridgeLen, o.ridgeColor)
    buf.shell.addBox(o.cx, ridgeY + 0.12, o.cz, 0.3, 0.07, ridgeLen + 0.04, COL.ridgeDark)
    // 鬼瓦
    for (const end of [-1, 1] as const) {
      buf.shell.addBox(o.cx, ridgeY + 0.14, o.cz + end * (ridgeLen * 0.5 + 0.02), 0.32, 0.38, 0.14, COL.ridgeDark)
    }
  } else {
    buf.shell.addBox(o.cx, ridgeY, o.cz, ridgeLen, 0.24, 0.26, o.ridgeColor)
    buf.shell.addBox(o.cx, ridgeY + 0.12, o.cz, ridgeLen + 0.04, 0.07, 0.3, COL.ridgeDark)
    for (const end of [-1, 1] as const) {
      buf.shell.addBox(o.cx + end * (ridgeLen * 0.5 + 0.02), ridgeY + 0.14, o.cz, 0.14, 0.38, 0.32, COL.ridgeDark)
    }
  }
}

/**
 * 厚みのある丸い茅葺き屋根（寄棟・軒先がふくらむ形）。広重『鞠子』の茶屋を参照。
 */
function addThatchedRoof(buf: SplitBuf, cx: number, yBase: number, cz: number, w: number, d: number, h: number, detailed: boolean): void {
  // 3段のふっくらした寄棟段（下段ほど軒先が丸く張り出し厚い）
  const tiers = [
    { y0: yBase - 0.18, y1: yBase + h * 0.26, sx0: w * 0.58, sz0: d * 0.58, sx1: w * 0.52, sz1: d * 0.52, col: COL.thatchDark },
    { y0: yBase + h * 0.26, y1: yBase + h * 0.68, sx0: w * 0.52, sz0: d * 0.52, sx1: w * 0.34, sz1: d * 0.38, col: COL.thatchBase },
    { y0: yBase + h * 0.68, y1: yBase + h, sx0: w * 0.34, sz0: d * 0.38, sx1: w * 0.08, sz1: d * 0.24, col: COL.thatchBase },
  ]
  for (const t of tiers) {
    // 4側面
    buf.shell.addQuad([cx + t.sx0, t.y0, cz + t.sz0], [cx + t.sx0, t.y0, cz - t.sz0], [cx + t.sx1, t.y1, cz - t.sz1], [cx + t.sx1, t.y1, cz + t.sz1], t.col)
    buf.shell.addQuad([cx - t.sx0, t.y0, cz - t.sz0], [cx - t.sx0, t.y0, cz + t.sz0], [cx - t.sx1, t.y1, cz + t.sz1], [cx - t.sx1, t.y1, cz - t.sz1], t.col)
    buf.shell.addQuad([cx - t.sx0, t.y0, cz + t.sz0], [cx + t.sx0, t.y0, cz + t.sz0], [cx + t.sx1, t.y1, cz + t.sz1], [cx - t.sx1, t.y1, cz + t.sz1], t.col)
    buf.shell.addQuad([cx + t.sx0, t.y0, cz - t.sz0], [cx - t.sx0, t.y0, cz - t.sz0], [cx - t.sx1, t.y1, cz - t.sz1], [cx + t.sx1, t.y1, cz - t.sz1], t.col)
  }
  // 軒裏の厚み（ふくらんだ軒先）
  const b = tiers[0]
  buf.shell.addQuad([cx - b.sx0, b.y0, cz - b.sz0], [cx + b.sx0, b.y0, cz - b.sz0], [cx + b.sx0, b.y0, cz + b.sz0], [cx - b.sx0, b.y0, cz + b.sz0], COL.woodDark)
  // 棟押さえ＋押え木（竹・藁束）
  const top = tiers[2]
  buf.shell.addBox(cx, top.y1 + 0.14, cz, top.sx1 * 2.2, 0.3, top.sz1 * 2.15, COL.thatchRidge)
  if (detailed) {
    for (let k = -2; k <= 2; k++) {
      buf.detail.addBox(cx, top.y1 + 0.28, cz + k * (top.sz1 * 0.44), top.sx1 * 2.5, 0.08, 0.08, COL.woodDark)
    }
  }
}

/** 街道側（+X）に突き出す1階の庇（ひさし・下屋） */
function addFrontEave(buf: SplitBuf, xWall: number, yTop: number, cz: number, spanZ: number, projX: number, dropY: number, detailed: boolean): void {
  const halfZ = spanZ * 0.5
  const xMid = xWall + projX * 0.55
  const yMid = yTop - dropY * 0.62
  const xOut = xWall + projX
  const yOut = yTop - dropY
  // 緩やかに反る2段庇
  buf.shell.addQuad([xWall, yTop, -halfZ + cz], [xMid, yMid, -halfZ + cz], [xMid, yMid, halfZ + cz], [xWall, yTop, halfZ + cz], COL.kawaraDark)
  buf.shell.addQuad([xMid, yMid, -halfZ + cz], [xOut, yOut, -halfZ + cz], [xOut, yOut, halfZ + cz], [xMid, yMid, halfZ + cz], COL.kawaraDark)
  // 軒先の縁
  buf.shell.addQuad([xOut, yOut, -halfZ + cz], [xOut, yOut - 0.1, -halfZ + cz], [xOut, yOut - 0.1, halfZ + cz], [xOut, yOut, halfZ + cz], COL.ridgeDark)
  // 庇を支える腕木（両端と中央）
  for (const dz of [-halfZ + 0.25, 0, halfZ - 0.25]) {
    buf.detail.addBox(xWall + projX * 0.45, yOut - 0.06, cz + dz, projX * 0.85, 0.09, 0.09, COL.woodDark)
  }
  if (detailed) {
    // 庇の瓦筋（細部・輪郭線なし）
    const ribs = Math.max(4, Math.round(spanZ * 1.8))
    for (let i = 0; i < ribs; i++) {
      const z = cz - halfZ + 0.15 + (i / Math.max(1, ribs - 1)) * (spanZ - 0.3)
      buf.detail.addQuad([xWall, yTop + 0.02, z - 0.03], [xOut, yOut + 0.02, z - 0.03], [xOut, yOut + 0.05, z], [xWall, yTop + 0.05, z], COL.kawaraRib)
    }
  }
}

/** 真壁（柱と梁が外から見える江戸の木造壁）の柱・梁フレームを +X 面へ追加 */
function addMakabeFront(buf: SplitBuf, xFace: number, yBot: number, yTop: number, cz: number, spanZ: number, bays: number): void {
  const halfZ = spanZ * 0.5
  const t = 0.11
  const h = yTop - yBot
  const cy = (yBot + yTop) * 0.5
  for (let i = 0; i <= bays; i++) {
    const z = cz - halfZ + (i / bays) * spanZ
    buf.detail.addSlenderBarXFace(xFace, cy, z, 0.07, h, t, COL.woodDark)
  }
  // 桁・貫（横梁）
  buf.detail.addBox(xFace + 0.03, yTop - 0.06, cz, 0.08, 0.12, spanZ + 0.04, COL.woodDark)
  buf.detail.addBox(xFace + 0.03, yBot + 0.06, cz, 0.08, 0.11, spanZ + 0.04, COL.woodDark)
}

/** 格子（出格子・虫籠窓）：細い縦の格子を detail（輪郭線なし）に配置 */
function addLatticeXFace(
  buf: SplitBuf,
  xFace: number,
  yBot: number,
  yTop: number,
  zStart: number,
  zEnd: number,
  bars: number,
  barColor: number,
  backColor: number,
  protrude = 0.1,
): void {
  const cy = (yBot + yTop) * 0.5
  const h = yTop - yBot
  const span = zEnd - zStart
  const cz = (zStart + zEnd) * 0.5
  // 背面の暗がり or 障子
  buf.detail.addQuad([xFace + 0.015, yBot, zEnd], [xFace + 0.015, yBot, zStart], [xFace + 0.015, yTop, zStart], [xFace + 0.015, yTop, zEnd], backColor)
  // 上下枠
  buf.detail.addBox(xFace + protrude * 0.5, yTop - 0.03, cz, protrude, 0.07, span + 0.04, barColor)
  buf.detail.addBox(xFace + protrude * 0.5, yBot + 0.03, cz, protrude, 0.07, span + 0.04, barColor)
  // 縦格子（輪郭線を引かない detail に追加）
  for (let i = 0; i < bars; i++) {
    const z = zStart + (i / Math.max(1, bars - 1)) * span
    buf.detail.addSlenderBarXFace(xFace + 0.01, cy, z, protrude, h, 0.045, barColor)
  }
}

/** 障子（白和紙＋細い桟。桟は detail に配置して輪郭線を引かない） */
function addShojiXFace(buf: SplitBuf, xFace: number, yBot: number, yTop: number, zStart: number, zEnd: number, panels: number, glow: boolean): void {
  const paper = glow ? COL.shojiGlow : COL.shojiDay
  const span = zEnd - zStart
  const h = yTop - yBot
  const cy = (yBot + yTop) * 0.5
  buf.detail.addQuad([xFace + 0.02, yBot, zEnd], [xFace + 0.02, yBot, zStart], [xFace + 0.02, yTop, zStart], [xFace + 0.02, yTop, zEnd], paper)
  for (let i = 0; i <= panels; i++) {
    const z = zStart + (i / panels) * span
    buf.detail.addSlenderBarXFace(xFace + 0.02, cy, z, 0.04, h, 0.05, COL.woodMid)
  }
  for (let r = 1; r <= 3; r++) {
    const y = yBot + (r / 4) * h
    buf.detail.addBox(xFace + 0.035, y, (zStart + zEnd) * 0.5, 0.03, 0.03, span, COL.woodLight)
  }
}

/** 暖簾（軒下に垂れる割れ暖簾） */
function addNorenXFace(buf: SplitBuf, xFace: number, yTop: number, zStart: number, zEnd: number, dropH: number, panels: number, colorHex: number, crestHex?: number): void {
  const span = zEnd - zStart
  const pw = span / panels
  buf.detail.addBox(xFace, yTop + 0.04, (zStart + zEnd) * 0.5, 0.05, 0.05, span + 0.1, COL.woodDark)
  for (let i = 0; i < panels; i++) {
    const cz = zStart + (i + 0.5) * pw
    buf.detail.addBox(xFace, yTop - dropH * 0.5, cz, 0.035, dropH, pw * 0.88, colorHex)
    if (crestHex !== undefined) {
      buf.detail.addBox(xFace + 0.02, yTop - dropH * 0.42, cz, 0.02, dropH * 0.24, pw * 0.28, crestHex)
    }
  }
}

/** なまこ壁（蔵の下壁：黒平瓦＋白漆喰の格子目地を detail に配置） */
function addNamakoWallXFace(buf: SplitBuf, xFace: number, yBot: number, yTop: number, zStart: number, zEnd: number): void {
  const span = zEnd - zStart
  const h = yTop - yBot
  const cy = (yBot + yTop) * 0.5
  const cz = (zStart + zEnd) * 0.5
  buf.detail.addBox(xFace + 0.02, cy, cz, 0.05, h, span, COL.namakoBase)
  const cols = Math.max(4, Math.round(span * 2.2))
  const rows = 3
  for (let i = 0; i <= cols; i++) {
    const z = zStart + (i / cols) * span
    buf.detail.addSlenderBarXFace(xFace + 0.03, cy, z, 0.04, h, 0.045, COL.shikkui)
  }
  for (let r = 0; r <= rows; r++) {
    const y = yBot + (r / rows) * h
    buf.detail.addBox(xFace + 0.05, y, cz, 0.04, 0.045, span, COL.shikkui)
  }
}

/** 妻側（±Z 面：カメラ正面に向く側面）の真壁（柱・梁・束）を detail に追加 */
function addMakabeGableSides(buf: SplitBuf, wX: number, yBot: number, ySplit: number, yTop: number, ridgeH: number, frontZ: number): void {
  const halfZ = frontZ * 0.5
  const halfX = wX * 0.5
  const hTotal = yTop - yBot
  const cy = (yBot + yTop) * 0.5
  for (const sgn of [-1, 1] as const) {
    const zf = sgn * (halfZ + 0.03)
    // 両隅と中央の通し柱
    for (const x of [-halfX + 0.08, 0, halfX - 0.08]) {
      buf.detail.addBox(x, cy, zf, 0.12, hTotal, 0.07, COL.woodDark)
    }
    // 1階・2階境と軒桁の横梁
    buf.detail.addBox(0, ySplit, zf, wX + 0.04, 0.12, 0.07, COL.woodDark)
    buf.detail.addBox(0, yTop - 0.05, zf, wX + 0.04, 0.13, 0.07, COL.woodDark)
    // 妻壁（三角部分）の中央束（つか）
    buf.detail.addBox(0, yTop + ridgeH * 0.44, zf, 0.11, ridgeH * 0.86, 0.07, COL.woodDark)
  }
}

/** 軒下の提灯（6角柱＋上下口輪） */
function addLantern(buf: SplitBuf, x: number, y: number, z: number, colorHex: number): void {
  buf.detail.addCylinder(x, y, z, 0.16, 0.16, 0.36, 6, colorHex)
  buf.detail.addCylinder(x, y + 0.2, z, 0.11, 0.13, 0.05, 6, COL.woodDark)
  buf.detail.addCylinder(x, y - 0.2, z, 0.13, 0.11, 0.05, 6, COL.woodDark)
}

// ============================================================
// 1. 町家（Machiya）原型：近景3種＋遠景LOD2種（正面は +X 向き）
// ============================================================

interface MachiyaSpec {
  widthX: number // 奥行き
  frontZ: number // 間口
  h1: number // 1階高さ
  h2: number // 2階高さ（厨子二階は低め）
  wall1: number
  wall2: number
  norenCol: number
  roofCol: number
  ridgeCol: number
  withSign: boolean
  detailed: boolean
  glow: boolean
}

function buildMachiyaArchetype(s: MachiyaSpec): HouseArchetype {
  const buf = createSplit()
  const totalH = s.h1 + s.h2
  const xFront = s.widthX * 0.5
  const ridgeH = 1.25 + (s.h2 > 1.3 ? 0.2 : 0)

  // 基礎の石（土台）
  buf.shell.addBox(0, 0.09, 0, s.widthX + 0.08, 0.18, s.frontZ + 0.08, 0x7b7870)
  // 1階・2階の本体壁
  buf.shell.addBox(0, 0.18 + s.h1 * 0.5, 0, s.widthX, s.h1, s.frontZ, s.wall1)
  buf.shell.addBox(0, 0.18 + s.h1 + s.h2 * 0.5, 0, s.widthX, s.h2, s.frontZ, s.wall2)

  // 反りのある切妻瓦屋根（平入り：棟は Z 軸＝街道に平行）
  addCurvedKawaraRoof(buf, {
    ridgeAxis: 'z',
    cx: 0,
    yBase: 0.18 + totalH,
    cz: 0,
    spanAcross: s.widthX,
    spanAlong: s.frontZ,
    ridgeH,
    overhangAcross: 0.65,
    overhangAlong: 0.24,
    roofColor: s.roofCol,
    ridgeColor: s.ridgeCol,
    gableWallColor: s.wall2,
    tileRibs: s.detailed,
  })

  // 1階の庇（軒の出）
  addFrontEave(buf, xFront, 0.18 + s.h1 + 0.08, 0, s.frontZ + 0.16, 0.92, 0.36, s.detailed)

  if (!s.detailed) {
    // 遠景 LOD：壁・屋根・庇＋簡略な窓帯のみ（約110三角形）
    buf.detail.addBox(xFront + 0.03, 0.18 + s.h1 * 0.45, 0, 0.04, s.h1 * 0.55, s.frontZ * 0.72, COL.woodDark)
    buf.detail.addBox(xFront + 0.03, 0.18 + s.h1 + s.h2 * 0.52, 0, 0.04, s.h2 * 0.42, s.frontZ * 0.68, COL.woodDark)
    return finalizeArchetype(buf)
  }

  // 近景の細部（正面＆妻面の真壁・出格子・障子・2階虫籠窓・暖簾・提灯・看板）
  addMakabeFront(buf, xFront, 0.18, 0.18 + s.h1, 0, s.frontZ, 3)
  addMakabeFront(buf, xFront, 0.18 + s.h1, 0.18 + totalH, 0, s.frontZ, 2)
  addMakabeGableSides(buf, s.widthX, 0.18, 0.18 + s.h1, 0.18 + totalH, ridgeH, s.frontZ)

  const halfZ = s.frontZ * 0.5
  // 1階左半分：出格子（奥に障子の明かり）
  addLatticeXFace(buf, xFront, 0.32, 0.18 + s.h1 - 0.24, -halfZ + 0.2, -0.1, 7, COL.woodDark, s.glow ? COL.shojiGlow : COL.interiorDark, 0.14)
  // 1階右半分：入口の障子戸＋暖簾
  addShojiXFace(buf, xFront, 0.24, 0.18 + s.h1 - 0.22, 0.12, halfZ - 0.22, 2, s.glow)
  addNorenXFace(buf, xFront + 0.56, 0.18 + s.h1 - 0.26, 0.05, halfZ - 0.18, 0.72, 3, s.norenCol, COL.shikkui)

  // 2階：虫籠窓（縦格子）
  const y2Bot = 0.18 + s.h1 + 0.24
  const y2Top = 0.18 + totalH - 0.2
  addLatticeXFace(buf, xFront, y2Bot, y2Top, -halfZ + 0.32, halfZ - 0.32, 10, COL.woodDark, COL.interiorDark, 0.08)

  // 軒下の提灯
  addLantern(buf, xFront + 0.62, 0.18 + s.h1 - 0.52, -halfZ + 0.38, s.glow ? COL.lanternWarm : COL.lanternRed)

  // 屋号の掛け看板（バリエーション用）
  if (s.withSign) {
    buf.detail.addBox(xFront + 0.48, 0.18 + s.h1 - 0.85, halfZ - 0.12, 0.07, 0.88, 0.36, COL.woodMid)
    buf.detail.addBox(xFront + 0.52, 0.18 + s.h1 - 0.85, halfZ - 0.12, 0.02, 0.74, 0.24, COL.shikkuiWarm)
  }

  return finalizeArchetype(buf)
}

// ============================================================
// 2. 蔵（Kura / 土蔵）原型：白壁＋なまこ壁＋厚い瓦屋根
// ============================================================

function buildKuraArchetype(widthX: number, frontZ: number, height: number, detailed: boolean): HouseArchetype {
  const buf = createSplit()
  const xFront = widthX * 0.5

  // 石の基礎
  buf.shell.addBox(0, 0.14, 0, widthX + 0.12, 0.28, frontZ + 0.12, 0x7a776f)
  // 厚い白壁本体
  buf.shell.addBox(0, 0.28 + height * 0.5, 0, widthX, height, frontZ, COL.shikkui)

  // 蔵の重厚な切妻瓦屋根（白漆喰の太い大棟＋鬼瓦）
  addCurvedKawaraRoof(buf, {
    ridgeAxis: 'z',
    cx: 0,
    yBase: 0.28 + height,
    cz: 0,
    spanAcross: widthX,
    spanAlong: frontZ,
    ridgeH: 1.5,
    overhangAcross: 0.55,
    overhangAlong: 0.3,
    roofColor: COL.kawaraDark,
    ridgeColor: COL.ridgeLight,
    gableWallColor: COL.shikkui,
    tileRibs: detailed,
  })

  if (!detailed) {
    // 遠景 LOD：下部のなまこ壁帯のみ
    buf.detail.addBox(xFront + 0.03, 0.28 + height * 0.2, 0, 0.04, height * 0.4, frontZ * 0.96, COL.namakoBase)
    return finalizeArchetype(buf)
  }

  // 下段のなまこ壁（前面＋妻側 ±Z にもなまこ壁を巡らせ、手前から一目で蔵と分かる）
  const dadoH = height * 0.44
  addNamakoWallXFace(buf, xFront, 0.28, 0.28 + dadoH, -frontZ * 0.48, frontZ * 0.48)
  for (const sgn of [-1, 1] as const) {
    const zf = sgn * (frontZ * 0.5 + 0.025)
    buf.detail.addBox(0, 0.28 + dadoH * 0.5, zf, widthX * 0.96, dadoH, 0.05, COL.namakoBase)
    for (let i = 0; i <= 6; i++) {
      const x = -widthX * 0.48 + (i / 6) * (widthX * 0.96)
      buf.detail.addBox(x, 0.28 + dadoH * 0.5, zf + sgn * 0.02, 0.045, dadoH, 0.03, COL.shikkui)
    }
    for (let r = 0; r <= 3; r++) {
      const y = 0.28 + (r / 3) * dadoH
      buf.detail.addBox(0, y, zf + sgn * 0.02, widthX * 0.96, 0.045, 0.03, COL.shikkui)
    }
  }
  // 重厚な黒漆喰の土蔵扉＋庇
  buf.detail.addBox(xFront + 0.06, 0.28 + 1.05, 0, 0.12, 2.0, 1.15, COL.ridgeDark)
  buf.detail.addBox(xFront + 0.13, 0.28 + 1.05, 0, 0.03, 1.9, 0.04, COL.shikkui)
  addFrontEave(buf, xFront, 0.28 + 2.25, 0, 1.65, 0.58, 0.22, false)
  // 上段の小さな鉄格子窓
  addLatticeXFace(buf, xFront, 0.28 + height - 1.05, 0.28 + height - 0.42, -0.45, 0.45, 5, COL.ridgeDark, COL.interiorDark, 0.08)

  return finalizeArchetype(buf)
}

// ============================================================
// InstancedMesh＋外形輪郭線（1 LineSegments）の一括配置
// ============================================================

function makeVertexToon(gradientMap: THREE.DataTexture | null): THREE.MeshToonMaterial {
  return new THREE.MeshToonMaterial(
    gradientMap ? { color: 0xffffff, vertexColors: true, gradientMap } : { color: 0xffffff, vertexColors: true },
  )
}

function addInstancedBuildings(
  c: HouseCtx,
  archetypes: HouseArchetype[],
  placements: Placement[],
  drawOutlines: boolean,
): void {
  const byVar: Placement[][] = archetypes.map(() => [])
  for (const p of placements) {
    if (p.variant >= 0 && p.variant < archetypes.length) byVar[p.variant].push(p)
  }

  const mat = makeVertexToon(c.gradientMap)
  const tmpColor = new THREE.Color()
  const outlineVerts: number[] = []
  const v0 = new THREE.Vector3()
  const v1 = new THREE.Vector3()

  for (let vi = 0; vi < archetypes.length; vi++) {
    const list = byVar[vi]
    if (list.length === 0) continue
    const arch = archetypes[vi]
    const inst = new THREE.InstancedMesh(arch.geo, mat, list.length)
    for (let i = 0; i < list.length; i++) {
      inst.setMatrixAt(i, list[i].matrix)
      tmpColor.setHex(list[i].tint)
      inst.setColorAt(i, tmpColor)
    }
    inst.instanceMatrix.needsUpdate = true
    if (inst.instanceColor) inst.instanceColor.needsUpdate = true
    c.g.add(inst)

    if (drawOutlines && arch.outlineEdges.length > 0) {
      const e = arch.outlineEdges
      for (const p of list) {
        for (let k = 0; k < e.length; k += 6) {
          v0.set(e[k], e[k + 1], e[k + 2]).applyMatrix4(p.matrix)
          v1.set(e[k + 3], e[k + 4], e[k + 5]).applyMatrix4(p.matrix)
          outlineVerts.push(v0.x, v0.y, v0.z, v1.x, v1.y, v1.z)
        }
      }
    }
  }

  if (outlineVerts.length > 0) {
    const lineGeo = new THREE.BufferGeometry()
    lineGeo.setAttribute('position', new THREE.Float32BufferAttribute(outlineVerts, 3))
    lineGeo.userData.noOutline = true
    c.g.add(new THREE.LineSegments(lineGeo, new THREE.LineBasicMaterial({ color: 0x1d2a44 })))
  }
}

function addSingleBuilding(c: HouseCtx, arch: HouseArchetype, matrix: THREE.Matrix4): void {
  addInstancedBuildings(c, [arch], [{ variant: 0, matrix, tint: 0xffffff }], true)
}

function makeMatrix(x: number, y: number, z: number, ry: number, sx = 1, sy = 1, sz = 1): THREE.Matrix4 {
  const m = new THREE.Matrix4()
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, ry, 0, 'YXZ'))
  m.compose(new THREE.Vector3(x, y, z), q, new THREE.Vector3(sx, sy, sz))
  return m
}

function isReserved(c: HouseCtx, side: -1 | 1, z: number): boolean {
  for (const r of c.reserved) {
    if ((r.side === 0 || r.side === side) && z >= r.zMin && z <= r.zMax) return true
  }
  return false
}

const HOUSE_TINTS = [0xffffff, 0xf7f2e8, 0xfaf6ef, 0xeee8dc] as const

function makeTownArchetypes(glow: boolean): { near: HouseArchetype[]; far: HouseArchetype[] } {
  const near: HouseArchetype[] = [
    // 0: 伝統的な二階建て町家（土壁・藍暖簾・出格子・虫籠窓）
    buildMachiyaArchetype({
      widthX: 3.8,
      frontZ: 3.3,
      h1: 2.15,
      h2: 1.55,
      wall1: COL.tsuchiMid,
      wall2: COL.tsuchiLight,
      norenCol: COL.norenIndigo,
      roofCol: COL.kawaraDark,
      ridgeCol: COL.ridgeLight,
      withSign: false,
      detailed: true,
      glow,
    }),
    // 1: 江戸商家風の二階建て町家（白壁2階＋下見板1階・柿渋暖簾・掛け看板）
    buildMachiyaArchetype({
      widthX: 4.0,
      frontZ: 3.6,
      h1: 2.25,
      h2: 1.65,
      wall1: COL.itakabe,
      wall2: COL.shikkuiWarm,
      norenCol: COL.norenKaki,
      roofCol: COL.kawaraMid,
      ridgeCol: COL.ridgeLight,
      withSign: true,
      detailed: true,
      glow,
    }),
    // 2: 厨子二階（低めの1.5階）の町家（屋根並みにリズムを生む）
    buildMachiyaArchetype({
      widthX: 3.6,
      frontZ: 3.1,
      h1: 2.05,
      h2: 1.05,
      wall1: COL.tsuchiLight,
      wall2: COL.tsuchiMid,
      norenCol: COL.norenOchre,
      roofCol: COL.kawaraDark,
      ridgeCol: COL.ridgeDark,
      withSign: false,
      detailed: true,
      glow,
    }),
    // 3: 白壁・なまこ壁の蔵（土蔵）
    buildKuraArchetype(3.7, 3.1, 4.1, true),
  ]

  const far: HouseArchetype[] = [
    buildMachiyaArchetype({
      widthX: 3.8,
      frontZ: 3.3,
      h1: 2.15,
      h2: 1.5,
      wall1: COL.tsuchiMid,
      wall2: COL.tsuchiLight,
      norenCol: COL.norenIndigo,
      roofCol: COL.kawaraDark,
      ridgeCol: COL.ridgeLight,
      withSign: false,
      detailed: false,
      glow,
    }),
    buildMachiyaArchetype({
      widthX: 3.9,
      frontZ: 3.4,
      h1: 2.2,
      h2: 1.55,
      wall1: COL.itakabe,
      wall2: COL.shikkuiWarm,
      norenCol: COL.norenKaki,
      roofCol: COL.kawaraMid,
      ridgeCol: COL.ridgeLight,
      withSign: false,
      detailed: false,
      glow,
    }),
    buildKuraArchetype(3.7, 3.1, 4.0, false),
  ]
  return { near, far }
}

// ============================================================
// 公開ビルダー群（sceneKit.ts から ?houses=real のときだけ呼ばれる）
// ============================================================

/** 街道の街並み（日本橋・品川・草津・関など）：町家3種＋蔵を InstancedMesh＋LOD で配置 */
export function buildStreet(c: HouseCtx, variant?: string): void {
  const glow = c.mood === 'night' || c.mood === 'dusk'
  const { near, far } = makeTownArchetypes(glow)
  const len = variant === 'long' ? 46 : 28
  const nearPlacements: Placement[] = []
  const farPlacements: Placement[] = []

  let slot = 0
  for (let z = 6; z > 6 - len; z -= 3.7) {
    for (const side of [-1, 1] as const) {
      if (isReserved(c, side, z)) continue
      if (c.rand() < 0.08) continue
      const x = side * (5.65 + (c.rand() - 0.5) * 0.45)
      // 左側(-1)は +X 向き（ry=0）、右側(+1)は -X 向き（ry=PI）で街道に面する
      const ry = side < 0 ? 0 : Math.PI
      const sx = 0.94 + c.rand() * 0.14
      const sy = 0.92 + c.rand() * 0.18
      const sz = 0.96 + c.rand() * 0.12
      const tint = HOUSE_TINTS[slot % HOUSE_TINTS.length]
      // およそ5軒に1軒（手前右の3番目を含む）は白壁・なまこ壁の蔵を混ぜる
      const isKura = slot % 5 === 2
      if (z > -13) {
        const vIdx = isKura ? 3 : slot % 3
        nearPlacements.push({ variant: vIdx, matrix: makeMatrix(x, 0, z, ry, sx, sy, sz), tint })
      } else {
        const vIdx = isKura ? 2 : slot % 2
        farPlacements.push({ variant: vIdx, matrix: makeMatrix(x, 0, z, ry, sx, sy, sz), tint })
      }
      slot += 1
    }
  }

  addInstancedBuildings(c, near, nearPlacements, true)
  addInstancedBuildings(c, far, farPlacements, false)
}

/** 京町家・宿場町家の連なり（京都 三条大橋・鳴海）：出格子・虫籠窓・反り瓦屋根・提灯の町家並み */
export function buildMachiya(c: HouseCtx): void {
  const glow = c.mood === 'night' || c.mood === 'dusk'
  const { near, far } = makeTownArchetypes(glow)
  const nearPlacements: Placement[] = []
  const farPlacements: Placement[] = []

  let slot = 0
  for (let z = 4.2; z > -34; z -= 3.55) {
    for (const side of [-1, 1] as const) {
      if (isReserved(c, side, z)) continue
      const x = side * (6.45 + (c.rand() - 0.5) * 0.25)
      const ry = side < 0 ? 0 : Math.PI
      const sx = 0.98 + c.rand() * 0.1
      const sy = 0.94 + c.rand() * 0.14
      const sz = 0.98 + c.rand() * 0.08
      const tint = HOUSE_TINTS[slot % HOUSE_TINTS.length]
      const isKura = slot % 7 === 5
      if (z > -13) {
        const vIdx = isKura ? 3 : slot % 3
        nearPlacements.push({ variant: vIdx, matrix: makeMatrix(x, 0, z, ry, sx, sy, sz), tint })
      } else {
        const vIdx = isKura ? 2 : slot % 2
        farPlacements.push({ variant: vIdx, matrix: makeMatrix(x, 0, z, ry, sx, sy, sz), tint })
      }
      slot += 1
    }
  }

  addInstancedBuildings(c, near, nearPlacements, true)
  addInstancedBuildings(c, far, farPlacements, false)
}

/**
 * 鳴海「名物有松絞」の絞り問屋（広重『鳴海』を参照）。
 * 街道（+X）に向かって大きく開いた店先・藍の絞り暖簾・吊るされた反物・2階虫籠窓・屋根付き看板。
 */
export function buildArimatsuShop(c: HouseCtx): void {
  // 左手前〜中景の空間を確保して、後続の machiya が店先を塞がないようにする
  c.reserved.push({ side: -1, zMin: -6.2, zMax: 8.0 })

  const buf = createSplit()
  const wX = 4.6
  const fZ = 7.4
  const h1 = 2.45
  const h2 = 1.7
  const xFront = wX * 0.5

  // 基礎・1階背面壁・2階黄土漆喰壁
  buf.shell.addBox(0, 0.1, 0, wX + 0.1, 0.2, fZ + 0.1, 0x7b7870)
  buf.shell.addBox(-0.6, 0.2 + h1 * 0.5, 0, wX - 1.2, h1, fZ, COL.itakabe)
  buf.shell.addBox(0, 0.2 + h1 + h2 * 0.5, 0, wX, h2, fZ, COL.tsuchiLight)

  // 反りのある大きな切妻瓦屋根（瓦の筋＋白漆喰大棟＋鬼瓦）
  addCurvedKawaraRoof(buf, {
    ridgeAxis: 'z',
    cx: 0,
    yBase: 0.2 + h1 + h2,
    cz: 0,
    spanAcross: wX,
    spanAlong: fZ,
    ridgeH: 1.95,
    overhangAcross: 0.78,
    overhangAlong: 0.35,
    roofColor: COL.kawaraDark,
    ridgeColor: COL.ridgeLight,
    gableWallColor: COL.tsuchiLight,
    tileRibs: true,
  })
  addMakabeGableSides(buf, wX, 0.2, 0.2 + h1, 0.2 + h1 + h2, 1.95, fZ)

  // 深い店先の庇（下屋）＋軒柱
  const eaveProj = 1.65
  addFrontEave(buf, xFront, 0.2 + h1 + 0.12, 0, fZ + 0.2, eaveProj, 0.44, true)
  for (const dz of [-fZ * 0.46, -fZ * 0.16, fZ * 0.16, fZ * 0.46]) {
    buf.shell.addBox(xFront + eaveProj - 0.18, 0.2 + (h1 - 0.36) * 0.5, dz, 0.14, h1 - 0.36, 0.14, COL.woodDark)
  }

  // 2階全面の虫籠窓（縦格子：広重『鳴海』の特徴）
  addMakabeFront(buf, xFront, 0.2 + h1, 0.2 + h1 + h2, 0, fZ, 4)
  addLatticeXFace(buf, xFront, 0.2 + h1 + 0.25, 0.2 + h1 + h2 - 0.22, -fZ * 0.45, fZ * 0.45, 18, COL.woodDark, COL.interiorDark, 0.08)

  // 庇の上に乗る小さな屋根付き看板（広重『鳴海』の店先の看板）
  const signX = xFront + eaveProj * 0.62
  const signY = 0.2 + h1 + 0.26
  buf.shell.addBox(signX, signY, 0, 0.14, 0.78, 0.82, COL.woodDark)
  buf.detail.addBox(signX + 0.08, signY, 0, 0.02, 0.64, 0.68, COL.shikkuiWarm)
  buf.shell.addBox(signX, signY + 0.46, 0, 0.44, 0.12, 1.06, COL.kawaraDark)

  // 1階店先：小上がりの板の間・反物（藍・白・朱・浅葱の有松絞り）
  buf.shell.addBox(xFront - 0.25, 0.46, 0, 1.5, 0.52, fZ * 0.88, COL.woodMid)
  const bolts = [COL.norenIndigo, COL.shikkui, 0x265482, COL.lanternRed, COL.norenIndigo, 0x4b7ba8]
  for (let i = 0; i < bolts.length; i++) {
    const z = -fZ * 0.36 + (i / (bolts.length - 1)) * (fZ * 0.72)
    buf.detail.addBox(xFront + 0.48, 1.48, z, 0.05, 1.55, 0.62, bolts[i])
  }

  // 軒先に掛かる大きな藍の有松絞り暖簾（白の菱紋つき）
  addNorenXFace(buf, xFront + eaveProj - 0.12, 0.2 + h1 - 0.34, -fZ * 0.44, fZ * 0.44, 0.78, 6, COL.norenIndigo, COL.shikkui)

  // 店先の縁台
  buf.shell.addBox(xFront + eaveProj + 0.45, 0.26, 2.2, 0.85, 0.42, 2.2, COL.woodMid)

  addSingleBuilding(c, finalizeArchetype(buf), makeMatrix(-6.0, 0, 0.2, 0.12))
}

/**
 * 旅籠（赤坂・御油など）：二階建て・縁側・明るい障子・2階手すり格子・看板・提灯。
 * 広重『赤坂』『御油』を参照。
 */
export function buildInn(c: HouseCtx): void {
  c.reserved.push({ side: -1, zMin: -9.5, zMax: 8.0 })
  const glow = c.mood === 'night' || c.mood === 'dusk'
  const buf = createSplit()

  const wX = 4.6
  const fZ = 8.4
  const h1 = 2.4
  const h2 = 2.0
  const xFront = wX * 0.5

  // 基礎・1階＆2階本体
  buf.shell.addBox(0, 0.1, 0, wX + 0.1, 0.2, fZ + 0.1, 0x7b7870)
  buf.shell.addBox(0, 0.2 + h1 * 0.5, 0, wX, h1, fZ, COL.tsuchiMid)
  buf.shell.addBox(0, 0.2 + h1 + h2 * 0.5, 0, wX, h2, fZ, COL.tsuchiLight)

  // 反りのある大きな切妻瓦屋根
  addCurvedKawaraRoof(buf, {
    ridgeAxis: 'z',
    cx: 0,
    yBase: 0.2 + h1 + h2,
    cz: 0,
    spanAcross: wX,
    spanAlong: fZ,
    ridgeH: 2.0,
    overhangAcross: 0.8,
    overhangAlong: 0.35,
    roofColor: COL.kawaraDark,
    ridgeColor: COL.ridgeLight,
    gableWallColor: COL.tsuchiLight,
    tileRibs: true,
  })
  addMakabeGableSides(buf, wX, 0.2, 0.2 + h1, 0.2 + h1 + h2, 2.0, fZ)

  // 1階庇＋広い木の縁側（広重『赤坂』の縁側と障子）
  addFrontEave(buf, xFront, 0.2 + h1 + 0.1, 0, fZ + 0.24, 1.45, 0.38, true)
  buf.shell.addBox(xFront + 0.65, 0.38, 0, 1.3, 0.18, fZ, COL.woodMid)
  for (const dz of [-fZ * 0.44, -fZ * 0.15, fZ * 0.15, fZ * 0.44]) {
    buf.shell.addBox(xFront + 1.24, 0.2 + (h1 - 0.32) * 0.5, dz, 0.12, h1 - 0.32, 0.12, COL.woodDark)
  }

  // 1階・2階の真壁と障子・格子
  addMakabeFront(buf, xFront, 0.2, 0.2 + h1, 0, fZ, 4)
  addMakabeFront(buf, xFront, 0.2 + h1, 0.2 + h1 + h2, 0, fZ, 4)
  addShojiXFace(buf, xFront, 0.46, 0.2 + h1 - 0.18, -fZ * 0.45, fZ * 0.45, 6, glow)
  addLatticeXFace(buf, xFront, 0.2 + h1 + 0.18, 0.2 + h1 + h2 - 0.22, -fZ * 0.44, fZ * 0.44, 16, COL.woodDark, glow ? COL.shojiGlow : COL.shojiDay, 0.1)

  // 2階手すり（高欄）
  buf.detail.addBox(xFront + 0.28, 0.2 + h1 + 0.65, 0, 0.08, 0.08, fZ * 0.9, COL.woodDark)
  // 看板と軒下の赤い提灯5個
  buf.detail.addBox(xFront + 1.32, 1.55, fZ * 0.42, 0.08, 1.1, 0.44, COL.woodMid)
  buf.detail.addBox(xFront + 1.37, 1.55, fZ * 0.42, 0.02, 0.92, 0.3, COL.shikkuiWarm)
  for (let i = 0; i < 5; i++) {
    const z = -fZ * 0.38 + (i / 4) * (fZ * 0.76)
    addLantern(buf, xFront + 1.18, 0.2 + h1 - 0.52, z, glow ? COL.lanternWarm : COL.lanternRed)
  }

  addSingleBuilding(c, finalizeArchetype(buf), makeMatrix(-6.2, 0, -2.2, 0.1))
}

/**
 * 農家・茶屋（鞠子・袋井・戸塚・川崎・草津・大津など）：
 * thatched は厚みのある丸い茅葺き屋根＋葭簀＋縁台＋立て看板（広重『鞠子』を参照）。
 */
export function buildTeahouse(c: HouseCtx, variant?: string): void {
  c.reserved.push({ side: -1, zMin: -6.4, zMax: 8.0 })
  const isThatched = variant === 'thatched'
  const glow = c.mood === 'night' || c.mood === 'dusk'
  const buf = createSplit()

  const wX = 3.8
  const fZ = 4.8
  const h = 2.25
  const xFront = wX * 0.5

  // 本体（後ろ側は土壁・板壁、前側は吹き放しの茶屋）
  buf.shell.addBox(0, 0.08, 0, wX + 0.1, 0.16, fZ + 0.1, 0x7b7870)
  buf.shell.addBox(-0.45, 0.16 + h * 0.5, 0, wX - 0.9, h, fZ, isThatched ? COL.tsuchiMid : COL.tsuchiLight)
  // 前面の柱（真壁）
  for (const dz of [-fZ * 0.46, 0, fZ * 0.46]) {
    buf.shell.addBox(xFront - 0.08, 0.16 + h * 0.5, dz, 0.14, h, 0.14, COL.woodDark)
  }
  buf.shell.addBox(xFront - 0.08, 0.16 + h - 0.08, 0, 0.14, 0.14, fZ, COL.woodDark)

  if (isThatched) {
    addThatchedRoof(buf, 0, 0.16 + h, 0, wX + 1.0, fZ + 1.1, 2.35, true)
  } else {
    addCurvedKawaraRoof(buf, {
      ridgeAxis: 'z',
      cx: 0,
      yBase: 0.16 + h,
      cz: 0,
      spanAcross: wX,
      spanAlong: fZ,
      ridgeH: 1.45,
      overhangAcross: 0.72,
      overhangAlong: 0.3,
      roofColor: COL.kawaraDark,
      ridgeColor: COL.ridgeDark,
      gableWallColor: COL.tsuchiLight,
      tileRibs: true,
    })
  }

  // 奥の障子と板壁
  addShojiXFace(buf, xFront - 0.92, 0.24, 0.16 + h - 0.2, -fZ * 0.42, fZ * 0.1, 2, glow)
  buf.detail.addBox(xFront - 0.9, 0.16 + h * 0.46, fZ * 0.28, 0.08, h * 0.9, fZ * 0.38, COL.itakabe)
  // 軒の暖簾
  addNorenXFace(buf, xFront + 0.04, 0.16 + h - 0.14, -fZ * 0.4, fZ * 0.4, 0.76, 3, COL.norenIndigo, COL.shikkui)

  // 葭簀（よしず：日除けの簀の子を軒先から斜めに立て掛ける）
  const yzTopX = xFront + 0.25
  const yzBotX = xFront + 1.25
  buf.detail.addQuad([yzBotX, 0.12, -fZ * 0.46], [yzBotX, 0.12, -fZ * 0.02], [yzTopX, h - 0.15, -fZ * 0.02], [yzTopX, h - 0.15, -fZ * 0.46], COL.yoshizu)
  for (let i = 0; i < 6; i++) {
    const z = -fZ * 0.44 + (i / 5) * (fZ * 0.4)
    buf.detail.addQuad([yzBotX + 0.02, 0.14, z - 0.02], [yzBotX + 0.02, 0.14, z + 0.02], [yzTopX + 0.02, h - 0.14, z + 0.02], [yzTopX + 0.02, h - 0.14, z - 0.02], COL.woodMid)
  }

  // 縁台（緋毛氈）＋茶屋の番傘＋立て看板
  buf.shell.addBox(xFront + 1.15, 0.3, 1.1, 0.95, 0.42, 2.1, COL.woodMid)
  buf.detail.addBox(xFront + 1.15, 0.53, 1.1, 0.98, 0.05, 1.95, COL.clothRed)
  buf.detail.addCylinder(xFront + 1.2, 1.25, 1.1, 0.045, 0.05, 2.3, 5, COL.woodDark)
  // 番傘（6角錐）
  const uX = xFront + 1.2
  const uY = 2.45
  const uZ = 1.1
  for (let k = 0; k < 6; k++) {
    const a0 = (k / 6) * Math.PI * 2
    const a1 = ((k + 1) / 6) * Math.PI * 2
    buf.shell.addTriPts([uX, uY + 0.48, uZ], [uX + Math.cos(a0) * 1.45, uY, uZ + Math.sin(a0) * 1.45], [uX + Math.cos(a1) * 1.45, uY, uZ + Math.sin(a1) * 1.45], COL.clothRed)
  }
  // 立て看板（鞠子の名物看板）
  buf.detail.addBox(xFront + 0.85, 0.9, -fZ * 0.48, 0.1, 1.65, 0.48, COL.shikkuiWarm)

  addSingleBuilding(c, finalizeArchetype(buf), makeMatrix(-5.4, 0, -0.8, 0.14))
}

/**
 * 本陣（関「本陣早立」）：大きな入母屋反り瓦屋根＋白い大幔幕（藍の家紋5個）＋真壁＋縁側・障子。
 */
export function buildHonjin(c: HouseCtx, variant?: string): void {
  if (variant !== 'maku') return
  // 本陣の大幔幕（5つの家紋）が両側からしっかり見渡せるよう手前〜本陣周辺を確保
  c.reserved.push({ side: 0, zMin: -12.5, zMax: 3.5 })

  const buf = createSplit()
  const z = -6.5

  // 本陣の堂々たる入母屋反り瓦屋根（正面横長：棟は X 軸）
  addCurvedKawaraRoof(buf, {
    ridgeAxis: 'x',
    cx: 0,
    yBase: 5.4,
    cz: z - 2.4,
    spanAcross: 8.6,
    spanAlong: 28.0,
    ridgeH: 3.1,
    overhangAcross: 1.4,
    overhangAlong: 1.6,
    roofColor: COL.kawaraDark,
    ridgeColor: COL.ridgeLight,
    gableWallColor: COL.shikkuiWarm,
    tileRibs: true,
    hippedEnds: true,
  })

  // 軒桁・柱
  buf.shell.addBox(0, 5.2, z, 30.0, 0.55, 0.9, COL.woodDark)
  for (const x of [-13.5, -7.5, 7.5, 13.5]) {
    buf.shell.addCylinder(x, 2.6, z, 0.36, 0.42, 5.2, 8, COL.woodDark)
  }

  // 母屋・縁側・障子
  buf.shell.addBox(0, 2.2, z - 3.6, 27.6, 4.4, 5.8, COL.tsuchiLight)
  buf.shell.addBox(0, 0.45, z - 0.65, 28.0, 0.32, 1.8, COL.woodMid)
  for (let k = 0; k < 10; k++) {
    const sx = -10.8 + k * 2.4
    buf.detail.addBox(sx, 2.1, z - 0.72, 1.9, 2.3, 0.06, COL.shojiDay)
  }

  // 画面幅いっぱいに軒から垂れる白い大幔幕＋藍の円家紋5個
  buf.shell.addBox(0, 3.25, z + 0.14, 28.0, 3.15, 0.08, 0xfbf8f2)
  for (const dx of [-9.2, -4.6, 0, 4.6, 9.2]) {
    // 外輪（8角リング）＋内円（detail で軽く描画）
    const rOut = 0.6
    const rIn = 0.44
    for (let s = 0; s < 8; s++) {
      const a0 = (s / 8) * Math.PI * 2
      const a1 = ((s + 1) / 8) * Math.PI * 2
      buf.detail.addQuad(
        [dx + Math.cos(a0) * rIn, 3.25 + Math.sin(a0) * rIn, z + 0.2],
        [dx + Math.cos(a0) * rOut, 3.25 + Math.sin(a0) * rOut, z + 0.2],
        [dx + Math.cos(a1) * rOut, 3.25 + Math.sin(a1) * rOut, z + 0.2],
        [dx + Math.cos(a1) * rIn, 3.25 + Math.sin(a1) * rIn, z + 0.2],
        COL.norenIndigo,
      )
    }
    buf.detail.addBox(dx, 3.25, z + 0.2, 0.34, 0.34, 0.03, COL.norenIndigo)
  }

  addSingleBuilding(c, finalizeArchetype(buf), makeMatrix(0, 0, 0, 0))
}

/**
 * 関所・番所（箱根・新居）：反り瓦屋根の関所門＋大番所（真壁・縁側・障子・白藍幔幕・木柵・高札場）。
 */
export function buildSekisho(c: HouseCtx, variant?: string): void {
  const buf = createSplit()

  if (variant === 'small') {
    const z = -6
    const x = 4.2
    // 小さな関所門（反り瓦屋根つき冠木門）
    buf.shell.addCylinder(x - 1.2, 1.6, z, 0.2, 0.24, 3.2, 8, COL.woodDark)
    buf.shell.addCylinder(x + 1.2, 1.6, z, 0.2, 0.24, 3.2, 8, COL.woodDark)
    buf.shell.addBox(x, 3.1, z, 3.4, 0.28, 0.36, COL.woodDark)
    addCurvedKawaraRoof(buf, {
      ridgeAxis: 'x',
      cx: x,
      yBase: 3.26,
      cz: z,
      spanAcross: 1.5,
      spanAlong: 3.4,
      ridgeH: 0.75,
      overhangAcross: 0.35,
      overhangAlong: 0.35,
      roofColor: COL.kawaraDark,
      ridgeColor: COL.ridgeDark,
      gableWallColor: COL.woodDark,
      tileRibs: false,
    })
    // 木柵
    for (let k = 0; k < 4; k++) buf.detail.addBox(x + 1.6 + k * 0.9, 0.6, z, 0.1, 1.2, 0.1, COL.woodMid)
    buf.detail.addBox(x + 2.9, 1.0, z, 3.1, 0.08, 0.08, COL.woodMid)
    // 番所（反り瓦屋根＋真壁＋幔幕）
    buf.shell.addBox(x + 1.0, 0.95, z - 3.2, 3.8, 1.9, 2.6, COL.tsuchiLight)
    addCurvedKawaraRoof(buf, {
      ridgeAxis: 'x',
      cx: x + 1.0,
      yBase: 1.9,
      cz: z - 3.2,
      spanAcross: 2.6,
      spanAlong: 3.8,
      ridgeH: 1.05,
      overhangAcross: 0.45,
      overhangAlong: 0.4,
      roofColor: COL.kawaraDark,
      ridgeColor: COL.ridgeLight,
      gableWallColor: COL.tsuchiLight,
      tileRibs: true,
    })
    buf.detail.addBox(x + 1.0, 1.5, z - 1.85, 2.5, 0.78, 0.05, COL.norenIndigo)
    addSingleBuilding(c, finalizeArchetype(buf), makeMatrix(0, 0, 0, 0))
    return
  }

  // 本格的な関所（新居など）：門＋木柵＋大番所（反り瓦屋根・縁側・障子・白藍幔幕）＋高札場
  const z = -7
  for (const side of [-1, 1] as const) {
    buf.shell.addCylinder(side * 2.4, 2.3, z, 0.32, 0.38, 4.6, 8, COL.woodDark)
  }
  buf.shell.addBox(0, 4.7, z, 6.4, 0.46, 0.56, COL.woodDark)
  addCurvedKawaraRoof(buf, {
    ridgeAxis: 'x',
    cx: 0,
    yBase: 5.0,
    cz: z,
    spanAcross: 3.0,
    spanAlong: 6.8,
    ridgeH: 1.35,
    overhangAcross: 0.6,
    overhangAlong: 0.6,
    roofColor: COL.kawaraDark,
    ridgeColor: COL.ridgeLight,
    gableWallColor: COL.woodDark,
    tileRibs: true,
  })
  // 柵
  for (const side of [-1, 1] as const) {
    for (let k = 0; k < 6; k++) buf.detail.addBox(side * (4 + k * 1.5), 0.8, z, 0.16, 1.6, 0.16, COL.woodMid)
    buf.detail.addBox(side * 7.6, 1.48, z, 8.0, 0.14, 0.14, COL.woodMid)
  }
  // 大番所
  buf.shell.addBox(0, 1.35, -15, 9.2, 2.7, 4.6, COL.tsuchiLight)
  buf.shell.addBox(0, 0.45, -12.1, 9.6, 0.26, 1.4, COL.woodMid)
  addCurvedKawaraRoof(buf, {
    ridgeAxis: 'x',
    cx: 0,
    yBase: 2.7,
    cz: -15,
    spanAcross: 4.6,
    spanAlong: 9.2,
    ridgeH: 2.1,
    overhangAcross: 0.9,
    overhangAlong: 0.8,
    roofColor: COL.kawaraDark,
    ridgeColor: COL.ridgeLight,
    gableWallColor: COL.tsuchiLight,
    tileRibs: true,
    hippedEnds: true,
  })
  for (let k = 0; k < 4; k++) buf.detail.addBox(-3.3 + k * 2.2, 1.6, -12.66, 1.65, 1.5, 0.08, COL.shojiDay)
  // 白と藍の縞幔幕
  for (let k = 0; k < 8; k++) buf.detail.addBox(-3.5 + k * 1.0, 3.15, -12.55, 0.98, 1.65, 0.06, k % 2 ? COL.shikkui : COL.norenIndigo)
  // 高札場（小屋根付き）
  buf.shell.addBox(5.6, 2.2, -2, 2.4, 1.4, 0.12, COL.shikkuiWarm)
  for (const dx of [-1, 1]) buf.shell.addCylinder(5.6 + dx, 1.2, -2, 0.07, 0.07, 2.4, 6, COL.woodDark)
  addCurvedKawaraRoof(buf, {
    ridgeAxis: 'x',
    cx: 5.6,
    yBase: 3.0,
    cz: -2,
    spanAcross: 0.8,
    spanAlong: 2.8,
    ridgeH: 0.45,
    overhangAcross: 0.25,
    overhangAlong: 0.25,
    roofColor: COL.kawaraDark,
    ridgeColor: COL.ridgeDark,
    gableWallColor: COL.woodDark,
    tileRibs: false,
  })
  // 三道具の立て掛け
  for (let k = 0; k < 3; k++) buf.detail.addCylinder(-6 + k * 0.35, 1.7, -3, 0.04, 0.04, 3.2, 5, COL.woodDark)

  addSingleBuilding(c, finalizeArchetype(buf), makeMatrix(0, 0, 0, 0))
}

/** 単体の家（互換用） */
export function buildHouse(c: HouseCtx, x: number, z: number, w: number, d: number, floors: number, side: number): void {
  const glow = c.mood === 'night' || c.mood === 'dusk'
  const arch = buildMachiyaArchetype({
    widthX: w,
    frontZ: d,
    h1: 2.0,
    h2: floors > 1 ? 1.45 : 0.75,
    wall1: COL.tsuchiMid,
    wall2: COL.tsuchiLight,
    norenCol: COL.norenIndigo,
    roofCol: COL.kawaraDark,
    ridgeCol: COL.ridgeLight,
    withSign: false,
    detailed: true,
    glow,
  })
  addSingleBuilding(c, arch, makeMatrix(x, 0, z, side < 0 ? 0 : Math.PI))
}
