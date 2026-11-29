// The Shattered Kingdom of Auralis: terrain, three regions and background scenery.
import { engine, Entity, Transform, ParticleSystem, TextShape, Billboard, BillboardMode } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { M, MatDef, applyMat, spawn, v, rand, pick, heightBlocks, ramps } from './util'

type Flower = { petals: Entity; open: number; target: number; base: number }
const flowers: Flower[] = []
const waterParts: Entity[] = []
const glowCrystals: Entity[] = []
const islands: { e: Entity; y: number; phase: number }[] = []
let worldTime = 0

// ---------------------------------------------------------------- pieces

function terrace(minX: number, maxX: number, minZ: number, maxZ: number, top: number) {
  heightBlocks.push({ minX, maxX, minZ, maxZ, top })
  const cx = (minX + maxX) / 2
  const cz = (minZ + maxZ) / 2
  spawn({ shape: 'box', pos: v(cx, top / 2 - 0.05, cz), scale: v(maxX - minX, top + 0.1, maxZ - minZ), m: M.stoneDark, collider: true })
  spawn({ shape: 'box', pos: v(cx, top, cz), scale: v(maxX - minX + 0.3, 0.12, maxZ - minZ + 0.3), m: M.grassDark })
}

function tree(x: number, z: number, s = 1, leaf: MatDef = M.leafPink) {
  spawn({ shape: 'cyl', pos: v(x, 2 * s, z), scale: v(0.9 * s, 4 * s, 0.9 * s), m: M.trunk, collider: true })
  spawn({ shape: 'sphere', pos: v(x, 4.8 * s, z), scale: v(4.6 * s, 3.6 * s, 4.6 * s), m: leaf })
  spawn({ shape: 'sphere', pos: v(x + 1.4 * s, 4.1 * s, z + 0.6 * s), scale: v(2.8 * s, 2.4 * s, 2.8 * s), m: leaf })
  spawn({ shape: 'sphere', pos: v(x - 1.1 * s, 5.6 * s, z - 0.7 * s), scale: v(2.6 * s, 2.2 * s, 2.6 * s), m: leaf })
}

function crystalFormation(x: number, z: number, s = 1, y = 0) {
  const n = 4
  for (let i = 0; i < n; i++) {
    const h = rand(2.5, 6) * s
    const m = i % 2 === 0 ? M.crystalCyan : M.crystalPink
    const e = spawn({
      shape: 'box',
      pos: v(x + rand(-1.2, 1.2) * s, y + h / 2 - 0.2, z + rand(-1.2, 1.2) * s),
      scale: v(0.9 * s, h, 0.9 * s),
      euler: [rand(-18, 18), rand(0, 90), rand(-18, 18)],
      m,
      collider: i === 0
    })
    glowCrystals.push(e)
  }
}

function mushroom(x: number, z: number, s = 1) {
  spawn({ shape: 'cyl', pos: v(x, 0.6 * s, z), scale: v(0.4 * s, 1.2 * s, 0.4 * s), m: M.ivory })
  spawn({ shape: 'sphere', pos: v(x, 1.25 * s, z), scale: v(1.6 * s, 0.7 * s, 1.6 * s), m: pick([M.petalPink, M.petalBlue, M.crystalGold]) })
}

function giantFlower(x: number, z: number, y = 0, s = 1) {
  const h = rand(2.6, 4.2) * s
  spawn({ shape: 'cyl', pos: v(x, y + h / 2, z), scale: v(0.25 * s, h, 0.25 * s), m: M.stem })
  spawn({ shape: 'sphere', pos: v(x + 0.5 * s, y + h * 0.45, z), scale: v(1.2 * s, 0.2 * s, 0.6 * s), m: M.leafGreen, euler: [0, 0, 20] })
  const head = spawn({ pos: v(x, y + h, z), euler: [rand(-15, 15), rand(0, 360), 0] })
  const pm = pick([M.petalPink, M.petalYellow, M.petalBlue])
  const petals = spawn({ parent: head, scale: 0.5 })
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    spawn({
      shape: 'sphere',
      parent: petals,
      pos: v(Math.cos(a) * 1.0 * s, 0, Math.sin(a) * 1.0 * s),
      scale: v(1.3 * s, 0.25 * s, 0.8 * s),
      rot: Quaternion.fromEulerDegrees(0, (-a * 180) / Math.PI, 0),
      m: pm
    })
  }
  spawn({ shape: 'sphere', parent: head, scale: 0.8 * s, m: M.crystalGold })
  flowers.push({ petals, open: 0.55, target: 0.55, base: 0.55 })
}

