// The battlefield: one continuous, flat, jade-tiled arena ringed by a decorative fence and
// monumental pillars. It never changes — all of the fight's complexity comes from Vorax.
import { engine, Entity, Transform, MeshCollider, ParticleSystem, CameraModeArea, CameraType } from '@dcl/sdk/ecs'
import { Color4, Quaternion } from '@dcl/sdk/math'
import { M, MatDef, mat, applyMat, spawn, v, WORLD, ARENA } from './util'
import { model } from './assets'

const glowCrystals: { e: Entity; m: MatDef }[] = []
const pillarGems: Entity[] = []
let worldTime = 0

// Battlefield palette (jade, gold and dark stone)
const JADE_A = mat('#3FAF8A', { r: 0.35, m: 0.15 })
const JADE_B = mat('#2E9575', { r: 0.35, m: 0.15 })
const JADE_C = mat('#57C9A0', { r: 0.3, m: 0.15 })
const JADE_DIM_A = mat('#2B6B5E', { r: 0.5 })
const JADE_DIM_B = mat('#1F5A4E', { r: 0.5 })
const GROUT = mat('#14322C', { r: 0.9 })
const TRIM = mat('#D9B45A', { m: 0.8, r: 0.3 })
const TRIM_GLOW = mat('#FFE6A0', { glow: '#FFC94A', ei: 1.6 })
const STONE = mat('#E8E0CC', { r: 0.6 })
const STONE_DARK = mat('#9E9580', { r: 0.7 })
const PLINTH = mat('#2A2438', { r: 0.8 })
const GEM = mat('#7FFFD4', { glow: '#3FFFC0', ei: 2.5, a: 0.9, r: 0.15 })

/** There is no river any more; kept so the corruption grid's safety check still compiles. */
export function inRiver(_x: number, _z: number) {
  return false
}

function pillar(x: number, z: number, h: number, r: number) {
  const root = spawn({ pos: v(x, 0, z) })
  spawn({ shape: 'box', parent: root, pos: v(0, 0.6, 0), scale: v(r * 3, 1.2, r * 3), m: PLINTH, collider: true })
  spawn({ shape: 'box', parent: root, pos: v(0, 1.35, 0), scale: v(r * 2.6, 0.3, r * 2.6), m: TRIM })
  spawn({ shape: 'cyl', parent: root, pos: v(0, 1.5 + h / 2, 0), scale: v(r * 2, h, r * 2), m: STONE, collider: true })
  for (let i = 0; i < 3; i++) spawn({ shape: 'cyl', parent: root, pos: v(0, 1.5 + h * (0.25 + i * 0.25), 0), scale: v(r * 2.1, 0.25, r * 2.1), m: TRIM })
  spawn({ shape: 'box', parent: root, pos: v(0, 1.5 + h + 0.4, 0), scale: v(r * 2.8, 0.8, r * 2.8), m: STONE_DARK })
  spawn({ shape: 'box', parent: root, pos: v(0, 1.5 + h + 0.9, 0), scale: v(r * 3.1, 0.25, r * 3.1), m: TRIM })
  const gem = spawn({ shape: 'box', parent: root, pos: v(0, 1.5 + h + 2.2, 0), scale: v(r * 1.1, r * 2, r * 1.1), euler: [45, 0, 45], m: GEM })
  pillarGems.push(gem)
  glowCrystals.push({ e: gem, m: GEM })
}

