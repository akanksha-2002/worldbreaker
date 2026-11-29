// The battlefield: one continuous, flat, jade-tiled arena ringed by a decorative fence and
// monumental pillars. It never changes — all of the fight's complexity comes from Vorax.
import { engine, Entity, Transform, MeshCollider, MeshRenderer, Material, TextureWrapMode, ParticleSystem, PBParticleSystem_BlendMode, CameraModeArea, CameraType } from '@dcl/sdk/ecs'
import { Color4, Quaternion } from '@dcl/sdk/math'
import { M, MatDef, mat, applyMat, spawn, v, WORLD, ARENA, SPARK_TEX } from './util'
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

  // The Genesis Sanctuary model: its floor sits at y = 3.53 in model space and is levelled by the
  // slot rotation; we drop it 0.28 m so its uneven AI-generated floor never pokes through our own
  // flat jade floor (which is the surface the player actually walks on).
  const root = spawn({ pos: v((A.minX + A.maxX) / 2, -3.51 - 0.45, (A.minZ + A.maxZ) / 2 + 2) })
  const custom = model('battlefield', root)
  if (custom) {
    jadeFloor()
    battleFence()
  }
  craterWall()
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

  // Atmosphere: rising embers everywhere, and falling grey ash
  const motes = spawn({ pos: v(c, 1, c) })
  ParticleSystem.create(motes, {
    texture: SPARK_TEX,
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,

    rate: 30,
    lifetime: 6,
    maxParticles: 180,
    initialSize: { start: 0.08, end: 0.2 },
    sizeOverTime: { start: 1, end: 0.2 },
    initialVelocitySpeed: { start: 0.4, end: 1.2 },
    gravity: -0.25,
    initialColor: { start: Color4.create(1, 0.55, 0.15, 1), end: Color4.create(1, 0.3, 0.05, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    shape: ParticleSystem.Shape.Box({ size: v(size + 10, 2, A.maxZ - A.minZ + 10) })
  })
  const ash = spawn({ pos: v(c, 16, c) })
  ParticleSystem.create(ash, {
    texture: SPARK_TEX,

    rate: 14,
    lifetime: 12,
    maxParticles: 160,
    initialSize: { start: 0.12, end: 0.3 },
    initialVelocitySpeed: { start: 0.1, end: 0.4 },
    gravity: 0.12,
    initialColor: { start: Color4.create(0.35, 0.32, 0.3, 0.8), end: Color4.create(0.2, 0.18, 0.18, 0.8) },
    colorOverTime: { start: Color4.create(1, 1, 1, 0.8), end: Color4.create(1, 1, 1, 0) },
    shape: ParticleSystem.Shape.Box({ size: v(size + 20, 4, A.maxZ - A.minZ + 20) })
  })
}

const BASALT = mat('#1E1716', { r: 0.9 })
const BASALT_HI = mat('#2E2422', { r: 0.85 })
const BRONZE_T = mat('#9A7440', { m: 0.8, r: 0.35 })
const MOLTEN_RAIL = mat('#3A0A06', { glow: '#FF5A14', ei: 2.4, r: 0.4 })

/** Fire bowl on a post: a bronze dish with a flickering flame and smoke. */
function brazier(x: number, y: number, z: number, big = false) {
  const k = big ? 1.5 : 1
  spawn({ shape: 'cyl', pos: v(x, y, z), scale: v(1.1 * k, 0.35 * k, 1.1 * k), rBot: 0.32, rTop: 0.5, m: BRONZE_T })
  spawn({ shape: 'cyl', pos: v(x, y + 0.18 * k, z), scale: v(0.9 * k, 0.05, 0.9 * k), m: M.moltenHot })
  const fire = spawn({ pos: v(x, y + 0.3 * k, z) })
  ParticleSystem.create(fire, {
    texture: SPARK_TEX,
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,

    rate: big ? 40 : 26,
    lifetime: 0.9,
    maxParticles: 48,
    initialSize: { start: 0.35 * k, end: 0.6 * k },
    sizeOverTime: { start: 1, end: 0.1 },
    initialVelocitySpeed: { start: 1.4, end: 2.6 },
    gravity: -0.6,
    initialColor: { start: Color4.create(1, 0.75, 0.25, 1), end: Color4.create(1, 0.35, 0.05, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(0.6, 0.1, 0.02, 0) },
    shape: ParticleSystem.Shape.Sphere({ radius: 0.25 * k })
  })
}

/** The arena fence: basalt posts with bronze caps, glowing molten rails and fire braziers. */
function battleFence() {
  const A = ARENA
  const sx = A.maxX - A.minX
  const sz = A.maxZ - A.minZ
  const e = 0.9 // just outside the walkable edge
  const sides: [number, number, number, number, number][] = [
    // x0, z0, dx, dz, length
    [A.minX - e, A.minZ - e, 1, 0, sx + 2 * e],
    [A.minX - e, A.maxZ + e, 1, 0, sx + 2 * e],
    [A.minX - e, A.minZ - e, 0, 1, sz + 2 * e],
    [A.maxX + e, A.minZ - e, 0, 1, sz + 2 * e]
  ]
  for (const [x0, z0, dx, dz, len] of sides) {
    const n = Math.round(len / 3.5)
    for (let i = 0; i <= n; i++) {
      const x = x0 + dx * (len * i) / n
      const z = z0 + dz * (len * i) / n
      const corner = i === 0 || i === n
      const major = corner || i % 4 === 0
      const h = major ? 3.2 : 1.9
      const w = major ? 0.9 : 0.5
      spawn({ shape: 'box', pos: v(x, h / 2, z), scale: v(w, h, w), euler: [0, 45 * (i % 2), 0], m: i % 2 ? BASALT_HI : BASALT })
      spawn({ shape: 'box', pos: v(x, h + 0.08, z), scale: v(w + 0.2, 0.16, w + 0.2), m: BRONZE_T })
      if (major && !corner) brazier(x, h + 0.2, z)
      if (corner) {
        spawn({ shape: 'box', pos: v(x, 3.2 + 2.2, z), scale: v(1.3, 4.4, 1.3), m: BASALT })
        brazier(x, 7.8, z, true)
      }
    }
    // rails: two glowing molten bars and a bronze top rail
    const cx = x0 + (dx * len) / 2
    const cz = z0 + (dz * len) / 2
    for (const [y, th, m] of [
      [0.6, 0.14, MOLTEN_RAIL],
      [1.25, 0.14, MOLTEN_RAIL],
      [1.85, 0.12, BRONZE_T]
    ] as [number, number, MatDef][])
      spawn({ shape: 'box', pos: v(cx, y, cz), scale: v(dx ? len : th, th, dz ? len : th), m })
    // a low basalt curb along the base
    spawn({ shape: 'box', pos: v(cx, 0.15, cz), scale: v(dx ? len : 0.9, 0.3, dz ? len : 0.9), m: BASALT })
  }
}

/** A ring of jagged volcanic cliffs at the scene edge hides the outside world. */
function craterWall() {
  const W = WORLD
  const ring: [number, number, number][] = [] // x, z, yaw
  const inset = 4
  const step = 7
  for (let t = inset; t <= W - inset; t += step) {
    ring.push([t, inset, 0], [t, W - inset, 180], [inset, t, 90], [W - inset, t, -90])
  }
  let i = 0
  for (const [x, z, yaw] of ring) {
    i++
    const h = 16 + ((i * 37) % 11) + (i % 3) * 3
    const w = 11 + (i % 4)
    const holder = spawn({ pos: v(x, h * 0.42, z), euler: [((i * 13) % 9) - 4, yaw + ((i * 29) % 24) - 12, 90 + ((i * 7) % 10) - 5], scale: v(h, w, 6) })
    const m = model('rockChunk', holder)
    if (!m) {
      MeshRenderer.setBox(holder)
      applyMat(holder, BASALT)
    }
  }
  // solid dark backing so no daylight leaks between the cliffs
  const b = 1.2
  for (const [x, z, sx, sz] of [
    [W / 2, b, W, 1],
    [W / 2, W - b, W, 1],
    [b, W / 2, 1, W],
    [W - b, W / 2, 1, W]
  ])
    spawn({ shape: 'box', pos: v(x, 11, z), scale: v(sx, 22, sz), m: BASALT })
}

/** Flat, tiled jade floor using the supplied jade texture (mirror-tiled so it's seamless). */
function jadeFloor() {
  const A = ARENA
  const cx = (A.minX + A.maxX) / 2
  const cz = (A.minZ + A.maxZ) / 2
  const w = A.maxX - A.minX + 5
  const d = A.maxZ - A.minZ + 5
  const tile = 6 // metres per texture repeat
  const ru = w / tile
  const rv = d / tile
  const floor = engine.addEntity()
  Transform.create(floor, { position: v(cx, 0.02, cz), rotation: Quaternion.fromEulerDegrees(90, 0, 0), scale: v(w, d, 1) })
  MeshRenderer.setPlane(floor, [0, 0, ru, 0, ru, rv, 0, rv, 0, 0, ru, 0, ru, rv, 0, rv])
  Material.setPbrMaterial(floor, {
    texture: Material.Texture.Common({ src: 'assets/textures/jade_floor.jpg', wrapMode: TextureWrapMode.TWM_MIRROR }),
    albedoColor: Color4.create(0.92, 1, 0.95, 1),
    metallic: 0.05,
    roughness: 0.55
  })
  // large flagstone grout lines and a bronze border
  const GROUT_LINE = mat('#0E2620', { r: 0.95 })
  const BRONZE = mat('#8C6A3C', { m: 0.75, r: 0.4 })
  for (let x = A.minX - 2.5 + tile; x < A.maxX + 2.5 - 0.5; x += tile) spawn({ shape: 'box', pos: v(x, 0.025, cz), scale: v(0.1, 0.006, d), m: GROUT_LINE })
  for (let z = A.minZ - 2.5 + tile; z < A.maxZ + 2.5 - 0.5; z += tile) spawn({ shape: 'box', pos: v(cx, 0.025, z), scale: v(w, 0.006, 0.1), m: GROUT_LINE })
  for (const [x, z, sx, sz] of [
    [cx, A.minZ - 0.4, w - 4, 0.3],
    [cx, A.maxZ + 0.4, w - 4, 0.3],
    [A.minX - 0.4, cz, 0.3, d - 4],
    [A.maxX + 0.4, cz, 0.3, d - 4]
  ])
    spawn({ shape: 'box', pos: v(x, 0.03, z), scale: v(sx, 0.01, sz), m: BRONZE })
  // a bronze-and-jade medallion marks the centre
  spawn({ shape: 'cyl', pos: v(cx, 0.03, cz), scale: v(10, 0.01, 10), m: BRONZE })
  spawn({ shape: 'cyl', pos: v(cx, 0.035, cz), scale: v(9.4, 0.01, 9.4), m: mat('#2F6B58', { r: 0.4, m: 0.1 }) })
  spawn({ shape: 'cyl', pos: v(cx, 0.04, cz), scale: v(4, 0.01, 4), m: BRONZE })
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