function column(x: number, z: number, h: number, y = 0, m: MatDef = M.ruin, collider = true) {
  spawn({ shape: 'cyl', pos: v(x, y + h / 2, z), scale: v(1.2, h, 1.2), m, collider })
  spawn({ shape: 'box', pos: v(x, y + 0.2, z), scale: v(1.6, 0.4, 1.6), m: M.ruinDark })
  if (h > 4) spawn({ shape: 'box', pos: v(x, y + h + 0.2, z), scale: v(1.6, 0.4, 1.6), m: M.ruinDark })
}

function arch(x: number, z: number, yaw: number, broken = false) {
  const root = spawn({ pos: v(x, 0, z), euler: [0, yaw, 0] })
  spawn({ shape: 'cyl', parent: root, pos: v(-2.2, 2.6, 0), scale: v(1.1, 5.2, 1.1), m: M.ruin, collider: true })
  spawn({ shape: 'cyl', parent: root, pos: v(2.2, broken ? 1.6 : 2.6, 0), scale: v(1.1, broken ? 3.2 : 5.2, 1.1), m: M.ruin, collider: true })
  if (!broken) {
    spawn({ shape: 'box', parent: root, pos: v(0, 5.5, 0), scale: v(6.2, 0.9, 1.4), m: M.ruinDark, collider: true })
    spawn({ shape: 'box', parent: root, pos: v(0, 6.1, 0), scale: v(2, 0.5, 1.2), m: M.gold })
  } else {
    spawn({ shape: 'box', parent: root, pos: v(-0.8, 5.4, 0), scale: v(3.6, 0.9, 1.4), m: M.ruinDark, euler: [0, 0, -8] })
    spawn({ shape: 'box', parent: root, pos: v(3.2, 0.3, 1.5), scale: v(2.2, 0.6, 1.2), m: M.ruinDark, euler: [0, 30, 0] })
  }
}

function wallSegment(cx: number, cz: number, lenX: number, lenZ: number, h = 3) {
  spawn({ shape: 'box', pos: v(cx, h / 2, cz), scale: v(lenX, h, lenZ), m: M.ruin, collider: true })
  spawn({ shape: 'box', pos: v(cx, h + 0.15, cz), scale: v(lenX + 0.2, 0.3, lenZ + 0.2), m: M.ruinDark })
}

function island(x: number, y: number, z: number, s: number) {
  const root = spawn({ pos: v(x, y, z) })
  spawn({ shape: 'cone', parent: root, pos: v(0, -2 * s, 0), scale: v(6 * s, 4 * s, 6 * s), rBot: 0, rTop: 0.5, m: M.cliffDark })
  spawn({ shape: 'cyl', parent: root, pos: v(0, 0.1, 0), scale: v(6.2 * s, 0.4, 6.2 * s), m: M.cliffTop })
  spawn({ shape: 'cyl', parent: root, pos: v(0.8 * s, 1.4 * s, 0.3 * s), scale: v(0.4 * s, 2.6 * s, 0.4 * s), m: M.trunk })
  spawn({ shape: 'sphere', parent: root, pos: v(0.8 * s, 3 * s, 0.3 * s), scale: v(2.4 * s, 2 * s, 2.4 * s), m: pick([M.leafPink, M.leafTeal]) })
  const c = spawn({ shape: 'box', parent: root, pos: v(-1.2 * s, 1 * s, -0.6 * s), scale: v(0.6 * s, 2 * s, 0.6 * s), euler: [10, 30, 0], m: M.crystalCyan })
  glowCrystals.push(c)
  islands.push({ e: root, y, phase: rand(0, 6) })
}

