// The kingdom of Auralis: one connected 32 x 48 m landscape — crystal grove, a shallow
// river with a bridge and stepping stones, vegetation, winding paths and ancient ruins.
import { engine, Entity, Transform, ParticleSystem, TextShape, Billboard, BillboardMode } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion } from '@dcl/sdk/math'
import { M, MatDef, applyMat, spawn, v, rand, pick, heightBlocks } from './util'
import { model } from './assets'

type Flower = { petals: Entity; open: number; target: number; base: number }
const flowers: Flower[] = []
const waterParts: Entity[] = []
const glowCrystals: { e: Entity; m: MatDef }[] = []
const islands: { e: Entity; y: number; phase: number }[] = []
const ripples: Entity[] = []
let worldTime = 0

/** Centre line of the river (z as a function of x). */
export function riverZ(x: number) {
  return 18 + Math.sin(x / 7) * 2.2
}
export function inRiver(x: number, z: number) {
  return Math.abs(z - riverZ(x)) < 2.6
}

// ---------------------------------------------------------------- pieces

function tree(x: number, z: number, s = 1, leaf: MatDef = M.leafPink) {
  const root = spawn({ pos: v(x, 0, z), euler: [0, rand(0, 360), 0] })
  spawn({ shape: 'cyl', parent: root, pos: v(0, 2 * s, 0), scale: v(0.8 * s, 4 * s, 0.8 * s), m: M.trunk, collider: true })
  if (model('tree', root)) return
  spawn({ shape: 'sphere', parent: root, pos: v(0, 4.7 * s, 0), scale: v(4 * s, 3.2 * s, 4 * s), m: leaf })
  spawn({ shape: 'sphere', parent: root, pos: v(1.2 * s, 4.1 * s, 0.5 * s), scale: v(2.4 * s, 2 * s, 2.4 * s), m: leaf })
  spawn({ shape: 'sphere', parent: root, pos: v(-1 * s, 5.4 * s, -0.6 * s), scale: v(2.2 * s, 2 * s, 2.2 * s), m: leaf })
}

function crystalFormation(x: number, z: number, s = 1) {
  for (let i = 0; i < 4; i++) {
    const h = rand(2.2, 5) * s
    const m = i % 2 === 0 ? M.crystalCyan : M.crystalPink
    const e = spawn({
      shape: 'box',
      pos: v(x + rand(-1, 1) * s, h / 2 - 0.2, z + rand(-1, 1) * s),
      scale: v(0.8 * s, h, 0.8 * s),
      euler: [rand(-18, 18), rand(0, 90), rand(-18, 18)],
      m,
      collider: i === 0
    })
    glowCrystals.push({ e, m })
  }
}

function mushroom(x: number, z: number, s = 1) {
  spawn({ shape: 'cyl', pos: v(x, 0.6 * s, z), scale: v(0.4 * s, 1.2 * s, 0.4 * s), m: M.ivory })
  spawn({ shape: 'sphere', pos: v(x, 1.25 * s, z), scale: v(1.6 * s, 0.7 * s, 1.6 * s), m: pick([M.petalPink, M.petalBlue, M.crystalGold]) })
}

function giantFlower(x: number, z: number, s = 1) {
  const h = rand(2.4, 3.8) * s
  spawn({ shape: 'cyl', pos: v(x, h / 2, z), scale: v(0.25 * s, h, 0.25 * s), m: M.stem })
  spawn({ shape: 'sphere', pos: v(x + 0.5 * s, h * 0.45, z), scale: v(1.2 * s, 0.2 * s, 0.6 * s), m: M.leafGreen, euler: [0, 0, 20] })
  const head = spawn({ pos: v(x, h, z), euler: [rand(-15, 15), rand(0, 360), 0] })
  const pm = pick([M.petalPink, M.petalYellow, M.petalBlue])
  const petals = spawn({ parent: head, scale: 0.8 })
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    spawn({
      shape: 'sphere',
      parent: petals,
      pos: v(Math.cos(a) * s, 0, Math.sin(a) * s),
      scale: v(1.3 * s, 0.25 * s, 0.8 * s),
      rot: Quaternion.fromEulerDegrees(0, (-a * 180) / Math.PI, 0),
      m: pm
    })
  }
  spawn({ shape: 'sphere', parent: head, scale: 0.8 * s, m: M.crystalGold })
  flowers.push({ petals, open: 0.8, target: 0.8, base: 0.8 })
}

function column(x: number, z: number, h: number, y = 0) {
  spawn({ shape: 'cyl', pos: v(x, y + h / 2, z), scale: v(1.1, h, 1.1), m: M.ruin, collider: true })
  spawn({ shape: 'box', pos: v(x, y + 0.2, z), scale: v(1.5, 0.4, 1.5), m: M.ruinDark })
  if (h > 4) spawn({ shape: 'box', pos: v(x, y + h + 0.2, z), scale: v(1.5, 0.4, 1.5), m: M.ruinDark })
}