export function buildWorld() {
  const W = WORLD
  const c = W / 2
  const A = ARENA
  const size = A.maxX - A.minX

  // Always third-person inside the arena (best framing for a giant boss)
  const cam = engine.addEntity()
  Transform.create(cam, { position: v(c, 4, c) })
  CameraModeArea.create(cam, { area: v(W, 12, W), mode: CameraType.CT_THIRD_PERSON })

  // Ground with the one physical floor collider
  spawn({ shape: 'box', pos: v(c, -0.5, c), scale: v(W, 1, W), m: PLINTH, collider: true })

  const root = spawn({ pos: v(c, 0, c) })
  const custom = model('battlefield', root)
  if (!custom) {
    // --- jade tile floor: grout base + slightly raised tiles in three shades
    spawn({ shape: 'box', pos: v(c, 0.01, c), scale: v(size + 1.2, 0.02, size + 1.2), m: GROUT })
    const N = 14
    const T = size / N
    for (let i = 0; i < N; i++) {
      for (let j = 0; j < N; j++) {
        const x = A.minX + T * (i + 0.5)
        const z = A.minZ + T * (j + 0.5)
        const ring = Math.max(Math.abs(i - (N - 1) / 2), Math.abs(j - (N - 1) / 2))
        const m = ring > N / 2 - 1.5 ? ((i + j) % 2 ? JADE_DIM_A : JADE_DIM_B) : (i + j) % 2 ? JADE_A : (i * 7 + j * 3) % 5 === 0 ? JADE_C : JADE_B
        spawn({ shape: 'box', pos: v(x, 0.04, z), scale: v(T - 0.22, 0.06, T - 0.22), m })
      }
    }
    // central medallion
    spawn({ shape: 'cyl', pos: v(c, 0.075, c), scale: v(15, 0.02, 15), m: TRIM })
    spawn({ shape: 'cyl', pos: v(c, 0.085, c), scale: v(14, 0.02, 14), m: JADE_C })
    spawn({ shape: 'cyl', pos: v(c, 0.095, c), scale: v(8.4, 0.02, 8.4), m: TRIM })
    spawn({ shape: 'cyl', pos: v(c, 0.105, c), scale: v(7.6, 0.02, 7.6), m: JADE_B })
    for (let k = 0; k < 8; k++) spawn({ shape: 'box', pos: v(c, 0.1, c), scale: v(0.3, 0.02, 14.6), euler: [0, k * 22.5, 0], m: TRIM })
    // gold border inlay
    for (const [x, z, sx, sz] of [
      [c, A.minZ + 0.3, size, 0.35],
      [c, A.maxZ - 0.3, size, 0.35],
      [A.minX + 0.3, c, 0.35, size],
      [A.maxX - 0.3, c, 0.35, size]
    ])
      spawn({ shape: 'box', pos: v(x, 0.08, z), scale: v(sx, 0.03, sz), m: TRIM_GLOW })

    // --- decorative fence: jade posts with gold caps and two gold rails
    const step = 4
    for (let k = 0; k <= size / step; k++) {
      const t = A.minX + k * step
      for (const [x, z] of [
        [t, A.minZ - 0.6],
        [t, A.maxZ + 0.6],
        [A.minX - 0.6, t],
        [A.maxX + 0.6, t]
      ]) {
        spawn({ shape: 'box', pos: v(x, 0.8, z), scale: v(0.45, 1.6, 0.45), m: JADE_B })
        spawn({ shape: 'sphere', pos: v(x, 1.75, z), scale: 0.4, m: TRIM })
      }
    }
    for (const y of [0.55, 1.25]) {
      spawn({ shape: 'box', pos: v(c, y, A.minZ - 0.6), scale: v(size, 0.12, 0.12), m: TRIM })
      spawn({ shape: 'box', pos: v(c, y, A.maxZ + 0.6), scale: v(size, 0.12, 0.12), m: TRIM })
      spawn({ shape: 'box', pos: v(A.minX - 0.6, y, c), scale: v(0.12, 0.12, size), m: TRIM })
      spawn({ shape: 'box', pos: v(A.maxX + 0.6, y, c), scale: v(0.12, 0.12, size), m: TRIM })
    }

    // --- monumental pillars around the arena (corners are the tallest)
    const off = 3
    for (const [x, z] of [
      [A.minX - off, A.minZ - off],
      [A.maxX + off, A.minZ - off],
      [A.minX - off, A.maxZ + off],
      [A.maxX + off, A.maxZ + off]
    ])
      pillar(x, z, 22, 1.4)
    for (const f of [0.25, 0.5, 0.75]) {
      const t = A.minX + size * f
      pillar(t, A.minZ - off, 15, 1)
      pillar(t, A.maxZ + off, 15, 1)
      pillar(A.minX - off, t, 15, 1)
      pillar(A.maxX + off, t, 15, 1)
    }
  }

  // Invisible boundary walls at the fence line (kept even with a custom battlefield model)
  for (const [x, z, sx, sz] of [
    [c, A.minZ - 0.6, size + 2, 0.6],
    [c, A.maxZ + 0.6, size + 2, 0.6],
    [A.minX - 0.6, c, 0.6, size + 2],
    [A.maxX + 0.6, c, 0.6, size + 2]
  ]) {
    const wall = engine.addEntity()
    Transform.create(wall, { position: v(x, 3, z), scale: v(sx, 6, sz) })
    MeshCollider.setBox(wall)
  }

  // Drifting jade motes for atmosphere
  const motes = spawn({ pos: v(c, 3, c) })
  ParticleSystem.create(motes, {
    rate: 12,
    lifetime: 5,
    maxParticles: 60,
    initialSize: { start: 0.12, end: 0.22 },
    initialVelocitySpeed: { start: 0.1, end: 0.4 },
    gravity: -0.03,
    initialColor: { start: Color4.create(0.5, 1, 0.85, 1), end: Color4.create(1, 0.9, 0.5, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 0.9), end: Color4.create(1, 1, 1, 0) },
    shape: ParticleSystem.Shape.Box({ size: v(size, 5, size) })
  })
}

// ---------------------------------------------------------------- mood

/** 0 = healthy, 1 = phase II (corrupted light), 2 = restored after victory */
export function setWorldMood(level: number) {
  for (const g of glowCrystals) applyMat(g.e, level === 1 ? M.vHornHot : level === 2 ? M.crystalGold : g.m)
}

export function resetWorldMood() {
  setWorldMood(0)
}

/** Every crystal on the battlefield flares (Extinction Pulse). */
export function flareCrystals(on: boolean) {
  for (const g of glowCrystals) applyMat(g.e, on ? M.vCoreHot : M.vHornHot)
}

export function worldSystem(dt: number) {
  worldTime += dt
  for (let i = 0; i < pillarGems.length; i++) {
    Transform.getMutable(pillarGems[i]).rotation = Quaternion.fromEulerDegrees(45, worldTime * 40 + i * 30, 45)
  }
}