// ---------------------------------------------------------------- build

export function buildWorld() {
  // Ground
  spawn({ shape: 'box', pos: v(32, -0.5, 32), scale: v(64, 1, 64), m: M.grass, collider: true })
  // Region tints
  spawn({ shape: 'box', pos: v(16.5, 0.005, 44.5), scale: v(23, 0.01, 29), m: M.grove })
  spawn({ shape: 'box', pos: v(48.5, 0.006, 43.5), scale: v(21, 0.01, 31), m: M.ruinGround })
  // Paths and plaza
  spawn({ shape: 'box', pos: v(32, 0.012, 17), scale: v(4, 0.01, 22), m: M.path })
  spawn({ shape: 'cyl', pos: v(32, 0.013, 36), scale: v(17, 0.01, 17), m: M.path })
  spawn({ shape: 'box', pos: v(22, 0.012, 39), scale: v(14, 0.01, 3.5), m: M.path, euler: [0, 18, 0] })
  spawn({ shape: 'box', pos: v(42, 0.012, 38), scale: v(10, 0.01, 3.5), m: M.path, euler: [0, -10, 0] })
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2
    spawn({ shape: 'box', pos: v(32 + Math.cos(a) * 8.6, 0.25, 36 + Math.sin(a) * 8.6), scale: v(1.2, 0.5, 1.2), m: M.ruinDark, euler: [0, rand(0, 90), 0] })
  }

  // Perimeter cliffs (keep every mesh inside the 64 x 64 m scene)
  const cliffs: [number, number][] = []
  for (let x = 2.5; x <= 61.5; x += 4.6) {
    cliffs.push([x, 2.4])
    cliffs.push([x, 61.6])
  }
  for (let z = 7; z <= 57; z += 4.6) {
    if (z > 43 && z < 55) continue // waterfall cliff on the west
    cliffs.push([2.4, z])
  }
  for (let z = 7; z <= 57; z += 4.6) cliffs.push([61.6, z])
  for (const [x, z] of cliffs) {
    const h = rand(5, 9.5)
    spawn({ shape: 'box', pos: v(x, h / 2, z), scale: v(4.8, h, 4.8), euler: [0, rand(-12, 12), 0], m: Math.random() < 0.5 ? M.cliff : M.cliffDark, collider: true })
    spawn({ shape: 'box', pos: v(x, h + 0.1, z), scale: v(4.6, 0.3, 4.6), euler: [0, rand(-12, 12), 0], m: M.cliffTop })
  }
  // Mountains in the corners
  for (const [x, z] of [
    [6, 6],
    [58, 6],
    [6, 58],
    [58, 58]
  ]) {
    spawn({ shape: 'cone', pos: v(x, 13, z), scale: v(11, 26, 11), rBot: 0.5, rTop: 0, m: M.cliffDark })
    spawn({ shape: 'cone', pos: v(x, 23.5, z), scale: v(3.4, 5.2, 3.4), rBot: 0.5, rTop: 0, m: M.ivory })
  }

  // ------------------------------------------------ Crystal Grove (west / north-west)
  // waterfall cliff
  spawn({ shape: 'box', pos: v(2.5, 8, 49), scale: v(5, 16, 11), m: M.cliff, collider: true })
  spawn({ shape: 'box', pos: v(2.5, 16.1, 49), scale: v(5.2, 0.4, 11.2), m: M.cliffTop })
  const sheet = spawn({ shape: 'box', pos: v(5.15, 8, 49), scale: v(0.3, 16, 5), m: M.water })
  const pond = spawn({ shape: 'cyl', pos: v(10, 0.03, 49), scale: v(9, 0.05, 9), m: M.water })
  const foam = spawn({ shape: 'cyl', pos: v(6.6, 0.06, 49), scale: v(4, 0.08, 6), m: M.foam })
  waterParts.push(sheet, pond, foam)
  const mist = spawn({ pos: v(6.3, 0.6, 49) })
  ParticleSystem.create(mist, {
    rate: 18,
    lifetime: 2,
    maxParticles: 60,
    initialSize: { start: 0.6, end: 1.4 },
    sizeOverTime: { start: 1, end: 2 },
    initialVelocitySpeed: { start: 0.6, end: 1.4 },
    gravity: -0.1,
    colorOverTime: { start: Color4.create(1, 1, 1, 0.5), end: Color4.create(0.7, 0.9, 1, 0) },
    shape: ParticleSystem.Shape.Box({ size: v(2, 0.5, 5) })
  })
  crystalFormation(7, 35, 1.2)
  crystalFormation(15, 57, 1.1)
  crystalFormation(25, 55, 0.9)
  crystalFormation(7, 58, 1)
  tree(12, 30.5, 1, M.leafTeal)
  tree(20, 58, 1.1, M.leafPink)
  tree(27, 47, 0.9, M.leafTeal)
  tree(9, 42, 0.8, M.leafPink)
  mushroom(14, 46, 1.2)
  mushroom(16, 47.5, 0.8)
  mushroom(24, 51, 1)
  mushroom(9, 33, 0.9)
  const fireflies = spawn({ pos: v(16, 2, 47) })
  ParticleSystem.create(fireflies, {
    rate: 8,
    lifetime: 4,
    maxParticles: 40,
    initialSize: { start: 0.12, end: 0.22 },
    initialVelocitySpeed: { start: 0.2, end: 0.6 },
    gravity: -0.02,
    initialColor: { start: Color4.create(0.4, 1, 0.9, 1), end: Color4.create(1, 0.6, 1, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    shape: ParticleSystem.Shape.Box({ size: v(18, 3, 22) })
  })

  // ------------------------------------------------ Forgotten Ruins (east / north-east)
  // temple
  heightBlocks.push({ minX: 40, maxX: 54, minZ: 52, maxZ: 59, top: 0.8 })
  spawn({ shape: 'box', pos: v(47, 0.4, 55.5), scale: v(14, 0.8, 7), m: M.ruin, collider: true })
  spawn({ shape: 'box', pos: v(47, 0.2, 51.4), scale: v(10, 0.4, 1.2), m: M.ruinDark, collider: true })
  column(41.5, 57.5, 7.5, 0.8)
  column(44.5, 57.5, 7.5, 0.8)
  column(47.5, 57.5, 4.2, 0.8)
  column(50.5, 57.5, 7.5, 0.8)
  column(53, 57.5, 2.5, 0.8)
  spawn({ shape: 'box', pos: v(43, 9.1, 57.5), scale: v(5, 0.8, 2.2), m: M.ruinDark, euler: [0, 0, -4], collider: true })
  spawn({ shape: 'box', pos: v(47, 2.4, 54.8), scale: v(3, 3.2, 1.8), m: M.ruinDark }) // altar
  const altarGem = spawn({ shape: 'box', pos: v(47, 4.6, 54.8), scale: v(0.9, 1.5, 0.9), euler: [45, 0, 45], m: M.crystalGold })
  glowCrystals.push(altarGem)
  arch(40, 30, 10)
  arch(56.5, 46, 90, true)
  arch(36, 52, -20, true)
  // ruined courtyard (west and south walls have breakable sections — see destructibles.ts)
  wallSegment(50, 44, 10, 1) // north
  wallSegment(55, 39, 1, 10) // east
  wallSegment(45, 35.75, 1, 3.5) // west, south part
  wallSegment(45, 42.25, 1, 3.5) // west, north part
  wallSegment(46.75, 34, 3.5, 1) // south, west part
  wallSegment(53.25, 34, 3.5, 1) // south, east part
  // broken stones scattered
  for (const [x, z] of [
    [58, 34],
    [42, 44],
    [57, 55],
    [38, 46]
  ]) {
    spawn({ shape: 'box', pos: v(x, 0.4, z), scale: v(2, 0.8, 1.2), euler: [0, rand(0, 180), rand(-10, 10)], m: M.ruinDark, collider: true })
  }

  // ------------------------------------------------ Verdant Highlands (south)
  terrace(7, 19, 8, 20, 2)
  ramps.push({ minX: 19, maxX: 25, minZ: 11, maxZ: 17, axis: 'x', from: 2, to: 0 })
  spawn({ shape: 'box', pos: v(22, 0.78, 14), scale: v(6.4, 0.5, 6), euler: [0, 0, -18.43], m: M.grassDark, collider: true })
  terrace(46, 58, 7, 17, 1.5)
  ramps.push({ minX: 49, maxX: 55, minZ: 17, maxZ: 22, axis: 'z', from: 1.5, to: 0 })
  spawn({ shape: 'box', pos: v(52, 0.52, 19.5), scale: v(6, 0.5, 5.3), euler: [16.7, 0, 0], m: M.grassDark, collider: true })
  for (const [x, z, y] of [
    [9, 10, 2],
    [17, 18, 2],
    [10, 18.5, 2],
    [48, 9, 1.5],
    [56, 15, 1.5],
    [57, 8.5, 1.5],
    [26, 8, 0],
    [40, 9, 0],
    [36, 18, 0],
    [27, 20, 0],
    [44, 21, 0],
    [8, 26, 0],
    [58, 26, 0],
    [20, 24, 0]
  ]) {
    giantFlower(x, z, y, rand(0.9, 1.25))
  }
  tree(56, 23, 0.9, M.leafGreen)
  tree(7.5, 23, 1, M.leafPink)
  tree(38, 7.5, 0.8, M.leafTeal)

  // Entrance stones and sign
  for (const x of [28.5, 35.5]) {
    spawn({ shape: 'box', pos: v(x, 2, 9), scale: v(1.2, 4, 1.2), euler: [0, 45, 0], m: M.crystalCyan, collider: true })
  }
  const sign = engine.addEntity()
  Transform.create(sign, { position: v(32, 4.6, 9) })
  Billboard.create(sign, { billboardMode: BillboardMode.BM_Y })
  TextShape.create(sign, {
    text: 'AURALIS',
    fontSize: 4,
    textColor: Color4.fromHexString('#FFE6A8'),
    outlineWidth: 0.2,
    outlineColor: Color3.fromHexString('#3A1E50')
  })

  // Floating islands — the kingdom extends far beyond the battlefield
  island(12, 26, 30, 1)
  island(52, 30, 22, 1.2)
  island(30, 36, 57, 0.9)
  island(56, 24, 52, 0.7)
  island(8, 32, 10, 0.8)
}

// ---------------------------------------------------------------- mood

/** 0 = healthy, 1 = phase 2, 2 = phase 3 (corrupted), 3 = restored after victory */
export function setWorldMood(level: number) {
  for (const w of waterParts) applyMat(w, level === 2 ? M.waterMurky : M.water)
  for (const f of flowers) f.target = level === 3 ? 1.2 : level === 2 ? 0.35 : f.base
  for (const c of glowCrystals) {
    if (level === 3) applyMat(c, M.crystalGold)
  }
}

export function resetWorldMood() {
  let i = 0
  for (const c of glowCrystals) applyMat(c, i++ % 2 === 0 ? M.crystalCyan : M.crystalPink)
  setWorldMood(0)
}

export function worldSystem(dt: number) {
  worldTime += dt
  for (const f of flowers) {
    if (Math.abs(f.open - f.target) > 0.002) {
      f.open += (f.target - f.open) * Math.min(1, dt * 2.5)
      const t = Transform.getMutable(f.petals)
      t.scale = v(f.open, f.open, f.open)
    }
  }
  for (const isl of islands) {
    Transform.getMutable(isl.e).position.y = isl.y + Math.sin(worldTime * 0.5 + isl.phase) * 0.8
  }
}