function arch(x: number, z: number, yaw: number, broken = false) {
  const root = spawn({ pos: v(x, 0, z), euler: [0, yaw, 0] })
  spawn({ shape: 'cyl', parent: root, pos: v(-2, 2.5, 0), scale: v(1, 5, 1), m: M.ruin, collider: true })
  spawn({ shape: 'cyl', parent: root, pos: v(2, broken ? 1.5 : 2.5, 0), scale: v(1, broken ? 3 : 5, 1), m: M.ruin, collider: true })
  if (model('arch', root)) return
  if (!broken) {
    spawn({ shape: 'box', parent: root, pos: v(0, 5.3, 0), scale: v(5.6, 0.8, 1.3), m: M.ruinDark, collider: true })
    spawn({ shape: 'box', parent: root, pos: v(0, 5.9, 0), scale: v(1.8, 0.45, 1.1), m: M.gold })
  } else {
    spawn({ shape: 'box', parent: root, pos: v(-0.8, 5.2, 0), scale: v(3.4, 0.8, 1.3), m: M.ruinDark, euler: [0, 0, -8] })
    spawn({ shape: 'box', parent: root, pos: v(2.8, 0.3, 1.4), scale: v(2, 0.6, 1.1), m: M.ruinDark, euler: [0, 30, 0] })
  }
}

function wallSegment(cx: number, cz: number, lenX: number, lenZ: number, h = 2.8) {
  spawn({ shape: 'box', pos: v(cx, h / 2, cz), scale: v(lenX, h, lenZ), m: M.ruin, collider: true })
  spawn({ shape: 'box', pos: v(cx, h + 0.15, cz), scale: v(lenX + 0.2, 0.3, lenZ + 0.2), m: M.ruinDark })
}

function pathPiece(x1: number, z1: number, x2: number, z2: number, w = 2.6) {
  const len = Math.hypot(x2 - x1, z2 - z1)
  const yaw = (Math.atan2(x2 - x1, z2 - z1) * 180) / Math.PI
  spawn({ shape: 'box', pos: v((x1 + x2) / 2, 0.012, (z1 + z2) / 2), scale: v(w, 0.01, len + w * 0.6), euler: [0, yaw, 0], m: M.path })
}

function island(x: number, y: number, z: number, s: number) {
  const root = spawn({ pos: v(x, y, z) })
  spawn({ shape: 'cone', parent: root, pos: v(0, -2 * s, 0), scale: v(5 * s, 4 * s, 5 * s), rBot: 0, rTop: 0.5, m: M.cliffDark })
  spawn({ shape: 'cyl', parent: root, pos: v(0, 0.1, 0), scale: v(5.2 * s, 0.4, 5.2 * s), m: M.cliffTop })
  spawn({ shape: 'cyl', parent: root, pos: v(0.7 * s, 1.3 * s, 0.3 * s), scale: v(0.35 * s, 2.4 * s, 0.35 * s), m: M.trunk })
  spawn({ shape: 'sphere', parent: root, pos: v(0.7 * s, 2.8 * s, 0.3 * s), scale: v(2.2 * s, 1.8 * s, 2.2 * s), m: pick([M.leafPink, M.leafTeal]) })
  const c = spawn({ shape: 'box', parent: root, pos: v(-1 * s, 0.9 * s, -0.5 * s), scale: v(0.5 * s, 1.8 * s, 0.5 * s), euler: [10, 30, 0], m: M.crystalCyan })
  glowCrystals.push({ e: c, m: M.crystalCyan })
  // a small waterfall pouring off the island
  const fall = spawn({ shape: 'box', parent: root, pos: v(2.4 * s, -1.6 * s, 0), scale: v(0.15, 3.2 * s, 0.9 * s), m: M.water })
  waterParts.push(fall)
  islands.push({ e: root, y, phase: rand(0, 6) })
}

// ---------------------------------------------------------------- build

