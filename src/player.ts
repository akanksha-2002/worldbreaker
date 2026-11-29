// Moki's powers on the player's own avatar: three forms, gauntlets, Pip and all player input.
import {
  engine,
  Entity,
  Transform,
  AvatarAttach,
  AvatarAnchorPointType,
  inputSystem,
  InputAction,
  PointerEventType,
  PointerLock,
  ParticleSystem,
  Physics,
  KnockbackFalloff
} from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { isMobile } from '@dcl/sdk/platform'
import { M, MatDef, applyMat, spawn, setVisible, v, smooth, groundHeight } from './util'
import { G, CFG, Form, pip, addEnergy } from './state'
import { burst, disc, flash, popup, shockRing } from './effects'
import { sfx } from './audio'
import { smashAt } from './destructibles'
import { nearestFragment, takeFragment, throwCarried, fireDischarge } from './combat'
import { purify } from './corruption'
import { bossSmash } from './boss'

const FORMS: Form[] = ['titan', 'volt', 'bloom']
const FORM_MAT: Record<Form, [MatDef, MatDef]> = {
  titan: [M.titan, M.titanDark],
  volt: [M.volt, M.voltDark],
  bloom: [M.bloom, M.bloomPink]
}

let gauntletL: Entity[] = []
let gauntletR: Entity[] = []
let heart: Entity
let aura: Entity
let field: Entity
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

function gauntlet(anchor: AvatarAnchorPointType): Entity[] {
  const root = engine.addEntity()
  Transform.create(root, {})
  AvatarAttach.create(root, { anchorPointId: anchor })
  const fist = spawn({ shape: 'box', parent: root, scale: v(0.3, 0.3, 0.3), m: M.titan })
  const knuckle = spawn({ shape: 'sphere', parent: root, pos: v(0, -0.05, 0), scale: v(0.34, 0.22, 0.34), m: M.titanDark })
  const ring = spawn({ shape: 'cyl', parent: root, pos: v(0, 0.12, 0), scale: v(0.36, 0.08, 0.36), m: M.goldGlow })
  return [fist, knuckle, ring]
}

export function buildPlayerVisuals() {
  gauntletL = gauntlet(AvatarAnchorPointType.AAPT_LEFT_HAND)
  gauntletR = gauntlet(AvatarAnchorPointType.AAPT_RIGHT_HAND)
  heart = spawn({ shape: 'box', parent: engine.PlayerEntity, pos: v(0, 1.35, 0.32), scale: v(0.18, 0.18, 0.18), euler: [45, 0, 45], m: M.crystalCyan })
  aura = spawn({ shape: 'cyl', parent: engine.PlayerEntity, pos: v(0, 0.05, 0), scale: v(1.6, 0.03, 1.6), m: M.titanRing })
  field = spawn({ shape: 'sphere', parent: engine.PlayerEntity, pos: v(0, 1.0, 0), scale: 3.2, m: M.voltField })
  setVisible(field, false)
  for (let i = 0; i < 3; i++) {
    shoulderStones.push(spawn({ shape: 'box', parent: engine.PlayerEntity, pos: v(0, 1.7, 0), scale: 0.14, m: M.ivory }))
  }
  // Pip
  pipRoot = spawn({ pos: pipPos })
  spawn({ shape: 'sphere', parent: pipRoot, scale: 0.42, m: M.pip })
  spawn({ shape: 'sphere', parent: pipRoot, pos: v(-0.09, 0.05, 0.17), scale: v(0.08, 0.12, 0.06), m: M.black })
  spawn({ shape: 'sphere', parent: pipRoot, pos: v(0.09, 0.05, 0.17), scale: v(0.08, 0.12, 0.06), m: M.black })
  spawn({ shape: 'sphere', parent: pipRoot, pos: v(-0.07, 0.08, 0.2), scale: 0.025, m: M.white })
  spawn({ shape: 'sphere', parent: pipRoot, pos: v(0.11, 0.08, 0.2), scale: 0.025, m: M.white })
  for (let i = 0; i < 3; i++) pipTail.push(spawn({ shape: 'sphere', pos: pipPos, scale: 0.22 - i * 0.05, m: M.pip }))
  ParticleSystem.create(pipRoot, {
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
    applyMat(g[0], a)
    applyMat(g[1], b)
  }
  applyMat(heart, f === 'titan' ? M.titan : f === 'volt' ? M.volt : M.bloom)
  applyMat(aura, f === 'titan' ? M.titanRing : f === 'volt' ? M.voltField : M.bloomRing)
  for (const s of shoulderStones) applyMat(s, f === 'titan' ? M.titanDark : f === 'volt' ? M.voltDark : M.bloomPink)
  if (!silent) {
    transformT = 0.25
    const pt = Transform.get(engine.PlayerEntity)
    const c = v(pt.position.x, pt.position.y + 1, pt.position.z)
    flash(c, 2.6, a, 0.25)
    burst(c, 8, a, 4, 0.18, 4, 0.7)
    sfx(f === 'titan' ? 'transform_titan' : f === 'volt' ? 'transform_volt' : 'transform_bloom')
    popup(v(c.x, c.y + 1.6, c.z), f.toUpperCase(), f === 'titan' ? Color4.fromHexString('#FFB060') : f === 'volt' ? Color4.fromHexString('#7FD0FF') : Color4.fromHexString('#7DFFB0'), 3, 0.8)
  }
}

export function resetPlayer() {
  G.hearts = CFG.maxHearts
  G.energy = 0
  G.carry = null
  G.seedProgress = 0
  G.seedsWaiting = 0
  G.invuln = 0
  G.formCd = 0
  G.smashCd = 0
  G.parryCd = 0
  G.bloomCd = 0
  fieldAge = 99
  holdStart = -1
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
  const pt = Transform.get(engine.PlayerEntity)
  burst(v(pt.position.x, pt.position.y + 1, pt.position.z), 6, M.heartfruit, 4, 0.2, 4, 0.8)
  if (from && reason !== 'corruption') {
    try {
      Physics.applyKnockbackToPlayer(v(from.x, pt.position.y - 0.5, from.z), 14, 40, KnockbackFalloff.CONSTANT)
    } catch (_e) {
      // knockback is cosmetic; ignore clients without physics support
    }
  }
  if (reason === 'corruption') pip('The corruption burns! Switch to Bloom and purify it!', 2, 3)
  else if (G.hearts === 2) pip('Careful, Moki! Smash an energy container for a Heartfruit!', 2, 3)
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
    G.smashCd = CFG.smashCooldown
    const front = Vector3.add(p, Vector3.scale(Vector3.rotate(Vector3.Forward(), pt.rotation), 1.2))
    const hitBoss = bossSmash(p)
    const hitObj = smashAt(front, 2.4) || smashAt(p, 1.8)
    shockRing(v(front.x, groundHeight(front.x, front.z), front.z), 0.4, 2.8, 0.3, M.titanRing, 0.25, 0.4)
    flash(v(front.x, p.y + 1, front.z), 1.3, M.titan, 0.18)
    if (hitBoss || hitObj) markFormUsed('titan')
    else sfx('stomp', 0.5, 1.4)
    if (!hitObj && !hitBoss && G.now - lastNothingHint > 12 && G.mode === 'fight') {
      lastNothingHint = G.now
      pip('Get right next to a rock, crystal or pillar to smash it!', 0, 2.6)
    }
  } else if (G.form === 'volt') {
    holdStart = G.now
    if (G.parryCd > 0) return
    G.parryCd = CFG.parryCooldown
    fieldAge = 0
    sfx('parry', 0.6, 1.2)
  } else {
    if (G.bloomCd > 0) return
    G.bloomCd = CFG.bloomCooldown
    const g = groundHeight(p.x, p.z)
    disc(v(p.x, g, p.z), 0.5, CFG.bloomRadius + 1, 0.6, M.bloomRing, 0.15)
    shockRing(v(p.x, g, p.z), 0.5, CFG.bloomRadius + 1, 0.55, M.bloomRing, 0.3, 0.5)
    burst(v(p.x, g + 0.5, p.z), 10, M.petalPink, 5, 0.25, 4, 1)
    sfx('purify')
    const n = purify(p, CFG.bloomRadius)
    if (n > 0) {
      markFormUsed('bloom')
      G.seedProgress += n
      while (G.seedProgress >= 3) {
        G.seedProgress -= 3
        G.seedsWaiting++
      }
    }
  }
}

