// Moki's powers on the player's own avatar: three forms, gauntlets, Pip and all player input.
import {
  engine,
  Entity,
  Transform,
  AvatarAttach,
  AvatarModifierArea,
  Material,
  MaterialTransparencyMode,
  Animator,
  Billboard,
  BillboardMode,
  MeshRenderer,
  AvatarModifierType,
  AvatarAnchorPointType,
  inputSystem,
  InputAction,
  PointerEventType,
  PointerLock,
  ParticleSystem, PBParticleSystem_BlendMode,
  Physics,
  KnockbackFalloff
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { isMobile } from '@dcl/sdk/platform'
import { M, MatDef, mat, applyMat, spawn, setVisible, v, smooth, groundHeight, SPARK_TEX } from './util'
import { G, CFG, Form, pip, isAirborne } from './state'
import { lightFlash } from './atmosphere'
import { burst, disc, flash, popup, shockRing, crater, impactBurst } from './effects'
import { sfx } from './audio'
import { smashAt, spawnPickup } from './destructibles'
import { model, hasModel } from './assets'
import { nearestFragment, takeFragment, throwCarried, fireDischarge, spawnFragment } from './combat'
import { purify } from './corruption'
import { bossSmash, bossGroundPound } from './boss'

const FORMS: Form[] = ['titan', 'volt']
const FORM_MAT: Record<Form, [MatDef, MatDef]> = {
  titan: [M.titan, M.titanDark],
  volt: [M.volt, M.voltDark]
}

let gauntletL: Entity[] = []
let gauntletR: Entity[] = []
let heart: Entity
let aura: Entity
let field: Entity
let shellA: Entity
let shellB: Entity
let shieldSparks: Entity
let shieldShown = false
let shieldMode = 0
let lastPop = -1
let shoulderStones: Entity[] = []
let pipRoot: Entity
let pipTail: Entity[] = []
let pipPos = v(32, 2, 6)
const pipTrail: Vector3[] = []

let fieldAge = 99 // seconds since the Volt field was raised
let holdStart = -1
let transformT = 0
let lastNothingHint = -10

export function voltFieldActive() {
  return fieldAge < CFG.parryDuration
}
export function voltFieldAge() {
  return fieldAge
}
export function markFormUsed(f: Form) {
  G.stats.formsUsed[f] = true
}

type Hand = { root: Entity; pop: Entity; titan: Entity | null; volt: Entity | null; prim: Entity[]; fx: Entity }
const hands: Hand[] = []

/** One gauntlet per hand: the supplied Titan/Volt GLBs (left hand mirrored by rotation). */
// ---------------------------------------------------------------- Moki (the hero model replaces the avatar)
// Moki is five rigid parts (body, two arms, two legs) pivoting at the shoulders and hips.
// Note: the glTF loader mirrors X, so the model's "L" parts appear on Decentraland's +X side.
const MS = 5.3 // model scale
const HIP_Y = 0.85 // the model's origin sits this high above the feet
let mokiRig: Entity | null = null // follows the player (yaw only)
let mokiBody: Entity | null = null // bobs and leans
// joints, indexed like `hands`: 0 = Decentraland -X side, 1 = +X side
const arms: Entity[] = []
const legs: Entity[] = []
let lastPos: Vector3 | null = null
let walkPhase = 0
let moveAmt = 0
let punchT = 0
let punchSide = 1
let landT = 0
let wasAir = false
let wasAirSnd = false
let lastStepSign = 0

function animateVictory(t: number) {
  if (!mokiBody) return
  // 0-1.1 s leap and spin, then bouncing fist pumps
  const leap = t < 1.1 ? Math.sin((t / 1.1) * Math.PI) * 0.9 : Math.abs(Math.sin((t - 1.1) * 6)) * 0.18
  const spin = t < 1.1 ? (t / 1.1) * 360 : 0
  const tb = Transform.getMutable(mokiBody)
  tb.position = v(0, leap, 0)
  tb.rotation = Quaternion.fromEulerDegrees(-6, spin, 0)
  tb.scale = v(1, 1, 1)
  if (mokiRigs.length) {
    setMokiWeights(t < 1.1 ? 'raise' : 'cheer', 1, 1)
    return
  }
  const pump = t < 1.1 ? 0 : Math.sin((t - 1.1) * 12)
  for (let i = 0; i < arms.length; i++) {
    const up = t < 1.1 ? -165 : i === (Math.floor((t - 1.1) * 1.9) % 2) ? -150 - pump * 25 : -40
    Transform.getMutable(arms[i]).rotation = Quaternion.fromEulerDegrees(up, 0, (i ? 1 : -1) * 18)
  }
  for (let i = 0; i < legs.length; i++) Transform.getMutable(legs[i]).rotation = Quaternion.fromEulerDegrees(t < 1.1 ? (i ? -25 : 15) : Math.sin((t - 1.1) * 12 + i * Math.PI) * 10, 0, 0)
}

function joint(parent: Entity, gx: number, gy: number, key: 'mokiArmL' | 'mokiArmR' | 'mokiLegL' | 'mokiLegR'): Entity {
  const j = spawn({ parent, pos: v(-gx * MS, HIP_Y + gy * MS, 0) })
  model(key, j)
  return j
}

const MOKI_CLIPS = ['idle', 'walk', 'punchL', 'punchR', 'jump', 'cheer', 'raise', 'jabL', 'jabR']
const ONE_SHOT = ['jabL', 'jabR']
let jabStart = -1 // clip index to restart this frame
let jabT = 9
let jabClip = 'jabR'
let punchFxAt = -1
let mokiRigs: Entity[] = [] // [titan, volt] skinned models
const mokiW: number[] = MOKI_CLIPS.map((c) => (c === 'idle' ? 1 : 0))
let jumpAmt = 0

function buildMoki(): boolean {
  if (!hasModel('mokiTitanRig')) return false
  // hide the native avatar (and nametag) everywhere in the scene; Moki takes its place
  const area = engine.addEntity()
  Transform.create(area, { position: v(48, 30, 48), scale: v(96, 60, 96) })
  AvatarModifierArea.create(area, { area: v(96, 60, 96), modifiers: [AvatarModifierType.AMT_HIDE_AVATARS], excludeIds: [] })
  mokiRig = spawn({ parent: engine.PlayerEntity })
  mokiBody = spawn({ parent: mokiRig })
  // one skinned Moki per gauntlet pair: limbs bend at the joints, gauntlets ride on the fists
  for (const key of ['mokiTitanRig', 'mokiVoltRig'] as const) {
    const m = model(key, mokiBody)
    if (!m) continue
    Animator.createOrReplace(m, { states: MOKI_CLIPS.map((clip) => ({ clip, playing: !ONE_SHOT.includes(clip), loop: !ONE_SHOT.includes(clip), weight: clip === 'idle' ? 1 : 0, speed: 1, shouldReset: false })) })
    mokiRigs.push(m)
  }
  if (mokiRigs[1]) setVisible(mokiRigs[1], false)
  return true
}

/** Where a gauntlet sits on Moki's fist, relative to the shoulder joint. */
function mokiFist(side: number): Vector3 {
  return v((side ? 1 : -1) * 0.017 * MS, -0.11 * MS, 0.03 * MS)
}

function overlay(i: number, k: number) {
  if (k <= 0) return
  for (let j = 0; j < mokiW.length; j++) mokiW[j] *= 1 - k
  mokiW[i] += k
}
const sentW: number[] = []
let sentSpeed = -1
function pushMokiWeights(walkSpeed: number) {
  let changed = jabStart >= 0 || Math.abs(walkSpeed - sentSpeed) > 0.05
  for (let i = 0; i < mokiW.length; i++) if (Math.abs((sentW[i] ?? -1) - mokiW[i]) > 0.02) changed = true
  if (!changed) return
  for (let i = 0; i < mokiW.length; i++) sentW[i] = mokiW[i]
  sentSpeed = walkSpeed
  const visible = mokiRigs.length === 2 ? [mokiRigs[G.form === 'volt' ? 1 : 0]] : mokiRigs
  for (const m of visible) {
    const a = Animator.getMutableOrNull(m)
    if (!a) continue
    for (let i = 0; i < a.states.length && i < mokiW.length; i++) {
      a.states[i].weight = mokiW[i]
      if (ONE_SHOT.includes(MOKI_CLIPS[i])) {
        a.states[i].shouldReset = i === jabStart
        if (i === jabStart) a.states[i].playing = true
      }
      if (MOKI_CLIPS[i] === 'walk') a.states[i].speed = Math.max(0.3, walkSpeed)
    }
  }
}
function setMokiWeights(clip: string, k: number, speed: number) {
  jabT = 9
  for (let i = 0; i < mokiW.length; i++) mokiW[i] = MOKI_CLIPS[i] === clip ? k : 0
  pushMokiWeights(speed)
}

let victoryT = -1
/** Victory emote: a leap with both fists in the air, a spin, then fist pumps. */
export function mokiVictory() {
  victoryT = 0
  sfx('moki_cheer')
}

function mokiPunch() {
  punchT = 1
  punchSide = 1 - punchSide
  // side 0 is Decentraland's -X fist = the model's +X ("R") arm
  jabClip = punchSide === 0 ? 'jabR' : 'jabL'
  jabStart = MOKI_CLIPS.indexOf(jabClip)
  jabT = 0
  punchFxAt = G.now + 0.12 // when the fist snaps out
}

/** Where Moki's punching fist is in the world, and which way it is going. */
function fistWorld(): { pos: Vector3; dir: Vector3 } {
  const t = Transform.get(engine.PlayerEntity)
  const dir = Vector3.rotate(Vector3.Forward(), t.rotation)
  const right = Vector3.rotate(Vector3.Right(), t.rotation)
  const side = punchSide === 0 ? -0.3 : 0.3
  return { pos: v(t.position.x + dir.x * 1.2 + right.x * side, t.position.y + 1.05, t.position.z + dir.z * 1.2 + right.z * side), dir }
}

/** The punch lands in the air: a ring of force bursts off the fist with sparks and a flash. */
function punchFx() {
  const { pos, dir } = fistWorld()
  const volt = G.form === 'volt'
  impactBurst(pos, dir, 1.3, volt ? Color4.create(0.4, 0.9, 1, 1) : Color4.create(1, 0.72, 0.3, 1), volt ? M.voltPerfect : M.crystalGold)
  lightFlash(pos, volt ? Color3.create(0.4, 0.85, 1) : Color3.create(1, 0.7, 0.35), 14000, 0.18)
}

function animateMoki(dt: number) {
  if (!mokiBody) return
  const p = Transform.get(engine.PlayerEntity).position
  let speed = 0
  if (lastPos && dt > 0) speed = Math.hypot(p.x - lastPos.x, p.z - lastPos.z) / dt
  lastPos = v(p.x, p.y, p.z)
  if (speed > 30) speed = 0 // teleport
  moveAmt = smooth(moveAmt, Math.min(1, speed / 5), 10, dt)
  walkPhase += dt * (2 + speed * 1.7)
  const air = isAirborne()
  if (wasAir && !air) landT = 1
  wasAir = air
  landT = Math.max(0, landT - dt * 5)
  punchT = Math.max(0, punchT - dt * 3.2)
  const s = Math.sin(walkPhase)
  const bob = Math.abs(Math.cos(walkPhase)) * 0.07 * moveAmt
  const punch = Math.sin(Math.min(1, punchT * 1.4) * Math.PI)
  if (victoryT >= 0) {
    victoryT += dt
    if (victoryT > 5) victoryT = -1
    else {
      animateVictory(victoryT)
      return
    }
  }
  // footsteps: a stony thud each time a foot lands
  if (moveAmt > 0.3 && !air && Math.sign(Math.sin(walkPhase)) !== lastStepSign) {
    lastStepSign = Math.sign(Math.sin(walkPhase))
    sfx('moki_step', 0.35 + moveAmt * 0.25, 0.9 + Math.random() * 0.2)
  }
  if (air && !wasAirSnd) sfx('moki_jump', 0.6)
  wasAirSnd = air
  const tb = Transform.getMutable(mokiBody)
  // the whole body drives into the punch: a lunge forward and a twist of the shoulders
  tb.position = v(0, bob - landT * 0.1, punch * 0.28)
  tb.rotation = Quaternion.fromEulerDegrees(moveAmt * 7 + punch * 10 + (air ? -4 : 0), punch * (punchSide ? -22 : 22), s * 3 * moveAmt)
  tb.scale = v(1 + landT * 0.05, 1 - landT * 0.1, 1 + landT * 0.05)
  if (mokiRigs.length) {
    // blend the baked clips: idle <-> walk by speed, then jump and punch overlays
    jumpAmt = smooth(jumpAmt, air ? 1 : 0, 14, dt)
    for (let i = 0; i < MOKI_CLIPS.length; i++) mokiW[i] = 0
    mokiW[0] = 1 - moveAmt
    mokiW[1] = moveAmt
    overlay(MOKI_CLIPS.indexOf('jump'), jumpAmt * 0.85)
    if (jabT < 0.5) {
      jabT += dt
      const k = jabT < 0.04 ? jabT / 0.04 : jabT < 0.32 ? 1 : Math.max(0, 1 - (jabT - 0.32) / 0.15)
      overlay(MOKI_CLIPS.indexOf(jabClip), k)
    }
    if (punchFxAt > 0 && G.now >= punchFxAt) {
      punchFxAt = -1
      punchFx()
    }
    pushMokiWeights((2 + speed * 1.7) / ((2 * Math.PI) / 0.6))
    jabStart = -1
    return
  }
  const stride = 48 * moveAmt
  for (let i = 0; i < legs.length; i++) {
    const swing = (i ? -1 : 1) * s * stride
    const tuck = air ? (i ? -40 : 25) : 0
    Transform.getMutable(legs[i]).rotation = Quaternion.fromEulerDegrees(swing + tuck, 0, 0)
  }
  for (let i = 0; i < arms.length; i++) {
    let pitch = (i ? 1 : -1) * s * 45 * moveAmt + (air ? -45 : 0)
    let roll = (i ? 1 : -1) * (6 + (air ? 20 : 0))
    if (i === punchSide && punchT > 0) {
      pitch = -95 * punch + pitch * (1 - punch)
      roll *= 1 - punch
    }
    Transform.getMutable(arms[i]).rotation = Quaternion.fromEulerDegrees(pitch, 0, roll)
  }
}

function gauntlet(anchor: AvatarAnchorPointType, left: boolean): Entity[] {
  const root = engine.addEntity()
  if (mokiRigs.length) Transform.create(root, { parent: mokiBody!, position: v(left ? -0.45 : 0.45, 0.6, 0.16) })
  else if (mokiBody) Transform.create(root, { parent: arms[left ? 0 : 1], position: mokiFist(left ? 0 : 1) })
  else {
    Transform.create(root, {})
    AvatarAttach.create(root, { anchorPointId: anchor })
  }
  // 'pop' is scaled for the transformation flash; models sit inside it
  const pop = spawn({ parent: root, rot: Quaternion.fromEulerDegrees(0, left ? 180 : 0, 0) })
  const titan = mokiRigs.length ? null : model('gauntletTitan', pop)
  const volt = mokiRigs.length ? null : model('gauntletVolt', pop)
  const prim: Entity[] = []
  if (!mokiRigs.length && (!titan || !volt)) {
    prim.push(spawn({ shape: 'sphere', parent: pop, scale: 0.2, m: M.titan }))
    prim.push(spawn({ shape: 'sphere', parent: pop, pos: v(0, -0.03, 0), scale: v(0.16, 0.1, 0.16), m: M.titanDark }))
  }
  // power aura on each fist: embers for Titan, cyan sparks for Volt (recoloured in applyForm)
  const fx = spawn({ parent: root })
  hands.push({ root, pop, titan, volt, prim, fx })
  return prim
}

export function buildPlayerVisuals() {
  buildMoki()
  gauntletL = gauntlet(AvatarAnchorPointType.AAPT_LEFT_HAND, true)
  gauntletR = gauntlet(AvatarAnchorPointType.AAPT_RIGHT_HAND, false)
  heart = spawn({ shape: 'box', parent: engine.PlayerEntity, pos: v(0, 1.3, 0.22), scale: v(0.12, 0.12, 0.12), euler: [45, 0, 45], m: M.crystalCyan })
  aura = spawn({ shape: 'cyl', parent: engine.PlayerEntity, pos: v(0, 0.05, 0), scale: v(1.6, 0.03, 1.6), m: M.titanRing })
  setVisible(aura, false) // the flat disc read as clutter; the fists carry the form colour now
  if (mokiRigs.length) setVisible(heart, false) // a floating cube on Moki's chest: not wanted
  // Volt energy shield: two shells of crackling lightning (no solid ball) plus sparks on the surface
  field = spawn({ parent: engine.PlayerEntity, pos: v(0, 1.0, 0) })
  shellA = spawn({ parent: field })
  MeshRenderer.setSphere(shellA)
  shellB = spawn({ parent: field })
  MeshRenderer.setSphere(shellB)
  shieldSparks = spawn({ parent: field })
  ParticleSystem.create(shieldSparks, {
    active: false,
    texture: SPARK_TEX,
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    rate: 70,
    lifetime: 0.28,
    maxParticles: 40,
    initialSize: { start: 0.07, end: 0.16 },
    sizeOverTime: { start: 1, end: 0 },
    initialVelocitySpeed: { start: 0.2, end: 0.8 },
    gravity: 0,
    initialColor: { start: Color4.create(0.85, 1, 1, 1), end: Color4.create(0.35, 0.85, 1, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    shape: ParticleSystem.Shape.Sphere({ radius: 1.55 })
  })
  setVisible(field, false)
  // Pip
  // Pip: a tiny hovering golden spirit (about 0.22 m) — no face, just light
  pipRoot = spawn({ pos: pipPos, scale: 0.5 })
  spawn({ shape: 'sphere', parent: pipRoot, scale: 0.3, m: M.pip })
  spawn({ shape: 'sphere', parent: pipRoot, scale: 0.44, m: M.trailGold })
  for (let i = 0; i < 3; i++) pipTail.push(spawn({ shape: 'sphere', pos: pipPos, scale: 0.08 - i * 0.02, m: M.pip }))
  ParticleSystem.create(pipRoot, {
    texture: SPARK_TEX,
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,

    rate: 10,
    lifetime: 0.8,
    maxParticles: 16,
    initialSize: { start: 0.05, end: 0.12 },
    initialVelocitySpeed: { start: 0.1, end: 0.4 },
    colorOverTime: { start: Color4.create(1, 0.9, 0.4, 1), end: Color4.create(1, 0.6, 0.2, 0) },
    shape: ParticleSystem.Shape.Sphere({ radius: 0.2 })
  })
  applyForm('titan', true)
}

function applyForm(f: Form, silent = false) {
  G.form = f
  const [a, b] = FORM_MAT[f]
  for (const g of [gauntletL, gauntletR]) {
    if (g[0]) applyMat(g[0], a)
    if (g[1]) applyMat(g[1], b)
  }
  for (const h of hands) {
    if (h.titan) setVisible(h.titan, f === 'titan')
    if (h.volt) setVisible(h.volt, f === 'volt')
  }
  sentSpeed = -1
  sentW.length = 0
  if (mokiRigs.length === 2) {
    setVisible(mokiRigs[0], f === 'titan')
    setVisible(mokiRigs[1], f === 'volt')
    // the hidden copy stops animating (no skinning work for a model nobody sees)
    for (let r = 0; r < 2; r++) {
      const a = Animator.getMutableOrNull(mokiRigs[r])
      if (!a) continue
      const on = (r === 0) === (f === 'titan')
      for (const st of a.states) if (!ONE_SHOT.includes(st.clip)) st.playing = on
    }
  }
  for (const h of hands) handFx(h.fx, f)
  applyMat(heart, f === 'titan' ? M.titan : M.volt)
  applyMat(aura, f === 'titan' ? M.titanRing : M.voltField)
  for (const s of shoulderStones) applyMat(s, f === 'titan' ? M.titanDark : M.voltDark)
  if (!silent) {
    transformT = 0.25
    const pt = Transform.get(engine.PlayerEntity)
    const c = v(pt.position.x, pt.position.y + 1, pt.position.z)
    flash(c, 2.6, a, 0.25)
    burst(c, 8, a, 4, 0.18, 4, 0.7)
    sfx(f === 'titan' ? 'transform_titan' : 'transform_volt')
    popup(v(c.x, c.y + 1.6, c.z), f.toUpperCase(), f === 'titan' ? Color4.fromHexString('#FFB060') : Color4.fromHexString('#7FD0FF'), 3, 0.8)
    shockRing(v(c.x, groundHeight(c.x, c.z), c.z), 0.3, 2.4, 0.3, f === 'titan' ? M.titanRing : M.voltField, 0.25, 0.6)
  }
}

function handFx(e: Entity, f: Form, boost = 1) {
  const titan = f === 'titan'
  ParticleSystem.createOrReplace(e, {
    texture: SPARK_TEX,
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    rate: (titan ? 34 : 28) * boost,
    lifetime: titan ? 0.55 : 0.35,
    maxParticles: 60,
    initialSize: { start: 0.1, end: 0.2 },
    sizeOverTime: { start: 1, end: 0.1 },
    initialVelocitySpeed: { start: 0.3, end: titan ? 0.9 : 1.6 },
    gravity: titan ? -0.8 : 0,
    initialColor: titan ? { start: Color4.create(1, 0.75, 0.25, 1), end: Color4.create(1, 0.35, 0.05, 1) } : { start: Color4.create(0.6, 0.95, 1, 1), end: Color4.create(0.2, 0.6, 1, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    shape: ParticleSystem.Shape.Sphere({ radius: 0.13 })
  })
}

export function resetPlayer() {
  G.hearts = CFG.maxHearts
  G.energy = 0
  G.carry = null
  G.invuln = 0
  G.formCd = 0
  G.smashCd = 0
  G.parryCd = 0
  fieldAge = 99
  holdStart = -1
  eHold = -1
  poundAt = -1
  applyForm('titan', true)
}

/** Damage the player by one heart (respects immunity). */
export function hurtPlayer(reason: string, from?: Vector3) {
  if (G.mode !== 'fight' || G.invuln > 0) return
  G.hearts = Math.max(0, G.hearts - 1)
  G.invuln = CFG.immunity
  G.hurtFlash = 0.5
  G.hitsTaken.push(G.now)
  sfx('hurt')
  sfx('moki_hurt', 0.9, 0.97 + Math.random() * 0.06)
  const pt = Transform.get(engine.PlayerEntity)
  burst(v(pt.position.x, pt.position.y + 1, pt.position.z), 6, M.heartfruit, 4, 0.2, 4, 0.8)
  if (from && reason !== 'corruption') {
    try {
      Physics.applyKnockbackToPlayer(v(from.x, pt.position.y - 0.5, from.z), 14, 40, KnockbackFalloff.CONSTANT)
    } catch (_e) {
      // knockback is cosmetic; ignore clients without physics support
    }
  }
  if (reason === 'corruption') pip('The corruption burns! Step off it — or become Volt and release a discharge to purify it!', 2, 3.5)
  else if (G.hearts === 2) pip('Careful, Moki! Smash an energy container for a Heartfruit!', 2, 3)
}

function releaseE() {
  if (!G.carry || eHold < 0) return
  const held = G.now - eHold
  eHold = -1
  throwCarried(held >= 0.6)
  mokiPunch()
  if (held >= 0.6) for (const h of hands) handFx(h.fx, G.form)
}

function selectForm(f: Form) {
  if (G.form === f || G.formCd > 0) return
  applyForm(f)
  G.formCd = CFG.formCooldown
}

/** Titan ground pound (jump, then click): a shockwave that rips up chunks and staggers Vorax. */
function groundPound() {
  mokiPunch()
  const p = Transform.get(engine.PlayerEntity).position
  const g = groundHeight(p.x, p.z)
  const at = v(p.x, g, p.z)
  shockRing(at, 0.5, 6.5, 0.45, M.titanRing, 0.35, 0.7)
  shockRing(at, 0.3, 4, 0.3, M.shock, 0.25, 0.5)
  flash(v(p.x, g + 0.6, p.z), 3.5, M.titan, 0.25)
  burst(v(p.x, g + 0.3, p.z), 14, M.rock, 8, 0.4, 8)
  burst(v(p.x, g + 0.2, p.z), 8, M.dust, 5, 0.6, 3, 0.9)
  crater(at, 1.6, 3)
  lightFlash(at, Color3.create(1, 0.7, 0.4), 50000, 0.35)
  sfx('slam', 0.9, 1.25)
  sfx('extract', 0.8, 0.85)
  // breaks nearby outcrops and tears up loose chunks around you
  let hits = 0
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    if (smashAt(v(p.x + Math.cos(a) * 2.5, p.y, p.z + Math.sin(a) * 2.5), 1.2)) hits++
  }
  const n = G.carry ? 2 : 3
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + G.now
    spawnFragment(Math.random() < 0.3 ? 'crystal' : 'rock', v(p.x + Math.cos(a) * 2.2, 0, p.z + Math.sin(a) * 2.2), true)
  }
  if (bossGroundPound(p, 6.5)) hits++
  markFormUsed('titan')
  if (hits === 0 && G.stats.smashes < 2) pip('GROUND POUND! It tears up chunks all around you — and staggers Vorax if he is close.', 1, 3)
  G.stats.smashes++
}

function cycleForm() {
  if (G.formCd > 0) return
  const i = FORMS.indexOf(G.form)
  applyForm(FORMS[(i + 1) % FORMS.length])
  G.formCd = CFG.formCooldown
}

function primary() {
  const pt = Transform.get(engine.PlayerEntity)
  const p = pt.position
  if (G.form === 'titan') {
    if (G.smashCd > 0) return
    if (isAirborne() && poundAt < 0) {
      // slam down from the jump
      G.smashCd = 1.1
      poundAt = G.now + 0.18
      sfx('transform_titan', 0.6, 1.3)
      return
    }
    G.smashCd = CFG.smashCooldown
    mokiPunch()
    const front = Vector3.add(p, Vector3.scale(Vector3.rotate(Vector3.Forward(), pt.rotation), 1.2))
    const hitBoss = bossSmash(p)
    const hitObj = smashAt(front, 2.4) || smashAt(p, 1.8)
    shockRing(v(front.x, groundHeight(front.x, front.z), front.z), 0.4, 2.8, 0.3, M.titanRing, 0.25, 0.4)
    flash(v(front.x, p.y + 1, front.z), 1.3, M.titan, 0.18)
    if (hitBoss || hitObj) markFormUsed('titan')
    else if (!G.carry && !nearestFragment(p, 3.5)) {
      // Rip a chunk straight out of the ground — ammunition is everywhere
      const g = groundHeight(front.x, front.z)
      spawnFragment(Math.random() < 0.25 ? 'crystal' : 'rock', v(front.x, 0, front.z), true)
      burst(v(front.x, g + 0.3, front.z), 8, M.rock, 5, 0.35, 6)
      burst(v(front.x, g + 0.2, front.z), 4, M.dust, 3, 0.5, 2, 0.8)
      crater(v(front.x, g, front.z), 0.9, 2.5)
      if (Math.random() < 0.15) spawnPickup('shard', v(front.x + 0.8, 0, front.z))
      sfx('extract', 1)
      markFormUsed('titan')
      if (G.stats.smashes++ === 0) pip('You tore a chunk out of the ground! Press E to grab it, then E again to throw it at Vorax!', 2, 4)
    } else sfx('stomp', 0.5, 1.4)
  } else if (G.form === 'volt') {
    holdStart = G.now
    if (G.parryCd > 0) return
    G.parryCd = CFG.parryCooldown
    fieldAge = 0
    sfx('parry', 0.6, 1.2)
  }
}

function release() {
  if (G.form !== 'volt' || holdStart < 0) return
  const held = G.now - holdStart
  holdStart = -1
  if (held >= 0.55) {
    if (G.energy < CFG.dischargeCost) {
      pip(`Not enough energy for a discharge (${Math.floor(G.energy)}/30). Absorb his cannon or smash crystals!`, 1, 2.6)
      return
    }
    G.energy -= CFG.dischargeCost
    fireDischarge()
    markFormUsed('volt')
    // the discharge also purifies the ground around Moki
    const p = Transform.get(engine.PlayerEntity).position
    const g = groundHeight(p.x, p.z)
    disc(v(p.x, g, p.z), 0.5, CFG.purifyRadius + 1, 0.6, M.voltField, 0.15)
    shockRing(v(p.x, g, p.z), 0.5, CFG.purifyRadius + 1, 0.5, M.trailBlue, 0.3, 0.6)
    const n = purify(p, CFG.purifyRadius)
    if (n > 0) sfx('purify')
  }
}

let eHold = -1 // time E went down while carrying (charged throw)
let chargedShown = false
let poundAt = -1 // pending ground-pound impact time

function interact() {
  if (G.carry) {
    eHold = G.now
    chargedShown = false
    return
  }
  const pt = Transform.get(engine.PlayerEntity)
  const f = nearestFragment(pt.position)
  if (f) {
    G.carry = { kind: f.kind, enhanced: false }
    takeFragment(f)
    sfx('pickup')
    return
  }
  if (G.now - lastNothingHint > 8) {
    lastNothingHint = G.now
    pip(G.form === 'titan' ? 'Nothing to grab! Click to smash the ground first, then press E on the chunk.' : 'Nothing to grab! Press F for Titan, then click to tear a chunk out of the ground.', 0, 3)
  }
}

/** Input + visuals. Encounter flow (start / retry) is handled in encounter.ts via the returned flags. */
export function playerSystem(dt: number): { pressedE: boolean } {
  animateMoki(dt)
  G.formCd = Math.max(0, G.formCd - dt)
  G.smashCd = Math.max(0, G.smashCd - dt)
  G.parryCd = Math.max(0, G.parryCd - dt)
  G.invuln = Math.max(0, G.invuln - dt)
  G.hurtFlash = Math.max(0, G.hurtFlash - dt)
  G.healFlash = Math.max(0, G.healFlash - dt)
  fieldAge += dt

  let pressedE = false
  const locked = isMobile() || (PointerLock.getOrNull(engine.CameraEntity)?.isPointerLocked ?? true)
  if (inputSystem.isTriggered(InputAction.IA_JUMP, PointerEventType.PET_DOWN)) G.lastJumpAt = G.now
  if (inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_DOWN)) pressedE = true

  if (G.mode === 'fight' || G.mode === 'title') {
    if (inputSystem.isTriggered(InputAction.IA_SECONDARY, PointerEventType.PET_DOWN)) cycleForm()
    if (inputSystem.isTriggered(InputAction.IA_ACTION_3, PointerEventType.PET_DOWN)) selectForm('titan')
    if (inputSystem.isTriggered(InputAction.IA_ACTION_4, PointerEventType.PET_DOWN)) selectForm('volt')
  }
  if (G.mode === 'fight') {
    if (pressedE) interact()
    if (inputSystem.isTriggered(InputAction.IA_PRIMARY, PointerEventType.PET_UP)) releaseE()
    if (poundAt > 0 && G.now >= poundAt) {
      poundAt = -1
      groundPound()
    }
    if (G.carry && eHold >= 0 && !chargedShown && G.now - eHold >= 0.6) {
      chargedShown = true
      const cp = Transform.get(engine.PlayerEntity).position
      popup(v(cp.x, cp.y + 2.6, cp.z), 'CHARGED!', Color4.fromHexString('#FFD060'), 3, 0.6)
      sfx('transform_titan', 0.7, 1.5)
      for (const h of hands) handFx(h.fx, G.form, 2.5)
    }
    if (!G.carry && eHold >= 0) eHold = -1
    if (locked && inputSystem.isTriggered(InputAction.IA_POINTER, PointerEventType.PET_DOWN)) primary()
    if (inputSystem.isTriggered(InputAction.IA_POINTER, PointerEventType.PET_UP)) release()
  }

  // visuals
  const pt = Transform.getOrNull(engine.PlayerEntity)
  if (!pt) return { pressedE }
  transformT = Math.max(0, transformT - dt)
  const pop = 1 + transformT * 2.4
  if (pop !== lastPop) {
    lastPop = pop
    for (const h of hands) Transform.getMutable(h.pop).scale = v(pop, pop, pop)
  }
  const fieldOn = voltFieldActive()
  if (fieldOn !== shieldShown) {
    shieldShown = fieldOn
    setVisible(field, fieldOn)
    ParticleSystem.getMutable(shieldSparks).active = fieldOn
    shieldMode = 0
  }
  if (fieldOn) {
    const perfect = fieldAge >= CFG.perfectStart && fieldAge <= CFG.perfectEnd
    // snaps open, then crackles: the arcs crawl over the surface and flicker
    const grow = Math.min(1, fieldAge / 0.1)
    const s = (2.4 + 0.8 * grow) * (1 + Math.sin(fieldAge * 30) * 0.015)
    Transform.getMutable(field).scale = v(s, s, s)
    Transform.getMutable(shellA).rotation = Quaternion.fromEulerDegrees(20, fieldAge * 160, 0)
    Transform.getMutable(shellB).rotation = Quaternion.fromEulerDegrees(-35, -fieldAge * 210, 15)
    Transform.getMutable(shellB).scale = v(0.92, 0.92, 0.92)
    // the materials are set once per state (open / perfect) - rebuilding them every frame is costly;
    // the motion comes from the counter-rotating shells and a slight shimmer of scale
    const mode = perfect ? 2 : 1
    if (mode !== shieldMode) {
      shieldMode = mode
      for (const [e, tex] of [
        [shellA, 'assets/textures/volt_shield_a.png'],
        [shellB, 'assets/textures/volt_shield_b.png']
      ] as [Entity, string][]) {
        const t = Material.Texture.Common({ src: tex })
        Material.setPbrMaterial(e, {
          texture: t,
          emissiveTexture: t,
          albedoColor: perfect ? Color4.create(1, 1, 1, 0.95) : Color4.create(0.55, 0.95, 1, 0.75),
          emissiveColor: perfect ? Color4.create(0.9, 1, 1, 1) : Color4.create(0.3, 0.85, 1, 1),
          emissiveIntensity: perfect ? 6 : 3.5,
          transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
        })
      }
    }
    const sh = 1 + (Math.random() - 0.5) * 0.03
    Transform.getMutable(shellA).scale = v(sh, sh, sh)
  }
  // (the ground aura is hidden; the chest crystal is hidden on Moki)
  if (!mokiRigs.length) Transform.getMutable(heart).rotation = Quaternion.fromEulerDegrees(45, G.now * 120, 45)
  for (let i = 0; i < shoulderStones.length; i++) {
    const a = G.now * 1.6 + (i * Math.PI * 2) / 3
    Transform.getMutable(shoulderStones[i]).position = v(Math.cos(a) * 0.55, 1.75 + Math.sin(G.now * 2 + i) * 0.08, Math.sin(a) * 0.55)
  }

  // Pip follows behind-left of the camera direction
  const cam = Transform.getOrNull(engine.CameraEntity)
  const camRot = cam ? cam.rotation : pt.rotation
  const fwd = Vector3.rotate(Vector3.Forward(), camRot)
  const flat = Vector3.normalize(v(fwd.x, 0, fwd.z))
  const right = v(flat.z, 0, -flat.x)
  const celebrate = G.mode === 'victory'
  const target = celebrate
    ? v(pt.position.x + flat.x * 2.2 + Math.cos(G.now * 4) * 0.8, pt.position.y + 2.2 + Math.sin(G.now * 6) * 0.4, pt.position.z + flat.z * 2.2 + Math.sin(G.now * 4) * 0.8)
    : v(pt.position.x + flat.x * 1.3 + right.x * 1.2, pt.position.y + 2.0 + Math.sin(G.now * 2.4) * 0.1, pt.position.z + flat.z * 1.3 + right.z * 1.2)
  pipPos = v(smooth(pipPos.x, target.x, 5, dt), smooth(pipPos.y, target.y, 5, dt), smooth(pipPos.z, target.z, 5, dt))
  const pr = Transform.getMutable(pipRoot)
  pr.position = pipPos
  const eye = cam ? cam.position : pt.position
  const yaw = (Math.atan2(eye.x - pipPos.x, eye.z - pipPos.z) * 180) / Math.PI
  pr.rotation = Quaternion.fromEulerDegrees(0, yaw, celebrate ? Math.sin(G.now * 10) * 25 : 0)
  pipTrail.unshift(v(pipPos.x, pipPos.y, pipPos.z))
  if (pipTrail.length > 16) pipTrail.pop()
  for (let i = 0; i < pipTail.length; i++) {
    const p = pipTrail[Math.min(pipTrail.length - 1, (i + 1) * 4)]
    Transform.getMutable(pipTail[i]).position = p
  }
  return { pressedE }
}

export function pipPosition() {
  return pipPos
}
