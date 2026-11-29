// The kingdom of Auralis: one connected 32 x 48 m landscape — crystal grove, a shallow
// river with a bridge and stepping stones, vegetation, winding paths and ancient ruins.
import { engine, Entity, Transform, ParticleSystem, TextShape, Billboard, BillboardMode } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion } from '@dcl/sdk/math'
import { M, MatDef, applyMat, spawn, v, rand, pick, heightBlocks, WORLD, K, P } from './util'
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
  return 18 * K + Math.sin(x / (7 * K)) * 2.2 * K
}
/** The river is currently removed (blank floor for the redesign). Set to true to bring it back. */
export const RIVER = false
export function inRiver(x: number, z: number) {
  return RIVER && Math.abs(z - riverZ(x)) < 3.2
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
  // An open valley: wide battlefield in the middle, scenery pushed to the edges.
  // Positions use the 64 m design space through P()/K, so changing WORLD rescales the layout.
  const W = WORLD
  const c = W / 2
  spawn({ shape: 'box', pos: v(c, -0.5, c), scale: v(W, 1, W), m: M.grass, collider: true })
  spawn({ shape: 'cyl', pos: P(32, 36, 0.006), scale: v(30 * K, 0.01, 26 * K), m: M.grassDark })

  // ---------------- perimeter cliffs (all meshes stay inside the scene)
  const cliffs: [number, number][] = []
  for (let x = 2.4; x <= W - 2.4; x += 4.6) {
    cliffs.push([x, 2.4])
    cliffs.push([x, W - 2.4])
  }
  for (let z = 7; z <= W - 7; z += 4.6) {
    cliffs.push([2.4, z])
    cliffs.push([W - 2.4, z])
  }
  for (const [x, z] of cliffs) {
    const h = rand(7, 13)
    spawn({ shape: 'box', pos: v(x, h / 2, z), scale: v(4.8, h, 4.8), euler: [0, rand(-12, 12), 0], m: Math.random() < 0.5 ? M.cliff : M.cliffDark, collider: true })
    spawn({ shape: 'box', pos: v(x, h + 0.1, z), scale: v(4.6, 0.3, 4.6), euler: [0, rand(-12, 12), 0], m: M.cliffTop })
    if (Math.random() < 0.25) spawn({ shape: 'sphere', pos: v(x, h + 0.7, z), scale: v(3, 1.6, 3), m: M.leafGreen })
  }
  const mr = 5.8 * K
  for (const [x, z] of [
    [mr, mr],
    [W - mr, mr],
    [mr, W - mr],
    [W - mr, W - mr]
  ]) {
    spawn({ shape: 'cone', pos: v(x, 14 * K, z), scale: v(mr * 2, 28 * K, mr * 2), rBot: 0.5, rTop: 0, m: M.cliffDark })
    spawn({ shape: 'cone', pos: v(x, 25.2 * K, z), scale: v(3.6 * K, 5.6 * K, 3.6 * K), rBot: 0.5, rTop: 0, m: M.ivory })
  }
  // a few mid-edge peaks so the horizon isn't flat
  for (const [x, z] of [
    [c, 4.5],
    [4.5, c],
    [W - 4.5, c * 1.1],
    [c * 0.8, W - 4.5]
  ]) {
    spawn({ shape: 'cone', pos: v(x, 9 * K, z), scale: v(8, 18 * K, 8), rBot: 0.5, rTop: 0, m: M.cliff })
  }

  // The battlefield floor is intentionally empty: trees, crystals, flowers, ruins,
  // temple, river and bridge were removed for the redesign. The builders above
  // (tree, crystalFormation, giantFlower, column, arch, wallSegment, island…) are kept
  // so new set dressing can be placed quickly — keep it at the edges of the arena.

  // floating islands: the kingdom continues beyond the valley
  island(12 * K, 28 * K, 14 * K, 1.4)
  island(52 * K, 32 * K, 26 * K, 1.6)
  island(18 * K, 36 * K, 52 * K, 1.3)
  island(48 * K, 26 * K, 54 * K, 1.1)
  island(30 * K, 42 * K, 28 * K, 0.9)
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