function release() {
  if (G.form !== 'volt' || holdStart < 0) return
  const held = G.now - holdStart
  holdStart = -1
  if (held >= 0.55 && G.energy >= CFG.dischargeCost) {
    G.energy -= CFG.dischargeCost
    fireDischarge()
    markFormUsed('volt')
  }
}

function interact() {
  if (G.carry) {
    throwCarried()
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
    pip(G.form === 'titan' ? 'Nothing to grab! Smash something first, then press E on a fragment.' : 'Nothing to grab! Press F to become Titan and smash something.', 0, 3)
  }
}

/** Input + visuals. Encounter flow (start / retry) is handled in encounter.ts via the returned flags. */
export function playerSystem(dt: number): { pressedE: boolean } {
  G.formCd = Math.max(0, G.formCd - dt)
  G.smashCd = Math.max(0, G.smashCd - dt)
  G.parryCd = Math.max(0, G.parryCd - dt)
  G.bloomCd = Math.max(0, G.bloomCd - dt)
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
  }
  if (G.mode === 'fight') {
    if (pressedE) interact()
    if (locked && inputSystem.isTriggered(InputAction.IA_POINTER, PointerEventType.PET_DOWN)) primary()
    if (inputSystem.isTriggered(InputAction.IA_POINTER, PointerEventType.PET_UP)) release()
    // seed bombs wait for an empty hand
    if (G.seedsWaiting > 0 && !G.carry) {
      G.seedsWaiting--
      G.carry = { kind: 'seed', enhanced: false }
      sfx('seed')
      pip('A Seed Bomb! Throw it at Vorax with E!', 1, 3)
    }
  }

  // visuals
  const pt = Transform.getOrNull(engine.PlayerEntity)
  if (!pt) return { pressedE }
  transformT = Math.max(0, transformT - dt)
  const pop = 1 + transformT * 2.4
  for (const g of [gauntletL, gauntletR]) {
    const s = (G.form === 'titan' ? 0.36 : G.form === 'volt' ? 0.3 : 0.3) * pop
    Transform.getMutable(g[0]).scale = v(s, s, s)
  }
  const fieldOn = voltFieldActive()
  setVisible(field, fieldOn)
  if (fieldOn) {
    const perfect = fieldAge >= CFG.perfectStart && fieldAge <= CFG.perfectEnd
    applyMat(field, perfect ? M.voltPerfect : M.voltField)
    const s = 3.2 + Math.sin(fieldAge * 30) * 0.08
    Transform.getMutable(field).scale = v(s, s, s)
  }
  Transform.getMutable(aura).scale = v(1.6 + Math.sin(G.now * 3) * 0.1, 0.03, 1.6 + Math.sin(G.now * 3) * 0.1)
  Transform.getMutable(heart).rotation = Quaternion.fromEulerDegrees(45, G.now * 120, 45)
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
    : v(pt.position.x - flat.x * 0.9 - right.x * 0.9, pt.position.y + 2.15 + Math.sin(G.now * 2.4) * 0.12, pt.position.z - flat.z * 0.9 - right.z * 0.9)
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
