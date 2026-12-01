import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import scenesJson from '../data/scenes.json'
import { REGIONS } from '../engine'
import { buildMotifs, makeCtx, type Mood } from './sceneKit'
import * as realTrees from './trees'
import { buildBigPine, buildCedar, buildPine, buildPineLane, type TreeCtx } from './trees'

function makeRand(seed: number): () => number {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function makeTestCtx(seed = 1, mood = 'day'): TreeCtx {
  return { g: new THREE.Group(), rand: makeRand(seed), mood, gradientMap: null, effects: [] }
}

function statsOf(group: THREE.Group): { meshes: number; lines: number; triangles: number } {
  let meshes = 0
  let lines = 0
  let triangles = 0
  group.traverse((o) => {
    if ((o as THREE.InstancedMesh).isInstancedMesh) {
      const im = o as THREE.InstancedMesh
      meshes += 1
      const idx = im.geometry.getIndex()
      const triPerInst = idx ? idx.count / 3 : im.geometry.getAttribute('position').count / 3
      triangles += triPerInst * im.count
    } else if ((o as THREE.Mesh).isMesh) {
      const m = o as THREE.Mesh
      meshes += 1
      const idx = m.geometry.getIndex()
      triangles += idx ? idx.count / 3 : m.geometry.getAttribute('position').count / 3
    } else if ((o as THREE.LineSegments).isLineSegments) {
      lines += 1
    }
  })
  return { meshes, lines, triangles }
}

describe('リアル木生成（trees.ts）', () => {
  it('吉原（bigpine:lane）は InstancedMesh で軽く並び、幹と枝にだけ輪郭線を引く', () => {
    const c = makeTestCtx(14)
    buildBigPine(c, 'lane')
    const st = statsOf(c.g)
    expect(st.meshes).toBeLessThanOrEqual(12)
    expect(st.lines).toBe(1)
    expect(st.triangles).toBeGreaterThan(2000)
    expect(st.triangles).toBeLessThan(20000)
    c.g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        expect((o as THREE.Mesh).geometry.userData.noOutline).toBe(true)
      }
    })
  })

  it('浜松（bigpine:bonfire）と松並木（pinelane）と単体松が予算内で生成される', () => {
    const c1 = makeTestCtx(29)
    buildBigPine(c1, 'bonfire')
    const st1 = statsOf(c1.g)
    expect(st1.meshes).toBe(2)
    expect(st1.lines).toBe(1)
    expect(st1.triangles).toBeLessThan(4000)

    const c2 = makeTestCtx(30)
    buildPineLane(c2)
    const st2 = statsOf(c2.g)
    expect(st2.meshes).toBeLessThanOrEqual(12)
    expect(st2.lines).toBe(1)
    expect(st2.triangles).toBeLessThan(20000)

    const c3 = makeTestCtx(31)
    buildPine(c3, 10, -14, 4.5)
    expect(statsOf(c3.g).meshes).toBe(2)
  })

  it('箱根などの杉林（cedar）は InstancedMesh で予算内に収まる', () => {
    const c = makeTestCtx(10, 'mist')
    buildCedar(c)
    const st = statsOf(c.g)
    expect(st.meshes).toBeLessThanOrEqual(12)
    expect(st.lines).toBe(1)
    expect(st.triangles).toBeGreaterThan(2000)
    expect(st.triangles).toBeLessThan(20000)
  })

  it('全73場面で ?trees=real を有効にしてもエラーなく、Mesh 数が 500 以下に収まる', () => {
    const scenes = scenesJson as Record<string, { motifs: string[]; mood: Mood }>
    const region = REGIONS.shizuoka
    let maxMeshes = 0
    for (const [name, def] of Object.entries(scenes)) {
      // signpost は document.createElement('canvas') を使うため、node 環境では signpost を除外して検証
      const motifs = def.motifs.filter((m) => !m.startsWith('signpost'))
      const g = new THREE.Group()
      const ctx = makeCtx(g, makeRand(name.length * 97 + 1), region, def.mood, realTrees)
      buildMotifs(ctx, motifs)
      const st = statsOf(g)
      if (st.meshes > maxMeshes) maxMeshes = st.meshes
      expect(st.meshes, name).toBeLessThanOrEqual(500)
    }
    expect(maxMeshes).toBeLessThanOrEqual(500)
  })
})
