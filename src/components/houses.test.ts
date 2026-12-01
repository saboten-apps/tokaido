import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import scenesJson from '../data/scenes.json'
import { REGIONS } from '../engine'
import * as realHouses from './houses'
import { buildArimatsuShop, buildHonjin, buildInn, buildMachiya, buildSekisho, buildStreet, buildTeahouse, type HouseCtx } from './houses'
import { buildMotifs, makeCtx, type Mood } from './sceneKit'
import * as realTrees from './trees'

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

function makeTestCtx(seed = 1, mood = 'day'): HouseCtx {
  return { g: new THREE.Group(), rand: makeRand(seed), mood, gradientMap: null, reserved: [] }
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

describe('江戸家屋セット（houses.ts）', () => {
  it('街並み（street：町家＋蔵）と京町家（machiya）が InstancedMesh で軽く並ぶ', () => {
    const c1 = makeTestCtx(1)
    buildStreet(c1)
    const st1 = statsOf(c1.g)
    expect(st1.meshes).toBeLessThanOrEqual(8)
    expect(st1.lines).toBe(1)
    expect(st1.triangles).toBeGreaterThan(2000)
    expect(st1.triangles).toBeLessThan(25000)

    const c2 = makeTestCtx(55, 'dusk')
    buildMachiya(c2)
    const st2 = statsOf(c2.g)
    expect(st2.meshes).toBeLessThanOrEqual(8)
    expect(st2.lines).toBe(1)
    expect(st2.triangles).toBeGreaterThan(3000)
    expect(st2.triangles).toBeLessThan(25000)
    c2.g.traverse((o) => {
      if ((o as THREE.Mesh).isMesh) {
        expect((o as THREE.Mesh).geometry.userData.noOutline).toBe(true)
      }
    })
  })

  it('有松絞り問屋・旅籠・茅葺き茶屋・本陣・関所が予算内で生成される', () => {
    for (const fn of [
      (c: HouseCtx) => buildArimatsuShop(c),
      (c: HouseCtx) => buildInn(c),
      (c: HouseCtx) => buildTeahouse(c, 'thatched'),
      (c: HouseCtx) => buildTeahouse(c),
      (c: HouseCtx) => buildHonjin(c, 'maku'),
      (c: HouseCtx) => buildSekisho(c, 'small'),
      (c: HouseCtx) => buildSekisho(c),
    ]) {
      const c = makeTestCtx(40)
      fn(c)
      const st = statsOf(c.g)
      expect(st.meshes).toBe(1)
      expect(st.lines).toBe(1)
      expect(st.triangles).toBeLessThan(8000)
    }
  })

  it('全73場面でリアル木＋リアル家を有効にしてもエラーなく、Mesh 数が 500 以下に収まる', () => {
    const scenes = scenesJson as Record<string, { motifs: string[]; mood: Mood }>
    const region = REGIONS.shizuoka
    let maxMeshes = 0
    for (const [name, def] of Object.entries(scenes)) {
      const motifs = def.motifs.filter((m) => !m.startsWith('signpost'))
      const g = new THREE.Group()
      const ctx = makeCtx(g, makeRand(name.length * 97 + 1), region, def.mood, realTrees, realHouses)
      buildMotifs(ctx, motifs)
      const st = statsOf(g)
      if (st.meshes > maxMeshes) maxMeshes = st.meshes
      expect(st.meshes, name).toBeLessThanOrEqual(500)
    }
    expect(maxMeshes).toBeLessThanOrEqual(500)
  })
})
