// VORAX, THE WORLD DEVOURER — rig, animation, five attacks, armour, two phases, Extinction Pulse.
import { engine, Entity, Transform, Animator, MeshCollider, MeshRenderer, GltfContainer, ColliderLayer, Material, MaterialTransparencyMode, ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { M, MatDef, applyMat, spawn, setVisible, v, rand, pick, hdist, smooth, angleDiff, yawTo, forwardFromYaw, clamp, groundHeight, P, K, ARENA, SPARK_TEX } from './util'
import { G, CFG, banner, pip, isAirborne, guide } from './state'
import { fireRing, burst, flash, flyInto, popup, shockRing, crater, disc, impactBurst } from './effects'
import { moltenWallLine, crystalEruption, clearHazards } from './hazards'
import { sfx, music } from './audio'
import { fireBossProjectile, spawnFragment, setUltimateMissHandler, clearBossProjectiles, hasLiveUltimate } from './combat'
import { hurtPlayer, markFormUsed } from './player'
import { crushAround } from './destructibles'
import { corruptArea, corruptCone, absorbAll, setCorruptionRate } from './corruption'
import { flareCrystals } from './world'
import { model, playClip, hasModel, VORAX_MODEL_SCALE } from './assets'
import { setCoreLight, lightFlash, setMood } from './atmosphere'
import { finaleSideShot, finaleAerial } from './finale'
import { mat } from './util'
const CORE_GOLD = mat('#4A0804', { glow: '#FF2A08', ei: 3 }) // the heart: deep red, not a bulb
const CORE_HOT = mat('#7A1006', { glow: '#FF3A10', ei: 5 })
const PLATE_M = mat('#1C1414', { r: 0.9 }) // obsidian slabs over his chest

export type HitKind = 'fragment' | 'reflect' | 'bolt' | 'smash' | 'ultimate'
export type TargetId = 'plateL' | 'plateR' | 'core' | 'body'
export type BossTarget = { id: TargetId; pos: Vector3; r: number; priority: number }
export type Hit = { kind: HitKind; dmg: number; armour: number; target: TargetId; pos: Vector3; enhanced: boolean }

/** The four regular attacks. The fifth, Extinction Pulse, is the phase II finale. */
type Attack = 'slam' | 'charge' | 'cannon' | 'breath'
type State = 'hidden' | 'intro' | 'idle' | 'move' | 'attack' | 'transition' | 'pulse' | 'exhausted' | 'dying' | 'gone'

const TIMING: Record<Attack, { warn: number; act: number; rec: number }> = {
  slam: { warn: 1.6, act: 0.5, rec: 2.5 }, // Earthshatter
  charge: { warn: 1.8, act: 2.0, rec: 3 }, // Rampage
  cannon: { warn: 2, act: 0.4, rec: 2.6 }, // Devourer's Cannon
  breath: { warn: 2, act: 1.1, rec: 2.4 } // Corruption Breath
}
export const ATTACK_NAMES: Record<Attack, string> = {
  slam: 'EARTHSHATTER',
  charge: 'RAMPAGE',
  cannon: "DEVOURER'S CANNON",
  breath: 'CORRUPTION BREATH'
}

const WAYPOINTS = [P(32, 42), P(22, 36), P(42, 36), P(32, 31), P(23, 27), P(41, 27)]
const INTRO_POS = P(32, 47)
const PILLAR_POS = P(37, 51.5)
/** Vorax's size. Phase II grows him further. Gameplay radii below all scale with it. */
const BASE_SCALE = 1.95 // ~8.5 m tall with the supplied model
const PHASE2_SCALE = 2.25 // ~10 m
/** True when the supplied Vorax GLB is used; the weak points are then fitted to that model. */
const MODEL = hasModel('vorax')
/**
 * Rig geometry, in rig units (multiplied by Vorax's size). For the GLB these come from measuring
 * the model: hips (pivot), chest core, armour plates over the chest, head and jaw.
 */
const GEO = MODEL
  ? {
      pivot: v(0, 1.93, -0.82),
      core: v(0, -0.07, 2.67),
      coreSize: 1.1,
      coreR: 1.15,
      plateL: v(-0.5, 0.02, 2.95),
      plateR: v(0.5, 0.02, 2.95),
      plateSize: v(0.8, 1.25, 0.35),
      plateR2: 0.85,
      head: v(0, 1.1, 3.3),
      mouth: v(0, 0.68, 3.85),
      body: v(0, 0.41, 1.23),
      bodyR: 2.5,
      feetL: v(-1.4, -1.93, 3.3),
      feetR: v(1.4, -1.93, 3.3),
      reach: 0.55, // front distances shrink to the model's body length
      orbit: { r: 2.6, y: 1.6, z: 1.2 },
      starY: 0.9
    }
  : {
      pivot: v(0, 4.2, -2.2),
      core: v(0, 0.6, 6.7),
      coreSize: 2.2,
      coreR: 1.5,
      plateL: v(-0.75, 0.6, 7.3),
      plateR: v(0.75, 0.6, 7.3),
      plateSize: v(1.55, 2.7, 0.6),
      plateR2: 1.5,
      head: v(0, 2.4, 8.2),
      mouth: v(0, 0, 0),
      body: v(0, 1, 2.8),
      bodyR: 4,
      feetL: v(-2.6, -4.2, 6.3),
      feetR: v(2.6, -4.2, 6.3),
      reach: 1,
      orbit: { r: 4.2, y: 3.2, z: 3 },
      starY: 2.4
    }
const PIVOT = GEO.pivot
const LANE = { minX: ARENA.minX + 7, maxX: ARENA.maxX - 7, minZ: ARENA.minZ + 7, maxZ: ARENA.maxZ - 7 }

// ---------------------------------------------------------------- rig

type Rig = {
  root: Entity
  pivot: Entity
  head: Entity
  jaw: Entity
  mouthGlow: Entity
  core: Entity
  plates: Entity[]
  plateTrim: Entity[]
  horns: Entity[]
  hornParts: Entity[]
  eyes: Entity[]
  frontLegs: Entity[]
  backLegs: Entity[]
  tail: Entity[]
  orbit: Entity[]
  cracks: Entity[]
  spikes: Entity[]
  stars: Entity[]
  bodyParts: Entity[]
  visuals: Entity[] // every primitive that a GLB model replaces
  model1: Entity | null
  model2: Entity | null
}
let R: Rig
let visuals: Entity[] = []

function part(parent: Entity, shape: 'box' | 'sphere' | 'cyl' | 'cone', pos: Vector3, scale: Vector3 | number, m: MatDef, euler?: [number, number, number], replaceable = true) {
  const e = spawn({ shape, parent, pos, scale, m, euler, rBot: shape === 'cone' ? 0.5 : undefined, rTop: shape === 'cone' ? 0 : undefined })
  if (replaceable) visuals.push(e)
  return e
}

function leg(parent: Entity, at: Vector3, len: number, body: Entity[]): Entity {
  const joint = spawn({ parent, pos: at })
  body.push(part(joint, 'sphere', v(0, 0, 0), v(1.8, 1.8, 1.8), M.vBodyDark))
  body.push(part(joint, 'cyl', v(0, -len * 0.3, 0.2), v(1.4, len * 0.6, 1.4), M.vBody, [8, 0, 0]))
  body.push(part(joint, 'cyl', v(0, -len * 0.78, 0.45), v(1.05, len * 0.45, 1.05), M.vBodyDark, [-6, 0, 0]))
  body.push(part(joint, 'box', v(0, -len + 0.25, 0.7), v(1.7, 0.5, 2.1), M.vBody))
  for (const dx of [-0.55, 0, 0.55]) part(joint, 'cone', v(dx, -len + 0.2, 1.9), v(0.35, 0.9, 0.35), M.vClaw, [90, 0, 0])
  return joint
}

function buildRig(): Rig {
  visuals = []
  const body: Entity[] = []
  const root = spawn({ pos: v(INTRO_POS.x, -14, INTRO_POS.z) })
  const backLegs = [leg(root, v(-2.4, 4.2, -2.2), 4.2, body), leg(root, v(2.4, 4.2, -2.2), 4.2, body)]
  const pivot = spawn({ parent: root, pos: PIVOT })
  body.push(part(pivot, 'box', v(0, 1.0, 2.8), v(5, 4, 7.5), M.vBody))
  body.push(part(pivot, 'box', v(0, -0.8, 2.8), v(4.2, 1.2, 6.6), M.vBodyDark))
  for (let i = 0; i < 4; i++) body.push(part(pivot, 'box', v(0, 3.1, 0.6 + i * 1.6), v(1.2, 1.2, 1.2), M.vBodyDark, [45, 0, 45]))
  body.push(part(pivot, 'box', v(-2.7, 2.0, 5.0), v(1.6, 2.6, 3), M.vArmour, [0, 0, 10]))
  body.push(part(pivot, 'box', v(2.7, 2.0, 5.0), v(1.6, 2.6, 3), M.vArmour, [0, 0, -10]))
  part(pivot, 'box', v(-2.75, 3.35, 5.0), v(1.7, 0.25, 3.1), M.vArmourTrim, [0, 0, 10])
  part(pivot, 'box', v(2.75, 3.35, 5.0), v(1.7, 0.25, 3.1), M.vArmourTrim, [0, 0, -10])
  const frontLegs = [leg(pivot, v(-2.6, 0.2, 5.6), 4.4, body), leg(pivot, v(2.6, 0.2, 5.6), 4.4, body)]
  // gameplay parts: always primitive so they stay readable on top of any model
  const core = part(pivot, 'sphere', GEO.core, GEO.coreSize, MODEL ? CORE_GOLD : M.vCore, undefined, false)
  const plates = [part(pivot, 'box', GEO.plateL, GEO.plateSize, MODEL ? PLATE_M : M.vArmour, [0, -14, 0], false), part(pivot, 'box', GEO.plateR, GEO.plateSize, MODEL ? PLATE_M : M.vArmour, [0, 14, 0], false)]
  if (MODEL && hasModel('rockChunk')) {
    // armour plates become basalt slabs (the molten wall model) bolted over his chest
    for (const pl of plates) {
      MeshRenderer.deleteFrom(pl)
      model('rockChunk', pl)
    }
  }
  const plateTrim = [part(plates[0], 'box', v(0, 0, 0.55), v(0.8, 0.85, 0.2), M.vArmourTrim, undefined, false), part(plates[1], 'box', v(0, 0, 0.55), v(0.8, 0.85, 0.2), M.vArmourTrim, undefined, false)]
  body.push(part(pivot, 'box', v(0, 1.8, 7.2), v(2.8, 2.6, 2.6), M.vBody))
  const head = spawn({ parent: pivot, pos: GEO.head })
  body.push(part(head, 'box', v(0, 0.2, 1.0), v(3.0, 2.2, 2.8), M.vBody))
  body.push(part(head, 'box', v(0, 1.15, 1.5), v(3.3, 0.55, 1.2), M.vBodyDark, [-10, 0, 0]))
  const eyes = [part(head, 'box', v(-0.8, 0.55, 2.42), v(0.65, 0.42, 0.2), M.vEye, [0, 0, 12]), part(head, 'box', v(0.8, 0.55, 2.42), v(0.65, 0.42, 0.2), M.vEye, [0, 0, -12])]
  const jaw = spawn({ parent: head, pos: v(0, -0.8, 0.2) })
  body.push(part(jaw, 'box', v(0, -0.2, 1.1), v(2.6, 0.7, 2.6), M.vBodyDark))
  for (const dx of [-0.9, -0.3, 0.3, 0.9]) part(jaw, 'cone', v(dx, 0.35, 2.15), v(0.28, 0.5, 0.28), M.vClaw)
  for (const dx of [-0.8, 0.8]) part(head, 'cone', v(dx, -0.95, 2.25), v(0.3, 0.6, 0.3), M.vClaw, [180, 0, 0])
  const mouthGlow = part(head, 'sphere', v(0, -0.7, 2.6), 0.01, M.vMouth, undefined, false)
  const horns: Entity[] = []
  const hornParts: Entity[] = []
  for (const s of [-1, 1]) {
    const h = spawn({ parent: head, pos: v(s * 1.25, 1.2, 0.5), euler: [-35, 0, -s * 40] })
    hornParts.push(part(h, 'box', v(0, 1.0, 0), v(0.65, 2.1, 0.65), M.vHorn))
    const h2 = spawn({ parent: h, pos: v(0, 2.0, 0), euler: [40, 0, s * 15] })
    hornParts.push(part(h2, 'box', v(0, 0.8, 0), v(0.48, 1.7, 0.48), M.vHorn))
    hornParts.push(part(h2, 'cone', v(0, 2.0, 0), v(0.48, 0.9, 0.48), M.vHornHot))
    horns.push(h)
  }
  const tail: Entity[] = []
  let prev = spawn({ parent: pivot, pos: v(0, 0.9, -0.8) })
  tail.push(prev)
  for (let i = 0; i < 6; i++) {
    const s = 1.5 - i * 0.18
    body.push(part(prev, 'box', v(0, 0, -0.8), v(s, s * 0.9, 1.7), i % 2 === 0 ? M.vBody : M.vBodyDark))
    part(prev, 'cone', v(0, s * 0.55, -0.8), v(0.35, 0.8, 0.35), M.vHorn)
    const next = spawn({ parent: prev, pos: v(0, 0, -1.55) })
    tail.push(next)
    prev = next
  }
  part(prev, 'cone', v(0, 0, -0.6), v(0.9, 1.6, 0.9), M.vHornHot, [-90, 0, 0])
  const orbit: Entity[] = []
  for (let i = 0; i < 6; i++) {
    const o = part(pivot, 'box', v(0, 3, 3), MODEL ? 0.45 : 0.6, i % 2 ? M.vArmour : M.vHorn, [rand(0, 90), rand(0, 90), 0], false)
    if (MODEL && hasModel('stoneBlock')) {
      MeshRenderer.deleteFrom(o)
      Transform.getMutable(o).scale = v(0.55, 0.55, 0.55)
      burningRock(o, false) // just the flames (no stone)
    }
    orbit.push(o)
  }
  const cracks: Entity[] = []
  for (const [x, y, z, rz] of [
    [-2.52, 1.2, 2.0, 30],
    [2.52, 0.6, 3.5, -40],
    [-2.52, -0.2, 4.5, -20],
    [2.52, 1.8, 1.0, 50],
    [0, 3.02, 3.8, 0]
  ]) {
    const c = part(pivot, 'box', v(x, y, z), v(x === 0 ? 3 : 0.08, x === 0 ? 0.06 : 0.25, x === 0 ? 0.25 : 3), M.vCrack, [0, 0, rz])
    setVisible(c, false)
    cracks.push(c)
  }
  const spikes: Entity[] = []
  for (let i = 0; i < 5; i++) {
    const sp = part(pivot, 'cone', v(0, 3.9, -0.2 + i * 1.5), v(0.8, 2.2, 0.8), M.vHornHot, [-15, 0, 0])
    setVisible(sp, false)
    spikes.push(sp)
  }
  const stars: Entity[] = []
  for (let i = 0; i < 3; i++) {
    const st = part(head, 'sphere', v(0, 2.2, 1), 0.35, M.dizzy, undefined, false)
    setVisible(st, false)
    stars.push(st)
  }
  // Optional GLB models (see assets.ts). Gameplay points are unaffected.
  // one skinned mesh with a skeleton (tools/rig_vorax.py): it bends at the joints, no gaps
  const model1 = MODEL ? model('vorax', pivot) : null
  const model2 = MODEL && hasModel('voraxPhase2') ? model('voraxPhase2', pivot) : null
  for (const m of [model1, model2]) if (m) Animator.createOrReplace(m, { states: RIG_CLIPS.map((clip) => ({ clip, playing: true, loop: true, weight: clip === 'idle' ? 1 : 0, speed: 1, shouldReset: false })) })
  rigModels = [model1, model2].filter((m): m is Entity => !!m)
  if (model1) addChestFurnace(pivot)
  // the old placeholder heart sphere stays hidden on the model (it read as a ball of light)
  if (model1) setVisible(core, false)
  if (model1) setVisible(mouthGlow, false)
  if (model1) for (let i = 0; i < 2; i++) {
    setVisible(plates[i], false)
    setVisible(plateTrim[i], false)
  }
  if (model2) setVisible(model2, false)
  if (model1) for (const e of visuals) setVisible(e, false)
  buildPresence(root)
  return { root, pivot, head, jaw, mouthGlow, core, plates, plateTrim, horns, hornParts, eyes, frontLegs, backLegs, tail, orbit, cracks, spikes, stars, bodyParts: body, visuals, model1, model2 }
}

// ---------------------------------------------------------------- presence (collision, heat, smoke)

/** Children of the root that must not inherit Vorax's scale (particles, ground glow). */
let unscaled: { e: Entity; size: number }[] = []

function buildPresence(root: Entity) {
  // Solid body: the player can no longer walk (or put the camera) inside him
  const body = engine.addEntity()
  Transform.create(body, { parent: root, position: v(0, 2.3, 0.3), scale: v(4.4, 4.6, 4.4) })
  MeshCollider.setCylinder(body)
  // Embers pouring off his back, and a column of dark smoke
  const embers = engine.addEntity()
  Transform.create(embers, { parent: root, position: v(0, 3.2, 0) })
  ParticleSystem.create(embers, {
    texture: SPARK_TEX,
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    rate: 45,
    lifetime: 2.2,
    maxParticles: 120,
    initialSize: { start: 0.15, end: 0.35 },
    sizeOverTime: { start: 1, end: 0.1 },
    initialVelocitySpeed: { start: 1, end: 2.6 },
    gravity: -0.5,
    initialColor: { start: Color4.create(1, 0.7, 0.2, 1), end: Color4.create(1, 0.3, 0.05, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 0.2, 0.05, 0) },
    shape: ParticleSystem.Shape.Box({ size: v(6, 2.5, 7) })
  })
  unscaled.push({ e: embers, size: 1 })
  const smoke = engine.addEntity()
  Transform.create(smoke, { parent: root, position: v(0, 4.2, -0.5) })
  ParticleSystem.create(smoke, {
    texture: SPARK_TEX,
    rate: 9,
    lifetime: 4,
    maxParticles: 40,
    initialSize: { start: 1.6, end: 2.6 },
    sizeOverTime: { start: 0.6, end: 2.2 },
    initialVelocitySpeed: { start: 0.8, end: 1.6 },
    gravity: -0.15,
    initialColor: { start: Color4.create(0.12, 0.09, 0.08, 0.55), end: Color4.create(0.2, 0.12, 0.1, 0.45) },
    colorOverTime: { start: Color4.create(1, 1, 1, 0.6), end: Color4.create(1, 1, 1, 0) },
    shape: ParticleSystem.Shape.Box({ size: v(4, 1, 5) })
  })
  unscaled.push({ e: smoke, size: 1 })
}

// ---------------------------------------------------------------- jointed model
// Vorax's model is cut into body + head + four lower legs + tail, each with its origin at its
// joint (glTF coords below; the loader mirrors X, so joints sit at -x in Decentraland).
type Joints = { head: Entity; legs: Entity[]; tail: Entity; all: Entity[]; home: Vector3[] }
const JOINTS: Record<'head' | 'legFL' | 'legFR' | 'legBL' | 'legBR' | 'tail', [number, number, number]> = {
  head: [-0.45, 0.3, 1.05], // head, horns and the front of the shoulders
  legFL: [-1.6, 0.0, 1.6], // whole arms from the shoulder
  legFR: [0.78, 0.0, 1.6],
  legBL: [-1.79, -0.15, -0.73], // whole hind legs from the hip
  legBR: [1.15, -0.15, -0.74],
  tail: [1.05, -0.1, -1.5]
}
const jointSets: Joints[] = []
function gltfPart(parent: Entity, src: string, pos: Vector3): Entity {
  const e = spawn({ parent, pos })
  GltfContainer.create(e, { src, visibleMeshesCollisionMask: ColliderLayer.CL_NONE, invisibleMeshesCollisionMask: ColliderLayer.CL_NONE })
  return e
}
function buildJointed(prefix: 'vorax' | 'vorax2', pivot: Entity): Entity {
  // same placement as the single model had: re-centred on the face, x1.37
  const holder = spawn({ parent: pivot, pos: v(-0.58, 0.27, 0.82), scale: VORAX_MODEL_SCALE })
  const body = gltfPart(holder, `assets/models/${prefix}_body.glb`, v(0, 0, 0))
  const at = (k: keyof typeof JOINTS) => v(-JOINTS[k][0], JOINTS[k][1], JOINTS[k][2])
  const j = (k: keyof typeof JOINTS) => gltfPart(holder, `assets/models/${prefix}_${k}.glb`, at(k))
  const head = j('head')
  const legs = [j('legFL'), j('legFR'), j('legBL'), j('legBR')]
  const tail = j('tail')
  const all = [body, head, ...legs, tail]
  jointSets.push({ head, legs, tail, all, home: all.map((e) => Vector3.clone(Transform.get(e).position)) })
  // eyes ride on the head
  for (const p of EYE_SPOTS) addEye(head, Vector3.subtract(p, at('head')))
  return holder
}

// ---------------------------------------------------------------- burning rock (debris, orbit)
const FLAME_TEX = { src: 'assets/textures/flame.png' }
/** Turns an (empty) entity into a chunk of the stone block wreathed in flame, trailing embers. */
function burningRock(e: Entity, withRock = true) {
  if (withRock) model('stoneBlock', e)
  const fire = spawn({ parent: e })
  ParticleSystem.create(fire, {
    texture: FLAME_TEX,
    blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    rate: 26,
    lifetime: 0.5,
    maxParticles: 20,
    initialSize: { start: 0.5, end: 0.8 },
    sizeOverTime: { start: 1, end: 0.2 },
    initialVelocitySpeed: { start: 0.5, end: 1.5 },
    gravity: -3,
    initialColor: { start: Color4.create(1, 0.85, 0.7, 1), end: Color4.create(1, 0.55, 0.4, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(0.8, 0.2, 0.05, 0) },
    shape: ParticleSystem.Shape.Sphere({ radius: 0.4 })
  })
}

/** A column of embers and smoke boiling up from the ground for a few seconds. */
function emberPillar(at: Vector3, dur: number) {
  const e = engine.addEntity()
  Transform.create(e, { position: v(at.x, 0.5, at.z) })
  ParticleSystem.create(e, {
    texture: SPARK_TEX,
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    rate: 220,
    lifetime: 2.2,
    maxParticles: 400,
    initialSize: { start: 0.2, end: 0.45 },
    sizeOverTime: { start: 1, end: 0 },
    initialVelocitySpeed: { start: 4, end: 11 },
    gravity: -2,
    initialColor: { start: Color4.create(1, 0.6, 0.2, 1), end: Color4.create(1, 0.2, 0.05, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(0.6, 0.05, 0, 0) },
    shape: ParticleSystem.Shape.Cone({ angle: 25, radius: 3 })
  })
  delayed.push({ t: dur, fn: () => (ParticleSystem.getMutable(e).rate = 0) })
  delayed.push({ t: dur + 2.5, fn: () => engine.removeEntity(e) })
}

// ---------------------------------------------------------------- death: shatter into pieces, then dust
type Shard = { e: Entity; vel: Vector3; spin: Vector3; rot: Vector3 }
let shards: Shard[] = []
let dust: Entity | null = null
let shatterT = -1

function activeSet(): Joints | null {
  return jointSets[G.phase === 2 && jointSets.length > 1 ? 1 : 0] ?? null
}

function startShatter() {
  const js = activeSet()
  if (!js) return
  shatterT = 0
  shards = js.all.map((e, i) => {
    const p = Transform.get(e).position
    const out = i === 0 ? v(0, 0, 0) : Vector3.normalize(v(p.x || rand(-1, 1), 0.2, p.z || rand(-1, 1)))
    return {
      e,
      vel: v(out.x * rand(1.2, 2) + rand(-0.3, 0.3), i === 0 ? 0.6 : rand(1.4, 2.4), out.z * rand(1.2, 2) + rand(-0.3, 0.3)),
      spin: v(rand(-140, 140), rand(-160, 160), rand(-140, 140)),
      rot: v(0, 0, 0)
    }
  })
  // a towering cloud of dust and embers where he stood
  dust = engine.addEntity()
  Transform.create(dust, { position: v(B.pos.x, 3, B.pos.z) })
  ParticleSystem.create(dust, {
    texture: SPARK_TEX,
    rate: 160,
    lifetime: 3.2,
    maxParticles: 420,
    initialSize: { start: 1.4, end: 2.8 },
    sizeOverTime: { start: 0.6, end: 2.4 },
    initialVelocitySpeed: { start: 0.6, end: 2.2 },
    gravity: -0.9,
    initialColor: { start: Color4.create(0.55, 0.45, 0.36, 0.75), end: Color4.create(0.4, 0.3, 0.24, 0.7) },
    colorOverTime: { start: Color4.create(1, 1, 1, 0.8), end: Color4.create(1, 1, 1, 0) },
    shape: ParticleSystem.Shape.Box({ size: v(10, 6, 10) })
  })
}

function updateShatter(dt: number) {
  if (shatterT < 0) return
  shatterT += dt
  const fade = Math.max(0, 1 - Math.max(0, shatterT - 1.1) / 1.3) // dissolve after ~1 s of flight
  for (const s of shards) {
    s.vel = v(s.vel.x, s.vel.y - 3.2 * dt, s.vel.z)
    const t = Transform.getMutable(s.e)
    t.position = v(t.position.x + s.vel.x * dt, Math.max(-1.6, t.position.y + s.vel.y * dt), t.position.z + s.vel.z * dt)
    if (t.position.y <= -1.6) {
      s.vel = v(s.vel.x * 0.6, Math.abs(s.vel.y) * 0.3, s.vel.z * 0.6)
      s.spin = Vector3.scale(s.spin, 0.6)
    }
    s.rot = Vector3.add(s.rot, Vector3.scale(s.spin, dt))
    t.rotation = Quaternion.fromEulerDegrees(s.rot.x, s.rot.y, s.rot.z)
    t.scale = v(fade, fade, fade)
  }
  if (dust && shatterT > 2.2) {
    const ps = ParticleSystem.getMutable(dust)
    ps.rate = 0
  }
}

function resetShatter() {
  shatterT = -1
  shards = []
  if (dust) engine.removeEntity(dust)
  dust = null
  for (const js of jointSets)
    js.all.forEach((e, i) => {
      const t = Transform.getMutable(e)
      t.position = Vector3.clone(js.home[i])
      t.rotation = Quaternion.Identity()
      t.scale = v(1, 1, 1)
    })
}

let limbT = 0
// ---------------------------------------------------------------- skeleton animation (blended clips)
const RIG_CLIPS = ['idle', 'walk', 'run', 'rear', 'roar', 'down']
let rigModels: Entity[] = []
const rigW: number[] = [1, 0, 0, 0, 0, 0]
const rigSent: number[] = []
let rigPhase = 0
/** Picks the clip for what he is doing and cross-fades the clip weights so changes are smooth. */
function animateRig(dt: number) {
  const charging = B.attack === 'charge' && B.sub === 'act'
  const slamWarn = B.state === 'attack' && B.attack === 'slam' && B.sub === 'warn'
  const roaring = B.state === 'transition' || B.state === 'pulse' || B.state === 'intro' || (B.state === 'attack' && B.sub === 'warn' && (B.attack === 'cannon' || B.attack === 'breath'))
  const down = B.downUntil > 0 || B.state === 'dying' || B.stunned
  const want = down ? 'down' : slamWarn ? 'rear' : charging ? 'run' : roaring ? 'roar' : B.walking ? 'walk' : 'idle'
  const k = Math.min(1, dt * 7)
  for (let i = 0; i < RIG_CLIPS.length; i++) rigW[i] += ((RIG_CLIPS[i] === want ? 1 : 0) - rigW[i]) * k
  let changed = G.phase !== rigPhase // the phase II model must get the current pose at once
  rigPhase = G.phase
  for (let i = 0; i < rigW.length; i++) if (Math.abs((rigSent[i] ?? -1) - rigW[i]) > 0.02) changed = true
  if (!changed) return
  for (let i = 0; i < rigW.length; i++) rigSent[i] = rigW[i]
  const shown = rigModels.length > 1 ? [rigModels[G.phase === 2 ? 1 : 0]] : rigModels
  for (const m of shown) {
    const a = Animator.getMutableOrNull(m)
    if (!a) continue
    for (let i = 0; i < a.states.length && i < rigW.length; i++) {
      a.states[i].weight = rigW[i]
      if (RIG_CLIPS[i] === 'walk') a.states[i].speed = 1.1
    }
  }
}
/** Walk cycle (diagonal pairs), head sway and nods, a lazy tail, and attack poses. */
function animateLimbs(dt: number) {
  limbT += dt
  const walking = B.walking
  const charging = B.attack === 'charge' && B.sub === 'act'
  const amp = walking ? (charging ? 42 : 30) : 0
  const ph = B.legPhase
  const slamWarn = B.state === 'attack' && B.attack === 'slam' && B.sub === 'warn'
  const roaring = B.state === 'transition' || B.state === 'pulse' || (B.state === 'attack' && B.sub === 'warn' && (B.attack === 'cannon' || B.attack === 'breath'))
  const down = B.downUntil > 0 || B.state === 'dying'
  for (const js of jointSets) {
    // FL & BR together, FR & BL together
    const s = [Math.sin(ph), Math.sin(ph + Math.PI), Math.sin(ph + Math.PI), Math.sin(ph)]
    for (let i = 0; i < 4; i++) {
      let p = s[i] * amp
      if (i < 2 && slamWarn) p = -60 // rears up, front fists raised high
      if (down) p = i < 2 ? 30 : -14
      const t = Transform.getMutable(js.legs[i])
      t.rotation = Quaternion.slerp(t.rotation, Quaternion.fromEulerDegrees(p, 0, 0), Math.min(1, dt * 12))
    }
    const look = Math.sin(limbT * 0.7) * 10 + (walking ? Math.sin(ph) * 7 : 0)
    const nod = (walking ? Math.sin(ph * 2) * 5 : Math.sin(limbT * 1.3) * 3) + (roaring ? -18 : 0) + (down ? 16 : 0)
    const th = Transform.getMutable(js.head)
    th.rotation = Quaternion.slerp(th.rotation, Quaternion.fromEulerDegrees(nod, look, 0), Math.min(1, dt * 8))
    const sway = Math.sin(limbT * (walking ? 3 : 1.4)) * (walking ? 16 : 9)
    Transform.getMutable(js.tail).rotation = Quaternion.fromEulerDegrees(Math.sin(limbT * 1.1) * 3, sway, 0)
  }
}

// Glowing eyes, measured on the model's face (model-local units; the face sits right of centre)
const EYE_SPOTS = [v(0.62, 0.63, 2.1), v(0.28, 0.63, 2.08)]
const eyeEnts: Entity[] = []
const EYE_RED = mat('#C00000', { glow: '#FF0000', ei: 3 })
const EYE_HALO = mat('#B00000', { glow: '#E00000', ei: 2, a: 0.3 })
function addEye(parent: Entity, p: Vector3) {
  const e = spawn({ shape: 'sphere', parent, pos: p, scale: v(0.12, 0.08, 0.06), m: EYE_RED })
  spawn({ shape: 'sphere', parent: e, scale: v(1.6, 1.7, 1.3), m: EYE_HALO })
  eyeEnts.push(e)
}
// The chest burns like an open furnace: a molten glow around the heart plus rising embers
function addChestFurnace(pivot: Entity) {
  const embers = spawn({ parent: pivot, pos: GEO.core })
  ParticleSystem.create(embers, {
    texture: SPARK_TEX,
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    rate: 18,
    lifetime: 1.2,
    maxParticles: 30,
    initialSize: { start: 0.12, end: 0.28 },
    sizeOverTime: { start: 1, end: 0 },
    initialVelocitySpeed: { start: 0.5, end: 1.6 },
    gravity: -1.2,
    initialColor: { start: Color4.create(1, 0.35, 0.08, 1), end: Color4.create(0.9, 0.12, 0.03, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(0.6, 0.05, 0, 0) },
    shape: ParticleSystem.Shape.Sphere({ radius: 0.45 })
  })
}
let mouthFx: Entity | null = null
function buildMouthFx() {
  mouthFx = engine.addEntity()
  Transform.create(mouthFx, { position: v(0, -40, 0) })
  // molten drool and smoke curling out of his jaws
  ParticleSystem.create(mouthFx, {
    texture: SPARK_TEX,
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    rate: 30,
    lifetime: 1.1,
    maxParticles: 50,
    initialSize: { start: 0.25, end: 0.5 },
    sizeOverTime: { start: 1, end: 0.2 },
    initialVelocitySpeed: { start: 0.3, end: 1 },
    gravity: 3,
    initialColor: { start: Color4.create(1, 0.75, 0.25, 1), end: Color4.create(1, 0.3, 0.05, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(0.7, 0.1, 0, 0) },
    shape: ParticleSystem.Shape.Sphere({ radius: 0.5 })
  })
}
let nextGrowl = 0
function growl() {
  sfx('roar', 0.6, 0.9 + Math.random() * 0.15)
  B.shake = Math.max(B.shake, 0.7)
  lightFlash(mouthPos(), Color3.create(1, 0.3, 0.05), 45000, 0.6)
}

function hidePresence() {
  setCoreLight(null, false, 0)
  if (mouthFx) Transform.getMutable(mouthFx).position = v(0, -40, 0)
}

function updatePresence() {
  if (!mouthFx) buildMouthFx()
  if (MODEL && mouthFx) Transform.getMutable(mouthFx).position = mouthPos()
  // eyes flare when he is winding up an attack
  const angry = B.state === 'attack' && B.sub === 'warn'
  const k = (angry ? 1.5 : 1) * (0.9 + 0.1 * Math.sin(G.now * 9))
  for (const e of eyeEnts) Transform.getMutable(e).scale = v(0.12 * k, 0.08 * k, 0.06 * k)
  if ((B.state === 'idle' || B.state === 'move') && B.downUntil === 0 && G.now > nextGrowl) {
    if (nextGrowl > 0) growl()
    nextGrowl = G.now + 14 + Math.random() * 8
  }
  const cp = bossCorePos()
  const fw = forwardFromYaw(B.yaw)
  setCoreLight(v(cp.x + fw.x * 1.2 * B.scale, cp.y, cp.z + fw.z * 1.2 * B.scale), G.coreExposed, Math.pow(Math.max(0, Math.sin(G.now * (G.coreExposed ? 7 : 3.2))), 3))
  for (const u of unscaled) {
    const k = u.size / B.scale
    Transform.getMutable(u.e).scale = v(k, k, k)
  }
}

// ---------------------------------------------------------------- state

const B = {
  state: 'hidden' as State,
  t: 0,
  pos: v(INTRO_POS.x, 0, INTRO_POS.z),
  y: -14,
  yaw: 180,
  scale: BASE_SCALE,
  scaleTarget: BASE_SCALE,
  pitch: 0,
  pitchTarget: 0,
  headPitch: 0,
  headPitchTarget: 0,
  jaw: 0,
  jawTarget: 0,
  tailLift: 0,
  legPhase: 0,
  paw: 0,
  walking: false,
  recoil: 0,
  stagger: 0,
  shake: 0,
  mouth: 0,
  hornScale: 1,
  plates: [2, 2],
  attack: null as Attack | null,
  sub: 'warn' as 'warn' | 'act' | 'recover',
  last: null as Attack | null,
  attacksDone: 0,
  attacksSinceMove: 0,
  sinceCannon: 0,
  firstAttack: true,
  moveTo: v(0, 0, 0),
  wpIndex: 0,
  charge: { from: v(0, 0, 0), to: v(0, 0, 0), hit: false },
  slamAt: v(0, 0, 0),
  ringHit: false,
  stage: 0,
  ultimateLaunched: false,
  lastFootstep: 0,
  lastFx: 0,
  stunned: false,
  clip: '',
  freeze: 0, // hit-stop: the rig holds its pose for a split second when struck
  downUntil: 0, // knockdown after both plates break
  comboUsed: false
}

let telegraph: Entity
let lane: Entity
const chevrons: Entity[] = []
const cracks: Entity[] = []
let onVictory: (() => void) | null = null
let onRestore: (() => void) | null = null
let onPhase: ((p: number) => void) | null = null

export function setBossCallbacks(victory: () => void, restore: () => void, phase: (p: number) => void) {
  onVictory = victory
  onRestore = restore
  onPhase = phase
}

export function buildBoss() {
  R = buildRig()
  telegraph = spawn({ shape: 'cyl', pos: v(0, -20, 0), m: M.warn })
  lane = spawn({ shape: 'box', pos: v(0, -20, 0), m: M.warn })
  setVisible(telegraph, false)
  setVisible(lane, false)
  for (let i = 0; i < 6; i++) {
    const c = spawn({ shape: 'box', pos: v(0, -20, 0), m: M.warnStrong })
    setVisible(c, false)
    chevrons.push(c)
  }
  for (let i = 0; i < 8; i++) {
    const c = spawn({ shape: 'box', pos: v(0, -20, 0), m: M.warnStrong })
    setVisible(c, false)
    cracks.push(c)
  }
  setUltimateMissHandler(() => {
    if (B.state === 'pulse' && B.ultimateLaunched) enterExhausted()
  })
}

// ---------------------------------------------------------------- transforms

function pitchQ() {
  return Quaternion.fromEulerDegrees(B.pitch + B.recoil * -8 + B.stagger * 12, 0, 0)
}
function yawQ() {
  return Quaternion.fromEulerDegrees(0, B.yaw, 0)
}
function rootPos() {
  const bob = B.walking ? -Math.abs(Math.sin(B.legPhase)) * 0.09 * B.scale : 0
  return v(B.pos.x + Math.sin(G.now * 60) * B.shake * 0.25, B.y + bob, B.pos.z + Math.cos(G.now * 53) * B.shake * 0.25)
}
function pivotToWorld(local: Vector3): Vector3 {
  const inRoot = Vector3.add(Vector3.rotate(local, pitchQ()), PIVOT)
  return Vector3.add(rootPos(), Vector3.rotate(Vector3.scale(inRoot, B.scale), yawQ()))
}
function headToWorld(local: Vector3): Vector3 {
  return pivotToWorld(Vector3.add(v(0, 2.4, 8.2), Vector3.rotate(local, Quaternion.fromEulerDegrees(B.headPitch, 0, 0))))
}
export function bossCorePos() {
  return pivotToWorld(GEO.core)
}
function mouthPos() {
  return MODEL ? pivotToWorld(GEO.mouth) : headToWorld(v(0, -0.7, 2.8))
}
function frontPoint(dist: number) {
  const f = forwardFromYaw(B.yaw)
  const d = dist * GEO.reach * B.scale
  return v(B.pos.x + f.x * d, 0, B.pos.z + f.z * d)
}
function frontFeet(): Vector3[] {
  return [pivotToWorld(GEO.feetL), pivotToWorld(GEO.feetR)]
}

export function bossPosition() {
  return B.pos
}
export function bossVisible() {
  return B.state !== 'hidden' && B.state !== 'gone'
}

export function bossTargets(): BossTarget[] {
  const out: BossTarget[] = []
  if (!bossVisible() || B.state === 'intro') return out
  if (G.phase === 1 && !G.coreExposed) {
    if (B.plates[0] > 0) out.push({ id: 'plateL', pos: pivotToWorld(GEO.plateL), r: GEO.plateR2 * B.scale, priority: 2 })
    if (B.plates[1] > 0) out.push({ id: 'plateR', pos: pivotToWorld(GEO.plateR), r: GEO.plateR2 * B.scale, priority: 2 })
  }
  out.push({ id: 'core', pos: bossCorePos(), r: GEO.coreR * B.scale, priority: 1 })
  out.push({ id: 'body', pos: pivotToWorld(GEO.body), r: GEO.bodyR * B.scale, priority: 0 })
  return out
}

function setClip(which: 'idle' | 'walk' | 'slam' | 'charge' | 'roar' | 'hit' | 'death') {
  if (B.clip === which) return
  B.clip = which
  const key = G.phase === 2 && R.model2 ? 'voraxPhase2' : 'vorax'
  playClip(key === 'voraxPhase2' ? R.model2 : R.model1, key, which)
}

// ---------------------------------------------------------------- damage

function phaseFloor() {
  if (B.state === 'exhausted') return 0
  return G.phase === 1 ? CFG.phase2At : CFG.pulseAt
}

function dealDamage(n: number, at: Vector3, label?: string) {
  const floor = phaseFloor()
  const before = G.bossHp
  G.bossHp = Math.max(floor, G.bossHp - n)
  const dealt = before - G.bossHp
  G.lastBossDamageAt = G.now
  B.recoil = 1
  B.freeze = n >= 25 ? 0.2 : 0.1
  lightFlash(at, Color3.create(1, 0.6, 0.25), n >= 25 ? 70000 : 35000, 0.3)
  if (n >= 25) {
    B.stagger = 1
    sfx('roar', 0.8, 1.25)
    setClip('hit')
  }
  sfx('impact', 1, n >= 25 ? 0.8 : 1)
  if (!MODEL) flash(at, 3.5, M.vCoreHot, 0.3)
  burst(at, 12, MODEL ? M.moltenHot : M.vHorn, 7, MODEL ? 0.22 : 0.4, 6)
  burst(at, 6, M.crystalGold, 9, 0.25, 7, 0.8)
  popup(v(at.x, at.y + 1.5, at.z), label ? `${label} -${dealt}` : `-${dealt}`, Color4.fromHexString(n >= 25 ? '#FFE066' : '#FFFFFF'), n >= 25 ? 6 : 4.5)
  if (G.bossHp <= floor && dealt > 0) {
    if (G.phase === 1) startTransition()
    else if (floor > 0) startPulse()
  }
  if (G.bossHp <= 0) startDying()
}

export function bossTakeHit(h: Hit) {
  // thrown stones and reflected balls burst on impact too (punches do this in bossSmash)
  if (h.kind !== 'smash' && MODEL) {
    const pt = Transform.getOrNull(engine.PlayerEntity)
    const d = pt ? Vector3.normalize(v(pt.position.x - h.pos.x, 0, pt.position.z - h.pos.z)) : v(0, 0, -1)
    impactBurst(h.pos, Vector3.scale(d, -1), h.dmg >= 25 ? 3.2 : 2.4, Color4.create(1, 0.62, 0.25, 1), M.crystalGold)
  }
  if (h.kind === 'fragment') markFormUsed('titan')
  if (B.state === 'hidden' || B.state === 'intro' || B.state === 'transition' || B.state === 'dying' || B.state === 'gone') {
    clank(h.pos, 'NO EFFECT')
    return
  }
  if (h.kind === 'ultimate') {
    const c = bossCorePos()
    sfx('impact', 1, 0.6)
    if (!MODEL) flash(c, 8, M.vCoreHot, 0.5)
    else fireRing(v(c.x, 0, c.z), 14, 0.9)
    popup(v(c.x, c.y + 2, c.z), `HEART -${G.bossHp}`, Color4.fromHexString('#FFE066'), 7, 1.6)
    G.lastBossDamageAt = G.now
    startDying()
    return
  }
  if (B.state === 'exhausted') {
    dealDamage(999, bossCorePos(), 'FINISH')
    return
  }
  if (B.state === 'pulse') {
    clank(h.pos, 'ABSORBED!')
    pip("He's drinking the hit! Wait for the sphere and SEND IT BACK!", 3, 2.5)
    return
  }
  if (G.phase === 1 && !G.coreExposed) {
    if (h.kind === 'smash') return
    let i = h.target === 'plateL' ? 0 : h.target === 'plateR' ? 1 : B.plates[0] > 0 ? 0 : 1
    if (B.plates[i] <= 0) i = 1 - i
    B.plates[i] = Math.max(0, B.plates[i] - h.armour)
    G.armour = B.plates[0] + B.plates[1]
    const at = pivotToWorld(i === 0 ? GEO.plateL : GEO.plateR)
    B.recoil = 0.8
    B.freeze = 0.12
    G.lastBossDamageAt = G.now
    if (B.plates[i] <= 0) {
      B.freeze = 0.22
      lightFlash(at, Color3.create(1, 0.8, 0.45), 80000, 0.4)
      setVisible(R.plates[i], false)
      setVisible(R.plateTrim[i], false)
      sfx('armour_break')
      burst(at, 16, M.vArmour, 9, 0.5, 8)
      burst(at, 6, M.vArmourTrim, 7, 0.3, 6)
      flash(at, 4, M.white, 0.3)
      popup(v(at.x, at.y + 1.6, at.z), 'ARMOUR BROKEN!', Color4.fromHexString('#FFC94A'), 5)
      B.stagger = 0.8
    } else {
      sfx('armour_crack')
      burst(at, 7, M.vArmour, 5, 0.3, 5)
      popup(v(at.x, at.y + 1.6, at.z), 'CRACK!', Color4.fromHexString('#FFC94A'), 4.5)
      applyMat(R.plates[i], M.vBodyDark)
    }
    if (B.plates[0] <= 0 && B.plates[1] <= 0) {
      G.coreExposed = true
      sfx('roar', 1, 0.9)
      B.stagger = 1.3
      knockdown(6)
      pip('His heart is exposed! Hit that glowing core with everything!', 3, 3.5)
      banner('VORAX IS DOWN!', 'His core is exposed — smash it or throw everything!', 2.4)
    } else if (B.plates[i] > 0) pip('It cracked! Hit that plate again!', 1, 2.5)
    else pip('One plate down! Break the other one!', 2, 2.8)
    return
  }
  dealDamage(h.dmg, h.target === 'body' ? bossCorePos() : h.pos)
}

function clank(at: Vector3, text: string) {
  sfx('clank')
  popup(v(at.x, at.y + 1, at.z), text, Color4.fromHexString('#C8C0D8'), 3.5)
}

/** Titan smash near Vorax. Returns true if the smash connected with the boss. */
/** Knocked flat: he slumps forward, dizzy, and can't attack for `dur` seconds. */
function knockdown(dur: number) {
  guide('down', 'VORAX IS DOWN!', [['6 seconds', 'His core is exposed'], ['LMB up close', 'Smash the core'], ['E', 'Or throw everything you have']], '#FF6A3A', 6)
  hideTelegraph()
  hideLane()
  hideCracks()
  B.attack = null
  B.walking = false
  B.state = 'idle'
  B.t = dur
  B.downUntil = G.now + dur
  B.stunned = true
  B.pitchTarget = -26
  B.headPitchTarget = 28
  B.jawTarget = 20
  for (const s of R.stars) setVisible(s, true)
  B.shake = 1
  sfx('stomp', 1, 0.6)
  setClip('hit')
}

/** Titan's ground pound: a shockwave that staggers him if he's close, or hurts an exposed core. */
export function bossGroundPound(p: Vector3, radius: number): boolean {
  if (!bossVisible() || B.state === 'intro' || B.state === 'transition' || B.state === 'dying') return false
  if (hdist(p, B.pos) > radius + 2.6 * B.scale) return false
  const core = bossCorePos()
  if (G.phase === 1 && !G.coreExposed) {
    B.stagger = Math.max(B.stagger, 0.7)
    B.freeze = 0.1
    popup(v(core.x, core.y + 2, core.z), 'STAGGERED!', Color4.fromHexString('#FFC070'), 4.5)
    return true
  }
  bossTakeHit({ kind: 'smash', dmg: Math.round(CFG.dmgSmash * 1.5), armour: 0, target: 'core', pos: core, enhanced: false })
  return true
}

export function bossSmash(playerPos: Vector3): boolean {
  if (!bossVisible()) return false
  const core = bossCorePos()
  if (hdist(playerPos, core) > 5.5 * B.scale) return false
  // the punch lands on his body: a shockwave bursts off him towards you, sparks, light, recoil
  const toP = Vector3.normalize(v(playerPos.x - core.x, 0, playerPos.z - core.z))
  const hitAt = v(core.x + toP.x * 1.1 * B.scale, core.y, core.z + toP.z * 1.1 * B.scale)
  const armoured = G.phase === 1 && !G.coreExposed
  impactBurst(hitAt, Vector3.scale(toP, -1), armoured ? 2.2 : 3, armoured ? Color4.create(1, 0.85, 0.6, 1) : Color4.create(1, 0.6, 0.2, 1), M.crystalGold)
  burst(hitAt, 10, M.dust, 4, 0.5, 2, 0.8)
  lightFlash(hitAt, Color3.create(1, 0.7, 0.35), armoured ? 30000 : 55000, 0.25)
  B.recoil = Math.max(B.recoil, armoured ? 0.5 : 1)
  B.shake = Math.max(B.shake, 0.5)
  B.freeze = Math.max(B.freeze, 0.08)
  if (armoured) {
    clank(core, 'TOO THICK!')
    pip('Fists bounce off his armour! Throw fragments at the plates!', 2, 3)
    return true
  }
  bossTakeHit({ kind: 'smash', dmg: CFG.dmgSmash, armour: 0, target: 'core', pos: core, enhanced: false })
  return true
}

/** An expanding ring that hurts a grounded player it passes through (jump to clear it). */
function hazardRing(at: Vector3, r1: number, dur: number, m: MatDef, height: number, thick: number, delay = 0) {
  const fire = () => {
    let done = false
    shockRing(at, 1, r1, dur, m, thick, height, (r) => {
      if (done) return
      const pt = Transform.getOrNull(engine.PlayerEntity)
      if (!pt) return
      const p = pt.position
      if (Math.abs(hdist(p, at) - r) < 1.0 && !isAirborne() && p.y < groundHeight(p.x, p.z) + height * 0.8) {
        done = true
        hurtPlayer('wave', at)
      }
    })
  }
  if (delay <= 0) fire()
  else delayed.push({ t: delay, fn: fire })
}
const delayed: { t: number; fn: () => void }[] = []
function updateDelayed(dt: number) {
  for (let i = delayed.length - 1; i >= 0; i--) {
    delayed[i].t -= dt
    if (delayed[i].t <= 0) {
      const d = delayed.splice(i, 1)[0]
      d.fn()
    }
  }
}

// ---------------------------------------------------------------- scheduler

function chooseAttack(): Attack {
  const pt = Transform.getOrNull(engine.PlayerEntity)
  const pd = pt ? hdist(pt.position, B.pos) : 20
  if (G.phase === 1) {
    if (B.firstAttack) return 'slam'
    if (pd < 9) return 'slam'
    return B.last === 'slam' ? 'charge' : Math.random() < 0.55 ? 'slam' : 'charge'
  }
  if (B.attacksDone === 0) return 'cannon'
  if (B.attacksDone === 1) return 'breath'
  if (B.sinceCannon >= 2) return 'cannon'
  let options: Attack[] = (['cannon', 'breath', 'slam', 'charge'] as Attack[]).filter((a) => a !== B.last)
  if (pd < 9) options = options.filter((a) => a !== 'charge')
  return pick(options)
}

function showCracks(at: Vector3, r: number, progress: number) {
  for (let i = 0; i < cracks.length; i++) {
    const a = (i / cracks.length) * 360 + 11
    const rad = (a * Math.PI) / 180
    const len = r * (0.3 + 0.7 * progress)
    const t = Transform.getMutable(cracks[i])
    t.position = v(at.x + Math.sin(rad) * len * 0.5, groundHeight(at.x, at.z) + 0.09, at.z + Math.cos(rad) * len * 0.5)
    t.rotation = Quaternion.fromEulerDegrees(0, a, 0)
    t.scale = v(0.22, 0.04, len)
    setVisible(cracks[i], true)
  }
}
function hideCracks() {
  for (const c of cracks) setVisible(c, false)
}

const taught = new Set<Attack>()
/** Each attack's hint is shown only the first time it's used in a run. */
function teach(a: Attack, text: string, prio = 2, dur = 3) {
  if (taught.has(a)) return
  taught.add(a)
  pip(text, prio, dur)
}

function beginAttack(a: Attack) {
  B.attack = a
  B.sub = 'warn'
  let warn = TIMING[a].warn * (G.phase === 2 ? 0.9 : 1) * G.assist
  if (B.firstAttack) warn *= 2
  B.t = warn
  B.firstAttack = false
  B.ringHit = false
  B.lastFx = 0
  const pt = Transform.getOrNull(engine.PlayerEntity)
  const pp = pt ? pt.position : v(16, 0, 10)
  switch (a) {
    case 'slam': {
      B.pitchTarget = -38
      B.headPitchTarget = -18
      B.jawTarget = 25
      B.slamAt = frontPoint(6.5)
      showTelegraph(B.slamAt, 5 * B.scale)
      sfx('roar', 0.9, 1)
      sfx('warn', 0.6)
      setClip('slam')
      teach('slam', 'EARTHSHATTER — leave the red zone, or JUMP the shockwave')
      break
    }
    case 'charge': {
      const dir = Vector3.normalize(v(pp.x - B.pos.x, 0, pp.z - B.pos.z))
      const dist = hdist(pp, B.pos) + 8
      let end = v(B.pos.x + dir.x * dist, 0, B.pos.z + dir.z * dist)
      end = v(clamp(end.x, LANE.minX, LANE.maxX), 0, clamp(end.z, LANE.minZ, LANE.maxZ))
      B.charge = { from: v(B.pos.x, 0, B.pos.z), to: end, hit: false }
      B.yaw = yawTo(B.pos, end)
      showLane(B.pos, end)
      B.pitchTarget = 10
      B.headPitchTarget = 16
      sfx('roar', 1, 1.1)
      setClip('roar')
      teach('charge', 'RAMPAGE — step sideways out of the lane')
      break
    }
    case 'cannon': {
      B.jawTarget = 34
      B.headPitchTarget = -10
      B.pitchTarget = -8
      sfx('pulse_charge', 0.8, 1.3)
      setClip('roar')
      teach('cannon', 'His cannon! Press F for VOLT and parry the ball as it reaches you', 3, 3.5)
      break
    }
    case 'breath': {
      B.jawTarget = 28
      B.headPitchTarget = -20
      sfx('breath', 0.6, 0.7)
      setClip('roar')
      teach('breath', 'Molten corruption — step off it, or VOLT discharge (hold LMB) to purify')
      break
    }
  }
}

function actAttack(a: Attack) {
  B.sub = 'act'
  B.t = TIMING[a].act
  const pt = Transform.getOrNull(engine.PlayerEntity)
  const pp = pt ? pt.position : v(16, 0, 10)
  switch (a) {
    case 'slam':
      B.pitchTarget = 12
      B.headPitchTarget = 24
      B.jawTarget = 0
      break
    case 'charge': {
      hideLane()
      sfx('charge')
      sfx('roar', 0.7, 1.3)
      B.pitchTarget = 10
      setClip('charge')
      if (G.phase === 2) {
        // molten walls erupt along both flanks of his path, with gaps you can slip through
        const f = B.charge.from
        const t = B.charge.to
        const len = hdist(f, t)
        if (len > 6) {
          const nx = -(t.z - f.z) / len
          const nz = (t.x - f.x) / len
          const off = 3.6 * B.scale
          for (const side of [-1, 1]) {
            moltenWallLine(v(f.x + nx * off * side, 0, f.z + nz * off * side), v(t.x + nx * off * side, 0, t.z + nz * off * side), { seg: 4.5, gap: 3, height: 2.8, warn: 0.9, life: 5 })
          }
          sfx('breath', 0.6, 1.4)
        }
      }
      break
    }
    case 'breath': {
      B.headPitchTarget = 14
      const dir = Vector3.normalize(v(pp.x - B.pos.x, 0, pp.z - B.pos.z))
      corruptCone(v(B.pos.x, 0, B.pos.z), dir, 22 * B.scale, 22, 1.3)
      corruptArea(pp, 4.5, 1.3)
      sfx('breath', 1)
      break
    }
    case 'cannon':
      fireBossProjectile('big', mouthPos())
      if (!MODEL) flash(mouthPos(), 3, M.projBig, 0.25)
      B.jawTarget = 10
      B.recoil = 0.8
      B.sinceCannon = 0
      // below half health he spits a second rolling ball
      if (G.bossHp <= 55) delayed.push({ t: 0.8, fn: () => bossVisible() && B.state === 'attack' && fireBossProjectile('big', mouthPos()) })
      if (G.bossHp <= 40) delayed.push({ t: 1.6, fn: () => bossVisible() && B.state === 'attack' && fireBossProjectile('big', mouthPos()) })
      break
  }
}

function recoverAttack(a: Attack) {
  // Phase II combos: a slam chains straight into a charge, breath into a cannon shot
  if (G.phase === 2 && !B.comboUsed && (a === 'slam' || a === 'breath') && Math.random() < 0.6) {
    const pt = Transform.getOrNull(engine.PlayerEntity)
    const far = pt ? hdist(pt.position, B.pos) > 9 : true
    const next: Attack = a === 'slam' ? (far ? 'charge' : 'cannon') : 'cannon'
    B.comboUsed = true
    hideTelegraph()
    hideCracks()
    B.last = a
    beginAttack(next)
    B.t *= 0.7
    const c = bossCorePos()
    popup(v(c.x, c.y + 3, c.z), 'COMBO!', Color4.fromHexString('#FF7040'), 5)
    return
  }
  B.sub = 'recover'
  B.t = TIMING[a].rec * (G.phase === 2 ? 0.8 : 1)
  B.pitchTarget = 8
  B.headPitchTarget = 18
  B.jawTarget = 0
  hideTelegraph()
  hideLane()
  hideCracks()
  setClip('idle')
  if (a === 'charge') {
    B.stunned = true
    for (const s of R.stars) setVisible(s, true)
    if (G.coreExposed) pip("He's dizzy — hit him NOW!", 1, 2)
  }
}

function endAttack() {
  B.last = B.attack
  B.attack = null
  B.attacksDone++
  B.attacksSinceMove++
  B.sinceCannon++
  B.comboUsed = false
  B.stunned = false
  for (const s of R.stars) setVisible(s, false)
  B.state = 'idle'
  B.t = G.phase === 2 ? 0.45 : 0.75
  B.pitchTarget = 0
  B.headPitchTarget = 0
}

function updateAttack(dt: number) {
  const a = B.attack!
  B.t -= dt
  const pt = Transform.getOrNull(engine.PlayerEntity)
  const pp = pt ? pt.position : v(16, 0, 10)
  if (B.sub === 'warn') {
    const total = TIMING[a].warn
    const progress = clamp(1 - B.t / total, 0, 1)
    if (a !== 'charge') faceToward(pp, dt, 90)
    if (a === 'slam') {
      B.slamAt = frontPoint(6.5)
      showTelegraph(B.slamAt, 5 * B.scale)
      showCracks(B.slamAt, 5 * B.scale, progress)
      if (G.now - B.lastFx > 0.25) {
        B.lastFx = G.now
        burst(v(B.slamAt.x, 0.2, B.slamAt.z), 2, M.rock, 3, 0.3, 4, 0.6)
      }
    }
    if (a === 'charge') {
      // pawing the ground: one front leg scrapes back and kicks up dust
      B.paw += dt * 9
      if (G.now - B.lastFx > 0.35) {
        B.lastFx = G.now
        const feet = frontFeet()
        burst(v(feet[0].x, 0.2, feet[0].z), 4, M.dust, 3, 0.35, 3, 0.8)
        sfx('stomp', 0.6, 1.2)
      }
      updateChevrons(progress)
    }
    if (a === 'cannon') {
      B.mouth = Math.min(1.8, B.mouth + dt * 1.1)
      if (!MODEL && G.now - B.lastFx > 0.1) {
        B.lastFx = G.now
        const mp = mouthPos()
        const ang = rand(0, Math.PI * 2)
        flyInto(v(mp.x + Math.cos(ang) * 6, mp.y + rand(-3, 2), mp.z + Math.sin(ang) * 6), () => mouthPos(), M.projBig, 0.6, 0.3)
      }
    }
    if (a === 'breath') {
      B.mouth = Math.min(1.0, B.mouth + dt)
      if (G.now - B.lastFx > 0.12) {
        B.lastFx = G.now
        const mp = mouthPos()
        flyInto(v(mp.x + rand(-5, 5), 0.3, mp.z + rand(-5, 5)), () => mouthPos(), M.corruptWarn, 0.7, 0.35)
      }
    }
    if (B.t <= 0) actAttack(a)
    return
  }
  if (B.sub === 'act') {
    if (a === 'slam') {
      if (B.t <= TIMING.slam.act - 0.15 && !B.ringHit) {
        B.ringHit = true
        hideTelegraph()
        hideCracks()
        const at = v(B.slamAt.x, groundHeight(B.slamAt.x, B.slamAt.z), B.slamAt.z)
        sfx('slam')
        sfx('impact', 0.7, 0.6)
        B.shake = 1.2
        burst(v(at.x, at.y + 0.5, at.z), 18, M.rock, 10, 0.55, 9)
        burst(v(at.x, at.y + 0.3, at.z), 8, M.dust, 7, 0.6, 3, 1)
        if (MODEL) fireRing(v(at.x, at.y, at.z), 5 * B.scale, 0.6)
        else flash(v(at.x, at.y + 0.5, at.z), 6, M.shock, 0.3)
        lightFlash(at, G.phase === 2 ? Color3.create(1, 0.35, 0.1) : Color3.create(1, 0.7, 0.4), 90000, 0.45)
        crater(at, 2.2 * B.scale, 4.5)
        if (pt && hdist(pp, at) < 5 * B.scale && !isAirborne()) hurtPlayer('slam', at)
        // Phase I: a rock shockwave. Phase II: a MOLTEN wave that rolls outward. Jump over either.
        hazardRing(at, 16 * B.scale, 1.3, G.phase === 2 ? M.moltenWave : M.shock, G.phase === 2 ? 1.1 : 0.9, G.phase === 2 ? 0.9 : 0.6)
        if (G.phase === 2) hazardRing(at, 12 * B.scale, 1.6, M.moltenWave, 0.8, 0.7, 0.35)
        // Crystal eruption: spikes burst out around the crater and shatter into throwable crystals
        crystalEruption(at, 8, 3.2 * B.scale, { warn: 0.25, height: 2.6, drops: 3 })
        if (G.phase === 2) corruptArea(at, 4, 1.8)
        crushAround(at, 3)
      }
    } else if (a === 'charge') {
      const to = B.charge.to
      const dx = to.x - B.pos.x
      const dz = to.z - B.pos.z
      const d = Math.hypot(dx, dz)
      B.walking = true
      if (d > 0.5) {
        const step = Math.min(d, 26 * dt)
        B.pos = v(B.pos.x + (dx / d) * step, 0, B.pos.z + (dz / d) * step)
        crushAround(frontPoint(5), 2.5 * B.scale)
        if (!B.charge.hit && pt && hdist(pp, frontPoint(3)) < 4 * B.scale && pp.y < groundHeight(pp.x, pp.z) + 3) {
          B.charge.hit = true
          hurtPlayer('charge', B.pos)
        }
        if (G.now - B.lastFootstep > 0.16) {
          B.lastFootstep = G.now
          sfx('stomp', 0.8)
          burst(v(B.pos.x, 0.3, B.pos.z), 4, M.dust, 5, 0.45, 3, 0.9)
        }
      } else B.t = 0
      if (B.t <= 0 || d <= 0.5) {
        B.walking = false
        sfx('slam', 0.9, 1.2)
        B.shake = 1
        const fp = frontPoint(6)
        burst(fp, 12, M.rock, 8, 0.45, 7)
        shockRing(v(fp.x, 0, fp.z), 0.5, 5, 0.4, M.dust, 0.4, 0.6)
        crystalEruption(v(fp.x, 0, fp.z), 5, 2.4 * B.scale, { warn: 0.15, height: 2, drops: 1 })
        spawnFragment('rock', frontPoint(7.5), true)
        recoverAttack(a)
      }
      return
    } else if (a === 'breath') {
      // a stream of corruption pours from the jaw onto the ground
      if (G.now - B.lastFx > 0.06) {
        B.lastFx = G.now
        const mp = mouthPos()
        const dir = forwardFromYaw(B.yaw)
        const dist = rand(4, 20)
        flyInto(mp, () => v(B.pos.x + dir.x * dist + rand(-3, 3), 0.2, B.pos.z + dir.z * dist + rand(-3, 3)), M.corrupt, 0.7, 0.5)
      }
    }
    if (B.t <= 0) recoverAttack(a)
    return
  }
  if (a === 'cannon' || a === 'breath') B.mouth = Math.max(0, B.mouth - dt * 2)
  if (B.t <= 0) endAttack()
}

// ---------------------------------------------------------------- movement

function faceToward(p: Vector3, dt: number, rate: number) {
  const d = angleDiff(B.yaw, yawTo(B.pos, p))
  B.yaw += Math.max(-rate * dt, Math.min(rate * dt, d))
}

function pickWaypoint(): Vector3 {
  const pt = Transform.getOrNull(engine.PlayerEntity)
  const pp = pt ? pt.position : v(16, 0, 10)
  const candidates = WAYPOINTS.map((w, i) => ({ w, i })).filter((c) => c.i !== B.wpIndex && hdist(c.w, B.pos) > 6 && hdist(c.w, pp) > 10)
  if (!candidates.length) return WAYPOINTS[0]
  candidates.sort((a, b) => Math.abs(hdist(a.w, pp) - 16) - Math.abs(hdist(b.w, pp) - 16))
  const c = candidates[Math.floor(Math.random() * Math.min(2, candidates.length))]
  B.wpIndex = c.i
  return c.w
}

function updateMove(dt: number) {
  const dx = B.moveTo.x - B.pos.x
  const dz = B.moveTo.z - B.pos.z
  const d = Math.hypot(dx, dz)
  faceToward(B.moveTo, dt, 140)
  setClip('walk')
  crushAround(B.pos, 2.4 * B.scale) // he ploughs through outcrops in his way
  if (d < 0.6) {
    B.walking = false
    B.state = 'idle'
    B.t = 0.4
    B.attacksSinceMove = 0
    setClip('idle')
    return
  }
  B.walking = true
  const step = Math.min(d, (G.phase === 2 ? 9 : 7.5) * dt)
  B.pos = v(B.pos.x + (dx / d) * step, 0, B.pos.z + (dz / d) * step)
  crushAround(frontPoint(4.5), 1.5 * B.scale)
}

// ---------------------------------------------------------------- phase II transformation

function startTransition() {
  guide('phase2', 'PHASE II · HE IS ENRAGED', [['Watch out', 'Combos, molten walls and eruptions'], ['Lava pools', "Don't stand in them"], ['Volt: hold LMB', 'Release to discharge and purify lava']], '#FF6A3A', 9)
  clearBossProjectiles()
  hideTelegraph()
  hideLane()
  hideCracks()
  B.attack = null
  B.walking = false
  B.state = 'transition'
  B.t = 0
  B.stage = 0
  for (const s of R.stars) setVisible(s, false)
}

function updateTransition(dt: number) {
  B.t += dt
  const core = () => bossCorePos()
  if (B.stage === 0) {
    B.stage = 1
    B.pitchTarget = 22
    B.headPitchTarget = 30
    sfx('roar', 1, 0.7)
    music(null)
    G.coreExposed = false
    setClip('hit')
  }
  if (B.stage === 1 && B.t > 1.0) {
    B.stage = 2
    sfx('pulse_charge', 0.9, 0.8)
    banner('PHASE II — THE WORLDBREAKER', 'Vorax devours the land and rebuilds himself', 3.2)
    if (onPhase) onPhase(2)
    for (let i = 0; i < 12; i++) {
      const a = rand(0, Math.PI * 2)
      const r = rand(7, 14)
      if (MODEL && hasModel('stoneBlock')) flyInto(v(B.pos.x + Math.cos(a) * r, 0.5, B.pos.z + Math.sin(a) * r), core, M.rock, rand(1.1, 1.8), rand(0.9, 1.4), burningRock)
      else flyInto(v(B.pos.x + Math.cos(a) * r, 0.5, B.pos.z + Math.sin(a) * r), core, i % 2 ? M.rock : M.crystalPink, rand(1.1, 1.8), rand(0.6, 1.1))
    }
    absorbAll(core)
    crushAround(B.pos, 12)
  }
  if (B.stage >= 2) B.hornScale = Math.min(1.45, B.hornScale + dt * 0.3)
  if (B.stage === 2 && B.t > 2.4) {
    B.stage = 3
    B.scaleTarget = PHASE2_SCALE
    B.pitchTarget = -36
    B.headPitchTarget = -30
    B.jawTarget = 36
    sfx('roar_big', 1, 0.85)
    B.shake = 1.4
    setClip('roar')
    for (const p of R.bodyParts) applyMat(p, M.vFinal)
    if (!R.model1) {
      for (const c of R.cracks) setVisible(c, true)
      for (const s of R.spikes) setVisible(s, true)
    }
    if (R.model2) {
      setVisible(R.model1!, false)
      setVisible(R.model2, true)
    }
    for (const e of R.eyes) applyMat(e, M.vEyeAngry)
    for (const h of R.hornParts) applyMat(h, M.vHornHot)
    for (const o of R.orbit) setVisible(o, true) // floating rock debris torn loose by his energy
    if (MODEL) {
      // three ragged rings of fire tear across the arena, a pillar of embers, a red flash
      const c0 = v(B.pos.x, 0, B.pos.z)
      fireRing(c0, 26, 1.1, 0, Color4.create(1, 0.45, 0.15, 1))
      fireRing(c0, 36, 1.5, 0.25, Color4.create(1, 0.28, 0.08, 1))
      fireRing(c0, 46, 1.9, 0.5, Color4.create(0.9, 0.15, 0.05, 1))
      lightFlash(core(), Color3.create(1, 0.25, 0.05), 140000, 1.2)
      emberPillar(c0, 2.5)
      burst(core(), 18, M.moltenHot, 12, 0.2, 10, 1.4)
      burst(v(B.pos.x, 0.5, B.pos.z), 14, M.dust, 9, 0.7, 3, 1.4)
    } else {
      flash(core(), 12, M.moltenHot, 0.6)
      burst(core(), 24, M.moltenHot, 12, 0.35, 10, 1.6)
      shockRing(v(B.pos.x, 0, B.pos.z), 2, 24, 1.1, M.trailViolet, 0.7, 1.2)
    }
    crystalEruption(v(B.pos.x, 0, B.pos.z), 12, 7 * B.scale, { warn: 0.3, height: 3, drops: 2 })
    music('phase2')
  }
  if (B.t > 3.8) {
    B.pitchTarget = 0
    B.headPitchTarget = 0
    B.jawTarget = 0
    G.phase = 2
    G.coreExposed = true
    G.bossLabel = 'VORAX — THE WORLDBREAKER'
    B.attacksDone = 0
    B.sinceCannon = 9
    B.moveTo = pickWaypoint()
    B.state = 'move'
    setCorruptionRate(3)
    pip('His core is open — but now he spits fire and corruption. Volt turns his own power against him!', 3, 4.5)
  }
}

// ---------------------------------------------------------------- Extinction Pulse

let waveCount = 0
function startPulse() {
  guide('pulse', 'FINAL ATTACK · EXTINCTION PULSE', [['Space', 'Jump over the shockwave rings'], ['2 = Volt, LMB', 'Reflect his ultimate into his core to win']], '#C070FF', 9)
  setMood('pulse')
  waveCount = 0
  clearBossProjectiles()
  hideTelegraph()
  hideLane()
  hideCracks()
  B.attack = null
  B.walking = false
  B.state = 'pulse'
  B.t = 0
  B.stage = 0
  B.ultimateLaunched = false
  for (const s of R.stars) setVisible(s, false)
}

function updatePulse(dt: number) {
  B.t += dt
  const pt = Transform.getOrNull(engine.PlayerEntity)
  if (pt) faceToward(pt.position, dt, 60)
  if (B.stage === 0) {
    B.stage = 1
    music('pulse')
    sfx('roar_big')
    setClip('roar')
    B.pitchTarget = -48
    B.headPitchTarget = -35
    B.jawTarget = 38
    banner('EXTINCTION PULSE', 'Reflect it with Volt — or dodge and strike his heart', 3.2)
    pip('MOKI! SEND IT BACK! Become Volt and parry as it reaches you!', 4, 4.5)
    applyMat(R.core, MODEL ? CORE_HOT : M.vCoreHot)
    flareCrystals(true)
    G.pulseCountdown = 4
  }
  if (B.stage === 1) {
    G.pulseCountdown = Math.max(0, 4 - B.t)
    B.mouth = Math.min(3, B.mouth + dt * 0.8)
    B.shake = 0.35
    if (Math.random() < dt * 10) {
      const a = rand(0, Math.PI * 2)
      const r = rand(8, 15)
      flyInto(v(B.pos.x + Math.cos(a) * r, rand(0.5, 3), B.pos.z + Math.sin(a) * r), () => mouthPos(), Math.random() < 0.5 ? M.crystalPink : M.crystalCyan, 1.1, 0.4)
    }
    if (Math.random() < dt * 2) disc(v(B.pos.x, 0, B.pos.z), 2, 20, 0.8, M.trailViolet, 0.1)
    // two molten waves roll out while he charges — jump them, then get ready to parry
    if (B.stage === 1 && B.t > 1.1 && !B.ultimateLaunched && waveCount === 0) {
      waveCount = 1
      hazardRing(v(B.pos.x, 0, B.pos.z), 40, 2.2, M.moltenWave, 1, 0.9)
      sfx('slam', 0.7, 0.8)
    }
    if (B.stage === 1 && B.t > 2.5 && waveCount === 1) {
      waveCount = 2
      hazardRing(v(B.pos.x, 0, B.pos.z), 40, 2.2, M.moltenWave, 1, 0.9)
      sfx('slam', 0.7, 0.8)
    }
    if (B.t >= 4) {
      B.stage = 2
      B.ultimateLaunched = true
      fireBossProjectile('ultimate', mouthPos())
      flareCrystals(false)
      B.mouth = 0
      B.jawTarget = 10
      B.pitchTarget = -20
      B.recoil = 1.2
      sfx('roar', 1, 0.8)
    }
  }
  if (B.stage === 2 && B.t > 14 && !hasLiveUltimate()) enterExhausted()
}

function enterExhausted() {
  if (B.state !== 'pulse') return
  B.state = 'exhausted'
  B.t = 6
  B.pitchTarget = 20
  B.headPitchTarget = 35
  B.jawTarget = 20
  G.coreExposed = true
  G.pulseCountdown = 0
  for (const s of R.stars) setVisible(s, true)
  sfx('roar', 0.8, 0.6)
  banner('HE IS EXHAUSTED!', 'His heart is exposed — one hit finishes him!', 2.5)
  pip('NOW! Throw anything at his heart — one hit will do it!', 4, 4)
}

function updateExhausted(dt: number) {
  B.t -= dt
  if (B.t <= 0) {
    for (const s of R.stars) setVisible(s, false)
    pip('He recovered! He is charging it again — get ready!', 4, 3)
    B.state = 'pulse'
    B.t = 0
    B.stage = 0
  }
}

// ---------------------------------------------------------------- death

function startDying() {
  if (B.state === 'dying' || B.state === 'gone') return
  clearBossProjectiles()
  clearHazards()
  delayed.length = 0
  hideTelegraph()
  hideLane()
  hideCracks()
  flareCrystals(false)
  B.state = 'dying'
  B.t = 0
  B.stage = 0
  G.bossHp = 0
  G.coreExposed = false
  G.pulseCountdown = 0
  for (const s of R.stars) setVisible(s, false)
  if (onVictory) onVictory()
}

// ---------------------------------------------------------------- death: rays of light (Ender-dragon style)
// He rises, trembling; shafts of light burst out of his chest one by one, spinning slowly and
// growing longer and brighter, until he is consumed in a final flare and is gone.
type Ray = { e: Entity; inner: Entity; dir: Quaternion; len: number; w: number; born: number; seed: number }
let rays: Ray[] = []
let rayRoot: Entity | null = null
let raySparks: Entity | null = null
let rayT = -1
const RAY_OUTER = (a: number) => ({
  texture: Material.Texture.Common({ src: 'assets/textures/beam.png' }),
  emissiveTexture: Material.Texture.Common({ src: 'assets/textures/beam.png' }),
  albedoColor: Color4.create(1, 0.82, 0.45, a),
  emissiveColor: Color4.create(1, 0.75, 0.35, 1),
  emissiveIntensity: 4 * a + 0.5,
  transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
})
const RAY_INNER = (a: number) => ({
  texture: Material.Texture.Common({ src: 'assets/textures/beam.png' }),
  emissiveTexture: Material.Texture.Common({ src: 'assets/textures/beam.png' }),
  albedoColor: Color4.create(1, 0.98, 0.9, a),
  emissiveColor: Color4.create(1, 0.95, 0.85, 1),
  emissiveIntensity: 7 * a + 0.5,
  transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
})

function startRays() {
  rayT = 0
  rayRoot = engine.addEntity()
  Transform.create(rayRoot, { position: bossCorePos() })
  // golden motes boiling off his body, drawn upwards
  raySparks = engine.addEntity()
  Transform.create(raySparks, { position: v(B.pos.x, 4, B.pos.z) })
  ParticleSystem.create(raySparks, {
    texture: SPARK_TEX,
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    rate: 90,
    lifetime: 2.5,
    maxParticles: 260,
    initialSize: { start: 0.12, end: 0.3 },
    sizeOverTime: { start: 1, end: 0 },
    initialVelocitySpeed: { start: 1, end: 3.5 },
    gravity: -2.5,
    initialColor: { start: Color4.create(1, 0.95, 0.7, 1), end: Color4.create(1, 0.7, 0.3, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 0.8, 0.4, 0) },
    shape: ParticleSystem.Shape.Box({ size: v(10, 7, 10) })
  })
}

function addRay() {
  if (!rayRoot) return
  // spread over the whole sphere, favouring outward and upward directions
  const yaw = rand(0, 360)
  const pitch = rand(-80, 70)
  const dir = Quaternion.fromEulerDegrees(pitch - 90, yaw, 0) // cylinder axis (+Y) -> this direction
  const holder = spawn({ parent: rayRoot, rot: dir })
  const e = spawn({ parent: holder })
  MeshRenderer.setCylinder(e, 0.5, 0.12)
  Material.setPbrMaterial(e, RAY_OUTER(0.5))
  const inner = spawn({ parent: holder })
  MeshRenderer.setCylinder(inner, 0.5, 0.05)
  Material.setPbrMaterial(inner, RAY_INNER(0.8))
  rays.push({ e, inner, dir, len: rand(22, 45), w: rand(0.5, 1.4), born: rayT, seed: rand(0, 10) })
  sfx('perfect', 0.25, rand(0.5, 0.8))
}

function updateRays(dt: number, climax: number, vanish: number) {
  if (rayT < 0 || !rayRoot) return
  rayT += dt
  const rt = Transform.getMutable(rayRoot)
  rt.position = bossCorePos()
  rt.rotation = Quaternion.fromEulerDegrees(0, rayT * 22, 0)
  for (const r of rays) {
    const age = rayT - r.born
    const grow = 1 - Math.pow(1 - Math.min(1, age / 0.35), 3)
    const flick = 0.75 + 0.25 * Math.sin(rayT * 23 + r.seed * 7) * Math.sin(rayT * 11 + r.seed)
    const len = r.len * grow * (1 + climax * 0.6) * (1 - vanish)
    const w = r.w * flick * (1 + climax * 1.8) * (1 - vanish * 0.7)
    for (const [e, k] of [
      [r.e, 1],
      [r.inner, 0.4]
    ] as [Entity, number][]) {
      const t = Transform.getMutable(e)
      t.position = v(0, len / 2, 0)
      t.scale = v(w * k, Math.max(0.01, len), w * k)
    }
  }
}

function clearRays() {
  if (rayRoot) engine.removeEntityWithChildren(rayRoot)
  if (raySparks) engine.removeEntity(raySparks)
  rayRoot = null
  raySparks = null
  rays = []
  rayT = -1
}

function updateDyingRays(dt: number) {
  B.t += dt
  const t = B.t
  if (B.stage === 0) {
    B.stage = 1
    music(null)
    setClip('death')
    B.pitchTarget = -12 // head thrown back
    B.headPitchTarget = -25
    for (const e of eyeEnts) applyMat(e, M.white)
    finaleSideShot(B.pos, B.yaw, 4.5 * B.scale)
    sfx('roar_big', 1, 0.7) // his last, long roar
    sfx('pulse_charge', 0.9, 0.7)
    startRays()
    nextRay = 0.35
  }
  // rises off the ground and trembles harder and harder
  B.y = Math.min(3.2, t * 0.75)
  B.shake = Math.min(1.6, 0.3 + t * 0.3)
  // rays erupt faster and faster
  if (t < 4.2 && t > nextRay) {
    addRay()
    if (rays.length % 3 === 0) addRay()
    nextRay = t + Math.max(0.07, 0.45 - t * 0.1)
  }
  if (Math.floor(t * 4) !== Math.floor((t - dt) * 4)) lightFlash(bossCorePos(), Color3.create(1, 0.85, 0.55), 30000 + t * 20000, 0.3)
  const climax = Math.max(0, Math.min(1, (t - 4.2) / 0.5))
  const vanish = Math.max(0, Math.min(1, (t - 4.9) / 0.6))
  updateRays(dt, climax, vanish)
  if (B.stage === 1 && t > 4.2) {
    B.stage = 2
    sfx('explosion', 1, 0.75)
    sfx('perfect', 0.9, 0.6)
    G.flashWhite = 0.55
    lightFlash(bossCorePos(), Color3.create(1, 0.92, 0.75), 160000, 1.4)
  }
  // the light tears him apart: he bursts into tumbling chunks of rock that crumble to dust
  if (B.stage === 2 && t > 4.45 && !shattered) {
    shattered = true
    explodeIntoPieces()
  }
  updatePieces(dt)
  if (B.stage === 2 && t > 5.0) {
    B.stage = 3
    for (const r of [30, 44]) fireRing(v(B.pos.x, 0, B.pos.z), r, 1.6, r === 44 ? 0.2 : 0, Color4.create(1, 0.85, 0.5, 1))
    burst(bossCorePos(), 30, M.crystalGold, 14, 0.2, 10, 2)
  }
  if (B.stage === 3 && t > 6.6) {
    clearRays()
    clearPieces()
    B.y = -40
    Transform.getMutable(R.root).position = v(B.pos.x, -40, B.pos.z)
    B.state = 'gone'
    finaleAerial()
    if (onRestore) onRestore()
  }
}
let nextRay = 0
let shattered = false

type Piece = { e: Entity; vel: Vector3; spin: Vector3; rot: Vector3; life: number; age: number; k: number }
let pieces: Piece[] = []
function explodeIntoPieces() {
  // hide the body (the rays stay, then fade)
  if (R.model1) setVisible(R.model1, false)
  if (R.model2) setVisible(R.model2, false)
  const c = bossCorePos()
  burst(c, 26, M.moltenHot, 14, 0.2, 10, 1.6)
  burst(v(B.pos.x, 2, B.pos.z), 20, M.dust, 10, 0.9, 4, 1.8)
  sfx('armour_break', 1, 0.6)
  sfx('shatter', 1, 0.55)
  for (let i = 0; i < 26; i++) {
    // start inside his body volume, burst outwards from the heart
    const local = v(rand(-2.2, 2.2), rand(-1.6, 2.2), rand(-1.5, 3.5))
    const p = pivotToWorld(local)
    const out = Vector3.normalize(Vector3.subtract(p, c))
    const sp = rand(6, 15)
    const k = rand(0.9, 2.2)
    const e = spawn({ pos: p, scale: v(k, k, k), euler: [rand(0, 360), rand(0, 360), rand(0, 360)] })
    if (hasModel('stoneBlock')) model('stoneBlock', e)
    else MeshRenderer.setBox(e)
    if (i % 3 === 0) burningRock(e, false) // some pieces trail fire
    pieces.push({ e, vel: v(out.x * sp, out.y * sp * 0.6 + rand(3, 8), out.z * sp), spin: v(rand(-300, 300), rand(-300, 300), rand(-300, 300)), rot: v(0, 0, 0), life: rand(1.0, 1.8), age: 0, k })
  }
}
function updatePieces(dt: number) {
  for (let i = pieces.length - 1; i >= 0; i--) {
    const p = pieces[i]
    p.age += dt
    p.vel = v(p.vel.x * (1 - dt * 0.4), p.vel.y - 14 * dt, p.vel.z * (1 - dt * 0.4))
    const t = Transform.getMutable(p.e)
    let y = t.position.y + p.vel.y * dt
    if (y < 0.3) {
      y = 0.3
      p.vel = v(p.vel.x * 0.5, Math.abs(p.vel.y) * 0.35, p.vel.z * 0.5)
    }
    t.position = v(t.position.x + p.vel.x * dt, y, t.position.z + p.vel.z * dt)
    p.rot = Vector3.add(p.rot, Vector3.scale(p.spin, dt))
    t.rotation = Quaternion.fromEulerDegrees(p.rot.x, p.rot.y, p.rot.z)
    // crumbles away: shrinks over its last 0.5 s with a puff of dust
    const left = p.life - p.age
    if (left < 0.5) {
      const s = Math.max(0.001, p.k * (left / 0.5))
      t.scale = v(s, s, s)
    }
    if (left <= 0) {
      burst(t.position, 3, M.dust, 2, 0.5, 2, 0.8)
      engine.removeEntityWithChildren(p.e)
      pieces.splice(i, 1)
    }
  }
}
function clearPieces() {
  for (const p of pieces) engine.removeEntityWithChildren(p.e)
  pieces = []
  shattered = false
}

function updateDying(dt: number) {
  if (MODEL) {
    updateDyingRays(dt)
    return
  }
  B.t += dt
  if (B.stage === 0) {
    B.stage = 1
    music(null)
    setClip('death')
    B.pitchTarget = 5
    B.headPitchTarget = 40
    B.jawTarget = 0
    applyMat(R.core, MODEL ? CORE_HOT : M.vCoreHot)
    for (const e of R.eyes) applyMat(e, M.white)
    finaleSideShot(B.pos, B.yaw, 4 * B.scale)
    sfx('roar', 1, 0.6) // a last, dying roar
  }
  if (B.stage === 1 && B.t > 1.2) {
    B.stage = 2
    for (const c of R.cracks) {
      setVisible(c, !MODEL)
      applyMat(c, M.white)
    }
    if (MODEL) B.pitchTarget = 18 // he sags forward as the energy tears him apart
    sfx('armour_crack', 1, 0.6)
  }
  B.shake = Math.min(1.5, B.t * 0.35)
  if (B.stage === 2 && B.t > 2.6) {
    B.stage = 3
    sfx('armour_break', 1, 0.7)
    sfx('explosion', 0.8, 0.6)
    if (MODEL) startShatter()
    for (const o of R.orbit) setVisible(o, false)
    for (let i = 0; i < 8; i++) burst(pivotToWorld(v(rand(-2, 2), rand(0, 3), rand(0, 6))), 2, M.vArmour, 2, 0.6, 3, 2.5)
  }
  if (B.stage === 3 && B.t > 3.8) {
    B.stage = 4
    for (const h of R.horns) setVisible(h, false)
    for (const h of R.hornParts) setVisible(h, false)
    burst(headToWorld(v(0, 2, 0.5)), 14, M.vHornHot, 7, 0.4, 6, 1.6)
    sfx('shatter', 1, 0.7)
  }
  if (B.stage === 4 && B.t > 5) {
    B.stage = 5
    const c = bossCorePos()
    sfx('explosion', 1, 0.8)
    G.flashWhite = 0.45
    flash(c, 22, M.white, 1.1)
    for (const m of [M.crystalCyan, M.crystalPink, M.crystalGold, M.petalPink, M.bloom, M.vHorn]) burst(c, 8, m, 13, 0.5, 12, 2.2)
    shockRing(v(B.pos.x, 0.1, B.pos.z), 2, 70, 2.6, M.bloomRing, 0.8, 1.2)
    B.y = -40
    Transform.getMutable(R.root).position = v(B.pos.x, -40, B.pos.z)
    B.state = 'gone'
    finaleAerial()
    if (onRestore) onRestore()
  }
}

// ---------------------------------------------------------------- public flow

export function bossBeginIntro(skip: boolean) {
  resetBoss()
  B.state = 'intro'
  B.t = skip ? 1.6 : 0
  B.y = skip ? 0 : -20
  B.yaw = yawTo(INTRO_POS, P(32, 8))
}

export function resetBoss() {
  delayed.length = 0 // (attack hints stay learnt across retries)
  Object.assign(B, {
    freeze: 0,
    downUntil: 0,
    comboUsed: false,
    state: 'hidden',
    pos: v(INTRO_POS.x, 0, INTRO_POS.z),
    y: -14,
    yaw: 180,
    scale: BASE_SCALE,
    scaleTarget: BASE_SCALE,
    pitch: 0,
    pitchTarget: 0,
    headPitch: 0,
    headPitchTarget: 0,
    jaw: 0,
    jawTarget: 0,
    mouth: 0,
    hornScale: 1,
    plates: [2, 2],
    attack: null,
    last: null,
    attacksDone: 0,
    attacksSinceMove: 0,
    sinceCannon: 0,
    firstAttack: true,
    recoil: 0,
    stagger: 0,
    shake: 0,
    walking: false,
    stunned: false,
    tailLift: 0,
    clip: ''
  })
  G.phase = 1
  G.bossHp = CFG.bossMaxHp
  G.armour = 4
  G.coreExposed = false
  G.pulseCountdown = 0
  G.bossLabel = 'VORAX — THE WORLD DEVOURER'
  for (const p of R.bodyParts) applyMat(p, M.vBody)
  for (let i = 0; i < 2; i++) {
    // on the model the armour is part of his rock body: the placeholder panels stay hidden
    setVisible(R.plates[i], !MODEL)
    setVisible(R.plateTrim[i], !MODEL)
    applyMat(R.plates[i], MODEL ? PLATE_M : M.vArmour)
  }
  for (const c of R.cracks) {
    setVisible(c, false)
    applyMat(c, M.vCrack)
  }
  for (const s of R.spikes) setVisible(s, false)
  for (const s of R.stars) setVisible(s, false)
  const showPrims = !R.model1
  for (const h of R.horns) setVisible(h, true)
  for (const h of R.hornParts) {
    setVisible(h, showPrims)
    applyMat(h, M.vHorn)
  }
  resetShatter()
  clearRays()
  clearPieces()
  if (R.model1) setVisible(R.model1, true)
  if (R.model2) setVisible(R.model2, false)
  for (const o of R.orbit) setVisible(o, !MODEL)
  for (const e of R.eyes) applyMat(e, M.vEye)
  for (const e of eyeEnts) applyMat(e, EYE_RED)
  applyMat(R.core, MODEL ? CORE_GOLD : M.vCore)
  hideTelegraph()
  hideLane()
  hideCracks()
  setCorruptionRate(0)
  Transform.getMutable(R.root).position = v(B.pos.x, B.y, B.pos.z)
}

function updateIntro(dt: number) {
  B.t += dt
  if (B.t < 2.2) {
    B.y = Math.min(0, -20 + (B.t / 2.2) * 20)
    B.shake = 0.6
    if (Math.random() < dt * 12) burst(v(B.pos.x + rand(-5, 5), 0.3, B.pos.z + rand(-5, 5)), 2, M.rock, 6, 0.5, 8)
    if (B.t < dt * 1.5) {
      sfx('roar_big')
      sfx('slam', 0.8, 0.7)
      setClip('roar')
    }
    return
  }
  B.y = 0
  if (B.pitchTarget === 0 && B.t < 2.4) {
    B.pitchTarget = -32
    B.headPitchTarget = -20
    B.jawTarget = 30
    B.yaw = yawTo(B.pos, PILLAR_POS)
  }
  if (B.t > 3.1 && B.pitchTarget < 0) {
    B.pitchTarget = 8
    B.jawTarget = 0
    sfx('slam')
    B.shake = 1
    crushAround(PILLAR_POS, 1.5)
    shockRing(v(PILLAR_POS.x, 0, PILLAR_POS.z), 1, 8, 0.6, M.shock, 0.4, 0.6)
    crystalEruption(v(PILLAR_POS.x, 0, PILLAR_POS.z), 6, 3, { warn: 0.1, height: 2.2, drops: 1 })
  }
  if (B.t > 3.8) {
    B.pitchTarget = 0
    B.headPitchTarget = 0
    B.state = 'idle'
    B.t = 0.6
    setClip('idle')
  }
}

export function bossSystem(dt: number) {
  if (!R) return
  if (B.state === 'hidden' || B.state === 'gone') {
    hidePresence()
    return
  }
  if (B.freeze > 0) {
    B.freeze -= dt
    return
  }
  const pt = Transform.getOrNull(engine.PlayerEntity)
  if (G.mode === 'fight') updateDelayed(dt)
  if (G.mode === 'fight' || B.state === 'dying') {
    switch (B.state) {
      case 'intro':
        updateIntro(dt)
        break
      case 'idle': {
        if (B.downUntil > 0) {
          if (G.now < B.downUntil) break
          // gets back up with a roar
          B.downUntil = 0
          B.stunned = false
          for (const s of R.stars) setVisible(s, false)
          B.pitchTarget = 0
          B.headPitchTarget = 0
          B.jawTarget = 0
          B.t = 0.6
          sfx('roar', 1, 0.95)
          setClip('roar')
        }
        if (pt) faceToward(pt.position, dt, 120)
        B.t -= dt
        if (B.t <= 0) {
          if (B.attacksSinceMove >= 2) {
            B.moveTo = pickWaypoint()
            B.state = 'move'
            sfx('roar', 0.5, 1.15)
          } else {
            B.state = 'attack'
            beginAttack(chooseAttack())
          }
        }
        break
      }
      case 'move':
        updateMove(dt)
        break
      case 'attack':
        updateAttack(dt)
        break
      case 'transition':
        updateTransition(dt)
        break
      case 'pulse':
        updatePulse(dt)
        break
      case 'exhausted':
        updateExhausted(dt)
        break
      case 'dying':
        updateDying(dt)
        break
    }
  }
  animate(dt)
}

// ---------------------------------------------------------------- animation

function animate(dt: number) {
  if (B.state === 'gone') return
  B.pitch = smooth(B.pitch, B.pitchTarget, B.attack === 'slam' && B.sub === 'act' ? 22 : 5, dt)
  B.headPitch = smooth(B.headPitch, B.headPitchTarget, 5, dt)
  B.jaw = smooth(B.jaw, B.jawTarget, 8, dt)
  B.scale = smooth(B.scale, B.scaleTarget, 2, dt)
  B.recoil = Math.max(0, B.recoil - dt * 3)
  B.stagger = Math.max(0, B.stagger - dt * 1.6)
  B.shake = Math.max(0, B.shake - dt * 1.5)
  const breathe = Math.sin(G.now * 1.6) * 1.5
  if (B.walking) B.legPhase += dt * (B.attack === 'charge' ? 14 : 7)
  const legSwing = B.walking ? Math.sin(B.legPhase) * 22 : 0
  if (B.walking && B.attack !== 'charge' && Math.sin(B.legPhase) * Math.sin(B.legPhase - dt * 7) < 0) {
    sfx('stomp', 0.8, rand(0.85, 1.05))
    const feet = frontFeet()
    const f = feet[Math.sin(B.legPhase) > 0 ? 0 : 1]
    burst(v(f.x, 0.2, f.z), 4, M.dust, 3, 0.4, 2, 0.7)
    B.shake = Math.max(B.shake, 0.15)
  }
  const pawing = B.attack === 'charge' && B.sub === 'warn' ? Math.sin(B.paw) * 28 : 0
  const root = Transform.getMutable(R.root)
  root.position = rootPos()
  root.rotation = yawQ()
  root.scale = v(B.scale, B.scale, B.scale)
  updatePresence()
  if (MODEL && shatterT < 0) animateRig(dt)
  updateShatter(dt)
  const sway = B.walking ? Math.sin(B.legPhase) * 2.2 : 0
  Transform.getMutable(R.pivot).rotation = Quaternion.fromEulerDegrees(B.pitch + B.recoil * -8 + B.stagger * 12 + breathe * 0.4, 0, Math.sin(G.now * 30) * B.stagger * 3 + sway)
  // the primitive stand-in skeleton is hidden when the real model is loaded: don't pose it
  if (!MODEL) {
  Transform.getMutable(R.head).rotation = Quaternion.fromEulerDegrees(B.headPitch + breathe - B.stagger * 15, Math.sin(G.now * 0.7) * 6, 0)
  Transform.getMutable(R.jaw).rotation = Quaternion.fromEulerDegrees(B.jaw + B.stagger * 20, 0, 0)
  Transform.getMutable(R.frontLegs[0]).rotation = Quaternion.fromEulerDegrees(legSwing - B.pitch * 0.6 + pawing, 0, 0)
  Transform.getMutable(R.frontLegs[1]).rotation = Quaternion.fromEulerDegrees(-legSwing - B.pitch * 0.6, 0, 0)
  Transform.getMutable(R.backLegs[0]).rotation = Quaternion.fromEulerDegrees(-legSwing * 0.8, 0, 0)
  Transform.getMutable(R.backLegs[1]).rotation = Quaternion.fromEulerDegrees(legSwing * 0.8, 0, 0)
  const lash = B.attack === 'charge' && B.sub === 'warn' ? 20 : B.state === 'pulse' ? 14 : 9
  for (let i = 0; i < R.tail.length; i++) {
    const sway = Math.sin(G.now * (lash > 9 ? 5 : 1.8) - i * 0.6) * lash
    Transform.getMutable(R.tail[i]).rotation = Quaternion.fromEulerDegrees(i === 0 ? -6 : -1.5, sway, 0)
  }
  const m = Math.max(0.001, B.mouth)
  Transform.getMutable(R.mouthGlow).scale = v(m, m, m)
  for (const h of R.horns) Transform.getMutable(h).scale = v(B.hornScale, B.hornScale, B.hornScale)
  }
  const orbitOn = !MODEL || (G.phase === 2 && B.state !== 'dying')
  for (let i = 0; orbitOn && i < R.orbit.length; i++) {
    // a churning storm of burning rock: two tilted orbits, breathing radius, tumbling
    const dir = i % 2 ? 1 : -1
    const a = G.now * (0.9 + (i % 3) * 0.25) * dir + (i * Math.PI * 2) / R.orbit.length
    const rr = GEO.orbit.r * (1 + 0.25 * Math.sin(G.now * 1.7 + i * 1.3))
    const tilt = (i % 2 ? 0.45 : -0.35) * Math.sin(a)
    const tr = Transform.getMutable(R.orbit[i])
    tr.position = v(Math.cos(a) * rr, GEO.orbit.y + tilt * rr + Math.sin(G.now * 2.6 + i) * 0.35, GEO.orbit.z + Math.sin(a) * rr)
    tr.rotation = Quaternion.fromEulerDegrees(G.now * (90 + i * 25), G.now * (120 - i * 15), G.now * 70)
  }
  const cs = 2.2 * (1 + Math.sin(G.now * (G.coreExposed ? 8 : 3)) * (G.coreExposed ? 0.12 : 0.05))
  if (!MODEL) Transform.getMutable(R.core).scale = v(cs, cs, cs)
  if (B.stunned || B.state === 'exhausted') {
    for (let i = 0; i < R.stars.length; i++) {
      const a = G.now * 4 + (i * Math.PI * 2) / 3
      Transform.getMutable(R.stars[i]).position = v(Math.cos(a) * 1.3, GEO.starY, 0.5 + Math.sin(a) * 1.3)
    }
  }
  if (telegraphOn) {
    const tr = Transform.getMutable(telegraph)
    tr.position = v(telegraphAt.x, groundHeight(telegraphAt.x, telegraphAt.z) + 0.07, telegraphAt.z)
    const s = telegraphR * 2
    tr.scale = v(s, 0.05 + Math.abs(Math.sin(G.now * 10)) * 0.05, s)
  }
}

// ---------------------------------------------------------------- telegraphs

let telegraphOn = false
let telegraphAt = v(0, 0, 0)
let telegraphR = 1
let laneFrom = v(0, 0, 0)
let laneTo = v(0, 0, 0)

function showTelegraph(at: Vector3, r: number) {
  telegraphOn = true
  telegraphAt = v(at.x, 0, at.z)
  telegraphR = r
  setVisible(telegraph, true)
}
function hideTelegraph() {
  telegraphOn = false
  setVisible(telegraph, false)
}
function showLane(from: Vector3, to: Vector3) {
  laneFrom = v(from.x, 0, from.z)
  laneTo = v(to.x, 0, to.z)
  const tr = Transform.getMutable(lane)
  tr.position = v((from.x + to.x) / 2, 0.08, (from.z + to.z) / 2)
  tr.rotation = Quaternion.fromEulerDegrees(0, yawTo(from, to), 0)
  tr.scale = v(7 * B.scale, 0.06, hdist(from, to) + 6)
  setVisible(lane, true)
  for (const c of chevrons) setVisible(c, true)
}
/** Arrow chevrons that race along the charge lane, faster as the charge nears. */
function updateChevrons(progress: number) {
  const yaw = yawTo(laneFrom, laneTo)
  const len = hdist(laneFrom, laneTo)
  for (let i = 0; i < chevrons.length; i++) {
    const pair = Math.floor(i / 2)
    const side = i % 2 === 0 ? -1 : 1
    const k = (pair / 3 + G.now * (0.6 + progress * 1.6)) % 1
    const along = 3 + k * Math.max(1, len - 3)
    const f = forwardFromYaw(yaw)
    const r = forwardFromYaw(yaw + 90)
    const t = Transform.getMutable(chevrons[i])
    t.position = v(laneFrom.x + f.x * along + r.x * side * 0.9, 0.1, laneFrom.z + f.z * along + r.z * side * 0.9)
    t.rotation = Quaternion.fromEulerDegrees(0, yaw + side * -40, 0)
    t.scale = v(0.45, 0.06, 2.4)
  }
}
function hideLane() {
  setVisible(lane, false)
  for (const c of chevrons) setVisible(c, false)
}

export function bossUsesModel() {
  return hasModel('vorax')
}