export function buildWorld() {
  // 64 x 64 m valley: an open battlefield in the middle, scenery pushed to the edges
  spawn({ shape: 'box', pos: v(32, -0.5, 32), scale: v(64, 1, 64), m: M.grass, collider: true })
  spawn({ shape: 'box', pos: v(13, 0.004, 33), scale: v(15, 0.01, 30), m: M.grove, euler: [0, 6, 0] })
  spawn({ shape: 'box', pos: v(32, 0.005, 52), scale: v(48, 0.01, 14), m: M.ruinGround })
  spawn({ shape: 'cyl', pos: v(32, 0.006, 36), scale: v(30, 0.01, 26), m: M.grassDark })

  // ---------------- perimeter cliffs (all meshes stay inside the 64 x 64 m scene)
  const cliffs: [number, number][] = []
  for (let x = 2.4; x <= 61.6; x += 4.6) {
    cliffs.push([x, 2.4])
    cliffs.push([x, 61.6])
  }
  for (let z = 7; z <= 57; z += 4.6) {
    cliffs.push([2.4, z])
    cliffs.push([61.6, z])
  }
  for (const [x, z] of cliffs) {
    const h = rand(6, 11)
    spawn({ shape: 'box', pos: v(x, h / 2, z), scale: v(4.8, h, 4.8), euler: [0, rand(-12, 12), 0], m: Math.random() < 0.5 ? M.cliff : M.cliffDark, collider: true })
    spawn({ shape: 'box', pos: v(x, h + 0.1, z), scale: v(4.6, 0.3, 4.6), euler: [0, rand(-12, 12), 0], m: M.cliffTop })
    if (Math.random() < 0.3) spawn({ shape: 'sphere', pos: v(x, h + 0.7, z), scale: v(3, 1.6, 3), m: M.leafGreen })
  }
  for (const [x, z] of [
    [6, 6],
    [58, 6],
    [6, 58],
    [58, 58]
  ]) {
    spawn({ shape: 'cone', pos: v(x, 14, z), scale: v(11.5, 28, 11.5), rBot: 0.5, rTop: 0, m: M.cliffDark })
    spawn({ shape: 'cone', pos: v(x, 25.2, z), scale: v(3.6, 5.6, 3.6), rBot: 0.5, rTop: 0, m: M.ivory })
  }

  // ---------------- the shallow river across the south (walkable everywhere)
  for (let x = 5; x < 59; x += 3) {
    const z = riverZ(x + 1.5)
    const slope = (Math.atan2(riverZ(x + 3) - riverZ(x), 3) * 180) / Math.PI
    spawn({ shape: 'box', pos: v(x + 1.5, 0.008, z), scale: v(3.3, 0.01, 6.2), euler: [0, -slope, 0], m: M.path })
    const w = spawn({ shape: 'box', pos: v(x + 1.5, 0.03, z), scale: v(3.3, 0.02, 4.8), euler: [0, -slope, 0], m: M.water })
    waterParts.push(w)
  }
  for (let i = 0; i < 7; i++) {
    const x = 8 + i * 8
    ripples.push(spawn({ shape: 'cyl', pos: v(x, 0.05, riverZ(x)), scale: v(1.2, 0.02, 1.2), m: M.foam }))
  }
  // low stone bridge on the main path
  heightBlocks.push({ minX: 30.4, maxX: 33.6, minZ: riverZ(32) - 4, maxZ: riverZ(32) + 4, top: 0.25 })
  const bridge = spawn({ pos: v(32, 0, riverZ(32)) })
  if (!model('bridge', bridge)) {
    spawn({ shape: 'box', parent: bridge, pos: v(0, 0.12, 0), scale: v(3.2, 0.25, 8), m: M.ruin, collider: true })
    for (const dx of [-1.65, 1.65]) {
      spawn({ shape: 'box', parent: bridge, pos: v(dx, 0.55, 0), scale: v(0.25, 0.6, 8), m: M.ruinDark, collider: true })
      for (const dz of [-3.8, 0, 3.8]) spawn({ shape: 'box', parent: bridge, pos: v(dx, 0.95, dz), scale: v(0.45, 0.4, 0.45), m: M.gold })
    }
  }

  // ---------------- paths
  pathPiece(32, 5, 32, riverZ(32) - 4, 3)
  pathPiece(32, riverZ(32) + 4, 33, 34, 3)
  pathPiece(33, 34, 32, 54, 3)

  // ---------------- edge scenery only — the middle stays open for the fight
  crystalFormation(9, 28, 1.3)
  crystalFormation(55.5, 27, 1.2)
  crystalFormation(55, 54, 1.1)
  crystalFormation(9, 9, 1)
  tree(54, 10, 1.2, M.leafPink)
  tree(10, 23, 1.1, M.leafTeal)
  tree(56, 36, 1.1, M.leafTeal)
  tree(12, 56, 1.2, M.leafPink)
  mushroom(50, 9, 1.3)
  mushroom(15, 11, 1)
  for (const [x, z] of [
    [18, 9],
    [46, 8],
    [8, 36],
    [57, 44],
    [21, 56],
    [43, 57]
  ])
    giantFlower(x, z, rand(1.1, 1.4))
  const fireflies = spawn({ pos: v(32, 2.5, 34) })
  ParticleSystem.create(fireflies, {
    rate: 10,
    lifetime: 4,
    maxParticles: 50,
    initialSize: { start: 0.15, end: 0.25 },
    initialVelocitySpeed: { start: 0.2, end: 0.6 },
    gravity: -0.02,
    initialColor: { start: Color4.create(0.4, 1, 0.9, 1), end: Color4.create(1, 0.6, 1, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    shape: ParticleSystem.Shape.Box({ size: v(46, 4, 40) })
  })

  // ---------------- north: the Genesis temple and ruins
  heightBlocks.push({ minX: 22, maxX: 42, minZ: 56, maxZ: 60, top: 0.8 })
  const temple = spawn({ pos: v(32, 0, 58) })
  spawn({ shape: 'box', parent: temple, pos: v(0, 0.4, 0), scale: v(20, 0.8, 4), m: M.ruin, collider: true })
  spawn({ shape: 'box', parent: temple, pos: v(0, 0.2, -2.6), scale: v(12, 0.4, 1.2), m: M.ruinDark, collider: true })
  if (!model('temple', temple)) {
    for (const [dx, h] of [
      [-8.5, 9],
      [-4.5, 9],
      [4.5, 5],
      [8.5, 9]
    ])
      column(32 + dx, 59.2, h, 0.8)
    spawn({ shape: 'box', pos: v(26, 10.5, 59.2), scale: v(5.6, 0.9, 2), m: M.ruinDark, euler: [0, 0, -4], collider: true })
    spawn({ shape: 'box', pos: v(32, 2.6, 58.4), scale: v(3, 3.6, 1.6), m: M.ruinDark })
    const gem = spawn({ shape: 'box', pos: v(32, 5.2, 58.4), scale: v(1.1, 1.8, 1.1), euler: [45, 0, 45], m: M.crystalGold })
    glowCrystals.push({ e: gem, m: M.crystalGold })
  }
  arch(16, 50, 20, true)
  arch(48, 50, -20)
  // ruin walls at the edges, each with a breakable shortcut (see destructibles.ts)
  wallSegment(8, 46, 4, 1) // west ruin: [6..10] gap [10..14] [14..18]
  wallSegment(16, 46, 4, 1)
  wallSegment(52, 40.5, 1, 5) // east ruin along x=52: [38..43] gap [43..47] [47..52]
  wallSegment(52, 49.5, 1, 5)

  // entrance stones and sign
  for (const x of [28.5, 35.5]) spawn({ shape: 'box', pos: v(x, 2, 10), scale: v(1.1, 4, 1.1), euler: [0, 45, 0], m: M.crystalCyan, collider: true })
  const sign = engine.addEntity()
  Transform.create(sign, { position: v(32, 4.8, 10) })
  Billboard.create(sign, { billboardMode: BillboardMode.BM_Y })
  TextShape.create(sign, { text: 'AURALIS', fontSize: 4, textColor: Color4.fromHexString('#FFE6A8'), outlineWidth: 0.2, outlineColor: Color3.fromHexString('#3A1E50') })

  // floating islands: the kingdom continues beyond the valley
  island(12, 26, 14, 1.1)
  island(52, 30, 26, 1.3)
  island(18, 34, 52, 1)
  island(48, 24, 54, 0.8)
  island(30, 40, 28, 0.7)
}

// ---------------------------------------------------------------- mood

/** 0 = healthy, 1 = phase II (corrupted), 2 = restored after victory */
export function setWorldMood(level: number) {
  for (const w of waterParts) applyMat(w, level === 1 ? M.waterMurky : M.water)
  for (const f of flowers) f.target = level === 2 ? 1.3 : level === 1 ? 0.35 : f.base
  for (const c of glowCrystals) applyMat(c.e, level === 1 ? M.vHorn : level === 2 ? M.crystalGold : c.m)
}

export function resetWorldMood() {
  setWorldMood(0)
}

/** Every crystal in the world flares (Extinction Pulse). */
export function flareCrystals(on: boolean) {
  for (const c of glowCrystals) applyMat(c.e, on ? M.vHornHot : M.vHorn)
}

export function worldSystem(dt: number) {
  worldTime += dt
  for (const f of flowers) {
    if (Math.abs(f.open - f.target) > 0.002) {
      f.open += (f.target - f.open) * Math.min(1, dt * 2.5)
      Transform.getMutable(f.petals).scale = v(f.open, f.open, f.open)
    }
  }
  for (const isl of islands) Transform.getMutable(isl.e).position.y = isl.y + Math.sin(worldTime * 0.5 + isl.phase) * 0.8
  for (let i = 0; i < ripples.length; i++) {
    const k = ((worldTime * 0.6 + i * 0.37) % 1)
    const s = 0.6 + k * 2.2
    Transform.getMutable(ripples[i]).scale = v(s, 0.02, s * 0.7)
  }
}
