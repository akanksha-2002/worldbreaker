// VORAX, THE WORLD DEVOURER — rig, animation, attack scheduler, armour, shield and phases.
import { engine, Entity, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import {
  M,
  MatDef,
  applyMat,
  spawn,
  setVisible,
  v,
  rand,
  pick,
  hdist,
  smooth,
  angleDiff,
  yawTo,
  forwardFromYaw,
  clamp,
  groundHeight
} from './util'
import { G, CFG, banner, pip, isAirborne } from './state'
import { burst, disc, flash, flyInto, popup, shockRing } from './effects'
import { sfx, music } from './audio'
import { fireBossProjectile, playerChest, spawnFragment, setUltimateMissHandler, clearBossProjectiles, hasLiveUltimate } from './combat'
import { hurtPlayer, markFormUsed } from './player'
import { crushAround } from './destructibles'
import { corruptArea, corruptCone, absorbAll, setCorruptionRate } from './corruption'

export type HitKind = 'fragment' | 'seed' | 'reflect' | 'bolt' | 'smash' | 'ultimate'
export type TargetId = 'plateL' | 'plateR' | 'shield' | 'core' | 'body'
export type BossTarget = { id: TargetId; pos: Vector3; r: number; priority: number }
export type Hit = { kind: HitKind; dmg: number; armour: number; target: TargetId; pos: Vector3; enhanced: boolean }

type Attack = 'slam' | 'charge' | 'tail' | 'barrage' | 'cannon' | 'breath'
type State = 'hidden' | 'intro' | 'idle' | 'move' | 'attack' | 'transition' | 'pulse' | 'exhausted' | 'dying' | 'gone'

const TIMING: Record<Attack, { warn: number; act: number; rec: number }> = {
  slam: { warn: 1.6, act: 0.5, rec: 2.5 },
  charge: { warn: 1.8, act: 2.2, rec: 3 },
  tail: { warn: 1.5, act: 0.9, rec: 2 },
  barrage: { warn: 1.2, act: 1.0, rec: 2 },
  cannon: { warn: 2, act: 0.4, rec: 3 },
  breath: { warn: 2, act: 1.0, rec: 2.5 }
}

const WAYPOINTS = [v(32, 0, 42), v(41, 0, 29), v(23, 0, 31), v(32, 0, 34), v(38, 0, 46), v(22, 0, 42)]
const INTRO_POS = v(40, 0, 47)
const PILLAR_POS = v(43, 0, 47.5)
const PIVOT = v(0, 4.2, -2.2)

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
  shield: Entity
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
}
let R: Rig

function part(parent: Entity, shape: 'box' | 'sphere' | 'cyl' | 'cone', pos: Vector3, scale: Vector3 | number, m: MatDef, euler?: [number, number, number]) {
  return spawn({ shape, parent, pos, scale, m, euler, rBot: shape === 'cone' ? 0.5 : undefined, rTop: shape === 'cone' ? 0 : undefined })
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
  // core + armour plates
  const core = part(pivot, 'sphere', v(0, 0.6, 6.7), 2.2, M.vCore)
  const plates = [part(pivot, 'box', v(-0.75, 0.6, 7.3), v(1.55, 2.7, 0.6), M.vArmour, [0, -14, 0]), part(pivot, 'box', v(0.75, 0.6, 7.3), v(1.55, 2.7, 0.6), M.vArmour, [0, 14, 0])]
  const plateTrim = [part(plates[0], 'box', v(0, 0, 0.55), v(0.8, 0.85, 0.2), M.vArmourTrim), part(plates[1], 'box', v(0, 0, 0.55), v(0.8, 0.85, 0.2), M.vArmourTrim)]
  // neck + head
  body.push(part(pivot, 'box', v(0, 1.8, 7.2), v(2.8, 2.6, 2.6), M.vBody))
  const head = spawn({ parent: pivot, pos: v(0, 2.4, 8.2) })
  body.push(part(head, 'box', v(0, 0.2, 1.0), v(3.0, 2.2, 2.8), M.vBody))
  body.push(part(head, 'box', v(0, 1.15, 1.5), v(3.3, 0.55, 1.2), M.vBodyDark, [-10, 0, 0]))
  const eyes = [part(head, 'box', v(-0.8, 0.55, 2.42), v(0.65, 0.42, 0.2), M.vEye, [0, 0, 12]), part(head, 'box', v(0.8, 0.55, 2.42), v(0.65, 0.42, 0.2), M.vEye, [0, 0, -12])]
  const jaw = spawn({ parent: head, pos: v(0, -0.8, 0.2) })
  body.push(part(jaw, 'box', v(0, -0.2, 1.1), v(2.6, 0.7, 2.6), M.vBodyDark))
  for (const dx of [-0.9, -0.3, 0.3, 0.9]) part(jaw, 'cone', v(dx, 0.35, 2.15), v(0.28, 0.5, 0.28), M.vClaw)
  for (const dx of [-0.8, 0.8]) part(head, 'cone', v(dx, -0.95, 2.25), v(0.3, 0.6, 0.3), M.vClaw, [180, 0, 0])
  const mouthGlow = part(head, 'sphere', v(0, -0.7, 2.6), 0.01, M.vMouth)
  // horns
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
  // tail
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
  // floating fragments around the shoulders
  const orbit: Entity[] = []
  for (let i = 0; i < 6; i++) orbit.push(part(pivot, 'box', v(0, 3, 3), 0.6, i % 2 ? M.vArmour : M.vHorn, [rand(0, 90), rand(0, 90), 0]))
  // shield
  const shield = part(pivot, 'sphere', v(0, 1.2, 5.6), 9.4, M.vShield)
  setVisible(shield, false)
  // phase 3 extras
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
    const st = part(head, 'sphere', v(0, 2.2, 1), 0.35, M.dizzy)
    setVisible(st, false)
    stars.push(st)
  }
  return { root, pivot, head, jaw, mouthGlow, core, plates, plateTrim, shield, horns, hornParts, eyes, frontLegs, backLegs, tail, orbit, cracks, spikes, stars, bodyParts: body }
}

// ---------------------------------------------------------------- state

const B = {
  state: 'hidden' as State,
  t: 0,
  pos: v(INTRO_POS.x, 0, INTRO_POS.z),
  y: -14,
  yaw: 200,
  scale: 1,
  scaleTarget: 1,
  pitch: 0,
  pitchTarget: 0,
  headPitch: 0,
  headPitchTarget: 0,
  jaw: 0,
  jawTarget: 0,
  tailYaw: 0,
  tailLift: 0,
  spin: 0,
  legPhase: 0,
  walking: false,
  recoil: 0,
  shake: 0,
  mouth: 0,
  hornScale: 1,
  plates: [2, 2],
  shieldUp: false,
  shieldHits: 0,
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
  shotsFired: 0,
  transitionTo: 0,
  pulseStage: 0,
  ultimateLaunched: false,
  dyingStage: 0,
  lastFootstep: 0,
  stunned: false
}

let telegraph: Entity
let lane: Entity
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
  setUltimateMissHandler(() => {
    if (B.state === 'pulse' && B.ultimateLaunched) enterExhausted()
  })
}

// ---------------------------------------------------------------- transforms

function pitchQ() {
  return Quaternion.fromEulerDegrees(B.pitch + B.recoil * -8, 0, 0)
}
function yawQ() {
  return Quaternion.fromEulerDegrees(0, B.yaw + B.spin, 0)
}
function rootPos() {
  return v(B.pos.x + Math.sin(G.now * 60) * B.shake * 0.25, B.y, B.pos.z + Math.cos(G.now * 53) * B.shake * 0.25)
}

/** World position of a point given in the body-pivot frame. */
function pivotToWorld(local: Vector3): Vector3 {
  const inRoot = Vector3.add(Vector3.rotate(local, pitchQ()), PIVOT)
  const scaled = Vector3.scale(inRoot, B.scale)
  return Vector3.add(rootPos(), Vector3.rotate(scaled, yawQ()))
}

function headToWorld(local: Vector3): Vector3 {
  const inPivot = Vector3.add(v(0, 2.4, 8.2), Vector3.rotate(local, Quaternion.fromEulerDegrees(B.headPitch, 0, 0)))
  return pivotToWorld(inPivot)
}

export function bossCorePos() {
  return pivotToWorld(v(0, 0.6, 6.7))
}
function mouthPos() {
  return headToWorld(v(0, -0.7, 2.8))
}
function frontPoint(dist: number) {
  const f = forwardFromYaw(B.yaw)
  return v(B.pos.x + f.x * dist * B.scale, 0, B.pos.z + f.z * dist * B.scale)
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
  if (B.shieldUp) out.push({ id: 'shield', pos: pivotToWorld(v(0, 1.2, 5.6)), r: 4.6 * B.scale, priority: 3 })
  if (G.phase === 1 && !G.coreExposed) {
    if (B.plates[0] > 0) out.push({ id: 'plateL', pos: pivotToWorld(v(-0.75, 0.6, 7.3)), r: 1.5 * B.scale, priority: 2 })
    if (B.plates[1] > 0) out.push({ id: 'plateR', pos: pivotToWorld(v(0.75, 0.6, 7.3)), r: 1.5 * B.scale, priority: 2 })
  }
  out.push({ id: 'core', pos: bossCorePos(), r: 1.5 * B.scale, priority: 1 })
  out.push({ id: 'body', pos: pivotToWorld(v(0, 1, 2.8)), r: 4 * B.scale, priority: 0 })
  return out
}

// ---------------------------------------------------------------- damage

function phaseFloor() {
  if (B.state === 'exhausted') return 0
  if (G.phase === 1) return CFG.phase2At
  if (G.phase === 2) return CFG.phase3At
  return CFG.pulseAt
}

function dealDamage(n: number, at: Vector3, label?: string) {
  const floor = phaseFloor()
  const before = G.bossHp
  G.bossHp = Math.max(floor, G.bossHp - n)
  const dealt = before - G.bossHp
  G.lastBossDamageAt = G.now
  B.recoil = 1
  sfx('impact', 1, n >= 25 ? 0.8 : 1)
  flash(at, 3.5, M.vCoreHot, 0.3)
  burst(at, 10, M.vHorn, 7, 0.4, 6)
  popup(v(at.x, at.y + 1.5, at.z), label ? `${label} -${dealt}` : `-${dealt}`, Color4.fromHexString(n >= 25 ? '#FFE066' : '#FFFFFF'), n >= 25 ? 6 : 4.5)
  if (Math.random() < 0.35 && B.state !== 'exhausted') sfx('roar', 0.6, 1.2)
  if (G.bossHp <= floor && dealt > 0) {
    if (G.phase === 1) startTransition(2)
    else if (G.phase === 2) startTransition(3)
    else if (G.phase === 3 && floor > 0) startPulse()
  }
  if (G.bossHp <= 0) startDying()
}

export function bossTakeHit(h: Hit) {
  if (h.kind === 'fragment' || h.kind === 'seed') markFormUsed(h.kind === 'seed' ? 'bloom' : 'titan')
  if (B.state === 'hidden' || B.state === 'intro' || B.state === 'transition' || B.state === 'dying' || B.state === 'gone') {
    clank(h.pos, 'NO EFFECT')
    return
  }
  if (h.kind === 'ultimate') {
    const c = bossCorePos()
    sfx('impact', 1, 0.6)
    flash(c, 8, M.vCoreHot, 0.5)
    popup(v(c.x, c.y + 2, c.z), `HEART -${G.bossHp}`, Color4.fromHexString('#FFE066'), 7, 1.6)
    G.lastBossDamageAt = G.now
    startDying()
    return
  }
  if (B.state === 'exhausted') {
    G.bossHp = Math.max(0, G.bossHp)
    dealDamage(999, bossCorePos(), 'FINISH')
    return
  }
  if (B.state === 'pulse') {
    clank(h.pos, 'ABSORBED!')
    pip("He's drinking the hit! Wait for the sphere and SEND IT BACK!", 3, 2.5)
    return
  }
  // phase 1 armour
  if (G.phase === 1 && !G.coreExposed) {
    if (h.kind === 'smash') return
    let i = h.target === 'plateL' ? 0 : h.target === 'plateR' ? 1 : B.plates[0] > 0 ? 0 : 1
    if (B.plates[i] <= 0) i = 1 - i
    B.plates[i] = Math.max(0, B.plates[i] - h.armour)
    G.armour = B.plates[0] + B.plates[1]
    const at = pivotToWorld(v(i === 0 ? -0.75 : 0.75, 0.6, 7.3))
    B.recoil = 0.6
    if (B.plates[i] <= 0) {
      setVisible(R.plates[i], false)
      setVisible(R.plateTrim[i], false)
      sfx('armour_break')
      burst(at, 14, M.vArmour, 8, 0.5, 7)
      flash(at, 4, M.white, 0.3)
      popup(v(at.x, at.y + 1.6, at.z), 'ARMOUR BROKEN!', Color4.fromHexString('#FFC94A'), 5)
    } else {
      sfx('armour_crack')
      burst(at, 6, M.vArmour, 5, 0.3, 5)
      popup(v(at.x, at.y + 1.6, at.z), 'CRACK!', Color4.fromHexString('#FFC94A'), 4.5)
      applyMat(R.plates[i], M.vBodyDark)
    }
    G.lastBossDamageAt = G.now
    if (B.plates[0] <= 0 && B.plates[1] <= 0) {
      G.coreExposed = true
      sfx('roar', 1, 0.9)
      B.recoil = 1.4
      pip('His heart is exposed! Hit that glowing core with everything!', 3, 3.5)
      banner('CORE EXPOSED', 'Throw fragments or smash it up close', 2.2)
    } else if (B.plates[i] > 0) {
      pip('It cracked! Hit that plate again!', 1, 2.5)
    } else {
      pip('One plate down! Break the other one!', 2, 2.8)
    }
    return
  }
  // phase 2 shield
  if (B.shieldUp) {
    if (h.kind === 'smash') return
    B.shieldHits += h.kind === 'reflect' ? 2 : Math.max(1, h.armour)
    G.shieldHits = B.shieldHits
    const at = pivotToWorld(v(0, 1.2, 5.6))
    if (B.shieldHits >= 2) {
      B.shieldUp = false
      G.shieldUp = false
      G.coreExposed = true
      setVisible(R.shield, false)
      sfx('shield_break')
      flash(at, 10, M.vShield, 0.45)
      burst(at, 18, M.vHorn, 10, 0.4, 7)
      B.recoil = 1.5
      banner('SHIELD SHATTERED', 'Strike his core!', 2.2)
      pip('The shield is gone! Pound his core!', 3, 3)
      if (h.kind === 'reflect') dealDamage(10, bossCorePos())
    } else {
      sfx('armour_crack', 1, 0.8)
      flash(h.pos, 3, M.vShield, 0.3)
      popup(v(h.pos.x, h.pos.y + 1.2, h.pos.z), 'SHIELD CRACKED', Color4.fromHexString('#D9A0FF'), 4.5)
      pip('One more hit and that shield breaks!', 2, 2.5)
    }
    G.lastBossDamageAt = G.now
    return
  }
  dealDamage(h.dmg, h.target === 'body' ? bossCorePos() : h.pos)
}

function clank(at: Vector3, text: string) {
  sfx('clank')
  popup(v(at.x, at.y + 1, at.z), text, Color4.fromHexString('#C8C0D8'), 3.5)
}

/** Titan smash near Vorax. Returns true if the smash connected with the boss. */
export function bossSmash(playerPos: Vector3): boolean {
  if (!bossVisible()) return false
  const core = bossCorePos()
  const d = hdist(playerPos, core)
  if (d > 6.5 * B.scale) return false
  if (G.phase === 1 && !G.coreExposed) {
    clank(core, 'TOO THICK!')
    pip('Fists bounce off his armour! Throw fragments at the plates!', 2, 3)
    return true
  }
  if (B.shieldUp) {
    clank(core, 'SHIELDED')
    pip('The shield stops fists — reflect his cannon or throw things!', 2, 3)
    return true
  }
  bossTakeHit({ kind: 'smash', dmg: CFG.dmgSmash, armour: 0, target: 'core', pos: core, enhanced: false })
  return true
}

// ---------------------------------------------------------------- scheduler

function phaseSpeed() {
  return G.phase === 1 ? 1 : G.phase === 2 ? 0.95 : 0.8
}

function chooseAttack(): Attack {
  const pt = Transform.getOrNull(engine.PlayerEntity)
  const pd = pt ? hdist(pt.position, B.pos) : 20
  if (G.phase === 1) {
    if (B.firstAttack) return 'slam'
    const pool: Attack[] = ['slam', 'charge', 'tail']
    let options = pool.filter((a) => a !== B.last)
    if (pd > 13) options = options.filter((a) => a !== 'tail')
    if (pd < 7) options = options.filter((a) => a !== 'charge')
    return options.length ? pick(options) : 'slam'
  }
  if (G.phase === 2) {
    if (B.shieldUp && (B.attacksDone === 0 || B.sinceCannon >= 2)) return 'cannon'
    if (B.attacksDone === 1) return 'breath'
    let options: Attack[] = ['cannon', 'barrage', 'breath', 'slam', 'charge', 'tail'].filter((a) => a !== B.last) as Attack[]
    if (pd > 13) options = options.filter((a) => a !== 'tail')
    if (pd < 7) options = options.filter((a) => a !== 'charge')
    return pick(options)
  }
  let options: Attack[] = ['cannon', 'barrage', 'breath', 'slam', 'charge', 'tail', 'barrage', 'slam'].filter((a) => a !== B.last) as Attack[]
  if (pd > 13) options = options.filter((a) => a !== 'tail')
  if (pd < 7) options = options.filter((a) => a !== 'charge')
  return pick(options)
}

function beginAttack(a: Attack) {
  B.attack = a
  B.sub = 'warn'
  let warn = TIMING[a].warn * phaseSpeed() * G.assist
  if (B.firstAttack) warn *= 2
  B.t = warn
  B.firstAttack = false
  B.shotsFired = 0
  B.ringHit = false
  const pt = Transform.getOrNull(engine.PlayerEntity)
  const pp = pt ? pt.position : v(32, 0, 20)
  switch (a) {
    case 'slam': {
      B.pitchTarget = -36
      B.headPitchTarget = -15
      B.slamAt = frontPoint(7.5)
      showTelegraph(B.slamAt, 8 * B.scale)
      sfx('warn', 0.7)
      sfx('roar', 0.8, 1)
      if (G.phase === 1 && B.attacksDone < 2) pip('He is rearing up! Get out of the red — or JUMP the shockwave!', 2, 3)
      break
    }
    case 'charge': {
      const dir = Vector3.normalize(v(pp.x - B.pos.x, 0, pp.z - B.pos.z))
      const dist = hdist(pp, B.pos) + 8
      let end = v(B.pos.x + dir.x * dist, 0, B.pos.z + dir.z * dist)
      end = v(clamp(end.x, 11, 53), 0, clamp(end.z, 23, 52))
      B.charge = { from: v(B.pos.x, 0, B.pos.z), to: end, hit: false }
      B.yaw = yawTo(B.pos, end)
      showLane(B.pos, end)
      B.pitchTarget = 6
      B.headPitchTarget = 12
      sfx('roar', 0.9, 1.1)
      sfx('warn', 0.6, 0.9)
      pip("He's about to charge! Dodge sideways!", 2, 2.4)
      break
    }
    case 'tail': {
      showTelegraph(B.pos, 11 * B.scale)
      B.tailLift = 1
      sfx('warn', 0.6, 1.1)
      pip('Tail sweep! Get away from him!', 1, 2.2)
      break
    }
    case 'barrage': {
      for (const h of R.hornParts) applyMat(h, M.vHornHot)
      sfx('warn', 0.6, 1.3)
      pip('Small crystals incoming — Volt absorbs them for energy!', 1, 2.6)
      break
    }
    case 'cannon': {
      B.jawTarget = 32
      B.headPitchTarget = -8
      sfx('pulse_charge', 0.8, 1.3)
      pip(G.form === 'volt' ? 'Big one! Raise your field right as it hits you!' : "He's charging something big! Switch to Volt (F) and send it back!", 3, 3)
      break
    }
    case 'breath': {
      B.jawTarget = 25
      B.headPitchTarget = 10
      sfx('breath', 0.5, 0.8)
      pip('Corruption breath! Move — or purify it with Bloom!', 2, 2.8)
      break
    }
  }
}

function actAttack(a: Attack) {
  B.sub = 'act'
  B.t = TIMING[a].act
  const pt = Transform.getOrNull(engine.PlayerEntity)
  const pp = pt ? pt.position : v(32, 0, 20)
  switch (a) {
    case 'slam':
      B.pitchTarget = 10
      B.headPitchTarget = 20
      break
    case 'charge':
      hideLane()
      sfx('charge')
      B.pitchTarget = 8
      break
    case 'tail':
      hideTelegraph()
      sfx('swoosh', 1, 0.8)
      disc(B.pos, 2, 11 * B.scale, 0.8, M.shock, 0.12)
      if (pt && hdist(pp, B.pos) < 11 * B.scale) hurtPlayer('tail', B.pos)
      break
    case 'breath': {
      const head = mouthPos()
      const dir = Vector3.normalize(v(pp.x - B.pos.x, 0, pp.z - B.pos.z))
      corruptCone(v(B.pos.x, 0, B.pos.z), dir, 26, 22, 1.4)
      corruptArea(pp, 4, 1.4)
      for (let i = 0; i < 6; i++) flyInto(head, () => v(pp.x + rand(-3, 3), 0.3, pp.z + rand(-3, 3)), M.corrupt, 0.8 + i * 0.05, 0.6)
      sfx('breath', 0.9)
      break
    }
    case 'cannon':
      fireBossProjectile('big', mouthPos())
      B.jawTarget = 10
      B.sinceCannon = 0
      break
    case 'barrage':
      break
  }
}

function recoverAttack(a: Attack) {
  B.sub = 'recover'
  const recScale = G.phase === 3 ? 0.75 : 1
  B.t = TIMING[a].rec * recScale
  B.pitchTarget = 8
  B.headPitchTarget = 18
  B.jawTarget = 0
  B.tailLift = 0
  hideTelegraph()
  hideLane()
  if (a === 'barrage') for (const h of R.hornParts) applyMat(h, M.vHorn)
  if (a === 'charge') {
    B.stunned = true
    for (const s of R.stars) setVisible(s, true)
  }
}

function endAttack() {
  B.last = B.attack
  B.attack = null
  B.attacksDone++
  B.attacksSinceMove++
  B.sinceCannon++
  B.stunned = false
  for (const s of R.stars) setVisible(s, false)
  B.state = 'idle'
  B.t = G.phase === 3 ? 0.35 : 0.7
  B.pitchTarget = 0
  B.headPitchTarget = 0
}

function updateAttack(dt: number) {
  const a = B.attack!
  B.t -= dt
  const pt = Transform.getOrNull(engine.PlayerEntity)
  const pp = pt ? pt.position : v(32, 0, 20)
  if (B.sub === 'warn') {
    if (a !== 'charge') faceToward(pp, dt, 90)
    if (a === 'slam') {
      B.slamAt = frontPoint(7.5)
      showTelegraph(B.slamAt, 8 * B.scale)
    }
    if (a === 'tail') showTelegraph(B.pos, 11 * B.scale)
    if (a === 'cannon') B.mouth = Math.min(1.7, B.mouth + dt * 1.2)
    if (a === 'breath') B.mouth = Math.min(1.0, B.mouth + dt)
    if (B.t <= 0) actAttack(a)
    return
  }
  if (B.sub === 'act') {
    if (a === 'slam') {
      if (B.t <= TIMING.slam.act - 0.15 && !B.ringHit) {
        B.ringHit = true
        hideTelegraph()
        const at = v(B.slamAt.x, groundHeight(B.slamAt.x, B.slamAt.z), B.slamAt.z)
        sfx('slam')
        B.shake = 1
        burst(v(at.x, at.y + 0.5, at.z), 16, M.rock, 9, 0.5, 8)
        flash(v(at.x, at.y + 0.5, at.z), 6, M.shock, 0.3)
        // direct hit
        if (pt && hdist(pp, at) < 4.5 * B.scale && !isAirborne()) hurtPlayer('slam', at)
        let ringDone = false
        shockRing(at, 1, 19, 1.25, M.shock, 0.55, 0.9, (r) => {
          if (ringDone || !pt) return
          const p = Transform.get(engine.PlayerEntity).position
          const d = hdist(p, at)
          if (Math.abs(d - r) < 1.0 && !isAirborne() && p.y < groundHeight(p.x, p.z) + 0.8) {
            ringDone = true
            hurtPlayer('shockwave', at)
          }
        })
        for (let i = 0; i < (G.phase === 1 ? 2 : 1); i++) {
          const ang = rand(0, Math.PI * 2)
          spawnFragment(Math.random() < 0.5 ? 'rock' : 'crystal', v(at.x + Math.cos(ang) * rand(4, 7), 0, at.z + Math.sin(ang) * rand(4, 7)), true)
        }
        if (G.phase >= 2) corruptArea(at, G.phase === 3 ? 6 : 4, 1.8)
        crushAround(at, 3)
      }
    } else if (a === 'charge') {
      const speed = 22
      const to = B.charge.to
      const dx = to.x - B.pos.x
      const dz = to.z - B.pos.z
      const d = Math.hypot(dx, dz)
      B.walking = true
      if (d > 0.5) {
        const step = Math.min(d, speed * dt)
        B.pos = v(B.pos.x + (dx / d) * step, 0, B.pos.z + (dz / d) * step)
        crushAround(frontPoint(5), 2.5)
        if (!B.charge.hit && pt && hdist(pp, frontPoint(3)) < 4 * B.scale && pp.y < groundHeight(pp.x, pp.z) + 3) {
          B.charge.hit = true
          hurtPlayer('charge', B.pos)
        }
        if (G.now - B.lastFootstep > 0.18) {
          B.lastFootstep = G.now
          sfx('stomp', 0.8)
          burst(v(B.pos.x, 0.3, B.pos.z), 3, M.path, 4, 0.3, 3, 0.8)
        }
      } else B.t = 0
      if (B.t <= 0 || d <= 0.5) {
        B.walking = false
        sfx('slam', 0.8, 1.2)
        B.shake = 0.8
        burst(frontPoint(6), 10, M.rock, 7, 0.4, 6)
        spawnFragment('rock', frontPoint(7), true)
        recoverAttack(a)
      }
      return
    } else if (a === 'barrage') {
      const interval = 0.3
      const elapsed = TIMING.barrage.act - B.t
      const count = G.phase === 3 ? 4 : 3
      while (B.shotsFired < count && elapsed >= B.shotsFired * interval) {
        const side = B.shotsFired % 2 === 0 ? -1 : 1
        fireBossProjectile('small', headToWorld(v(side * 1.6, 3, 1)))
        B.shotsFired++
      }
    }
    if (B.t <= 0) recoverAttack(a)
    return
  }
  // recover
  if (a === 'cannon' || a === 'breath') B.mouth = Math.max(0, B.mouth - dt * 2)
  if (B.t <= 0) endAttack()
}

// ---------------------------------------------------------------- movement

function faceToward(p: Vector3, dt: number, rate: number) {
  const want = yawTo(B.pos, p)
  const d = angleDiff(B.yaw, want)
  B.yaw += Math.max(-rate * dt, Math.min(rate * dt, d))
}

function pickWaypoint(): Vector3 {
  const pt = Transform.getOrNull(engine.PlayerEntity)
  const pp = pt ? pt.position : v(32, 0, 20)
  const candidates = WAYPOINTS.map((w, i) => ({ w, i })).filter((c) => c.i !== B.wpIndex && hdist(c.w, B.pos) > 6)
  candidates.sort((a, b) => Math.abs(hdist(a.w, pp) - 15) - Math.abs(hdist(b.w, pp) - 15))
  const c = candidates[Math.floor(Math.random() * Math.min(2, candidates.length))]
  B.wpIndex = c.i
  return c.w
}

function updateMove(dt: number) {
  const dx = B.moveTo.x - B.pos.x
  const dz = B.moveTo.z - B.pos.z
  const d = Math.hypot(dx, dz)
  const speed = G.phase === 3 ? 8 : 6
  faceToward(B.moveTo, dt, 140)
  if (d < 0.6) {
    B.walking = false
    B.state = 'idle'
    B.t = 0.4
    B.attacksSinceMove = 0
    return
  }
  B.walking = true
  const step = Math.min(d, speed * dt)
  B.pos = v(B.pos.x + (dx / d) * step, 0, B.pos.z + (dz / d) * step)
  crushAround(frontPoint(4.5), 1.5)
}

// ---------------------------------------------------------------- phases

function startTransition(to: number) {
  clearBossProjectiles()
  hideTelegraph()
  hideLane()
  B.attack = null
  B.walking = false
  B.state = 'transition'
  B.transitionTo = to
  B.t = 0
  B.pulseStage = 0
  for (const s of R.stars) setVisible(s, false)
  for (const h of R.hornParts) applyMat(h, M.vHorn)
}

function updateTransition(dt: number) {
  B.t += dt
  const core = () => bossCorePos()
  if (B.transitionTo === 2) {
    // WORLD CONSUMPTION — rocks fly into him, horns grow, a shield forms
    if (B.pulseStage === 0) {
      B.pulseStage = 1
      sfx('roar_big')
      B.pitchTarget = -30
      B.headPitchTarget = -25
      B.jawTarget = 30
      B.shake = 0.6
      banner('PHASE II — THE CONSUMPTION', 'Vorax devours the land to rebuild himself', 3)
      music('phase2')
      if (onPhase) onPhase(2)
    }
    if (B.pulseStage === 1 && B.t > 0.6) {
      B.pulseStage = 2
      for (let i = 0; i < 10; i++) {
        const a = rand(0, Math.PI * 2)
        const r = rand(8, 16)
        flyInto(v(B.pos.x + Math.cos(a) * r, 0.5, B.pos.z + Math.sin(a) * r), core, i % 2 ? M.rock : M.crystalPink, rand(1.2, 1.9), rand(0.6, 1.1))
      }
      crushAround(B.pos, 9)
    }
    B.hornScale = Math.min(1.4, B.hornScale + dt * 0.25)
    if (B.pulseStage === 2 && B.t > 2.2) {
      B.pulseStage = 3
      B.shieldUp = true
      B.shieldHits = 0
      G.shieldUp = true
      G.shieldHits = 0
      G.coreExposed = false
      setVisible(R.shield, true)
      sfx('shield_up')
      flash(core(), 9, M.vShield, 0.5)
      pip('A shield! Reflect his cannon with Volt — or hit it twice with fragments or Seed Bombs!', 3, 4.5)
    }
    if (B.t > 3.6) {
      B.jawTarget = 0
      B.pitchTarget = 0
      B.headPitchTarget = 0
      G.phase = 2
      G.bossLabel = 'VORAX — THE DEVOURER'
      B.attacksDone = 0
      B.sinceCannon = 9
      B.moveTo = pickWaypoint()
      B.state = 'move'
      setCorruptionRate(4)
    }
    return
  }
  // to phase 3 — collapse, absorb the corruption, rise as the Worldbreaker
  if (B.pulseStage === 0) {
    B.pulseStage = 1
    B.pitchTarget = 22
    B.headPitchTarget = 30
    sfx('roar', 1, 0.7)
    music(null)
    G.coreExposed = false
  }
  if (B.pulseStage === 1 && B.t > 1.4) {
    B.pulseStage = 2
    absorbAll(core)
    sfx('pulse_charge', 0.9, 0.8)
    banner('PHASE III — THE WORLDBREAKER', 'He absorbs the corruption into his body', 3.2)
    if (onPhase) onPhase(3)
  }
  if (B.pulseStage === 2 && B.t > 2.6) {
    B.pulseStage = 3
    B.scaleTarget = 1.3
    B.pitchTarget = -34
    B.headPitchTarget = -30
    B.jawTarget = 35
    sfx('roar_big', 1, 0.85)
    B.shake = 1.2
    for (const p of R.bodyParts) applyMat(p, M.vFinal)
    for (const c of R.cracks) setVisible(c, true)
    for (const s of R.spikes) setVisible(s, true)
    for (const e of R.eyes) applyMat(e, M.vEyeAngry)
    for (const h of R.hornParts) applyMat(h, M.vHornHot)
    flash(core(), 12, M.vCrack, 0.6)
    music('phase3')
  }
  if (B.t > 4.4) {
    B.pitchTarget = 0
    B.headPitchTarget = 0
    B.jawTarget = 0
    G.phase = 3
    G.coreExposed = true
    G.bossLabel = 'VORAX — THE WORLDBREAKER'
    B.attacksDone = 0
    B.state = 'idle'
    B.t = 0.6
    setCorruptionRate(2.2)
    pip('He is HUGE! His core is open — hit it with everything we have!', 3, 3.5)
  }
}

// ---------------------------------------------------------------- Extinction Pulse

function startPulse() {
  clearBossProjectiles()
  hideTelegraph()
  hideLane()
  B.attack = null
  B.walking = false
  B.state = 'pulse'
  B.t = 0
  B.pulseStage = 0
  B.ultimateLaunched = false
  for (const s of R.stars) setVisible(s, false)
}

function updatePulse(dt: number) {
  B.t += dt
  const pt = Transform.getOrNull(engine.PlayerEntity)
  if (pt) faceToward(pt.position, dt, 60)
  if (B.pulseStage === 0) {
    B.pulseStage = 1
    music('pulse')
    sfx('roar_big')
    B.pitchTarget = -48
    B.headPitchTarget = -35
    B.jawTarget = 38
    banner('EXTINCTION PULSE', 'Reflect it with Volt — or dodge and strike his heart', 3.2)
    pip('MOKI! SEND IT BACK! Become Volt and parry as it reaches you!', 4, 4.5)
    applyMat(R.core, M.vCoreHot)
    G.pulseCountdown = 4
  }
  if (B.pulseStage === 1) {
    G.pulseCountdown = Math.max(0, 4 - B.t)
    B.mouth = Math.min(3, B.mouth + dt * 0.8)
    B.shake = 0.3
    if (Math.random() < dt * 8) {
      const a = rand(0, Math.PI * 2)
      const r = rand(10, 18)
      flyInto(v(B.pos.x + Math.cos(a) * r, rand(0.5, 3), B.pos.z + Math.sin(a) * r), () => mouthPos(), M.crystalPink, 1.1, 0.4)
    }
    if (B.t >= 4) {
      B.pulseStage = 2
      B.ultimateLaunched = true
      fireBossProjectile('ultimate', mouthPos())
      B.mouth = 0
      B.jawTarget = 10
      B.pitchTarget = -20
      sfx('roar', 1, 0.8)
    }
  }
  // stage 2: waiting for the sphere — handled by the reflect (death) or miss handler
  if (B.pulseStage === 2 && B.t > 14 && !hasLiveUltimate()) enterExhausted()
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
    B.pulseStage = 0
  }
}

// ---------------------------------------------------------------- death

function startDying() {
  if (B.state === 'dying' || B.state === 'gone') return
  clearBossProjectiles()
  hideTelegraph()
  hideLane()
  B.state = 'dying'
  B.t = 0
  B.dyingStage = 0
  G.bossHp = 0
  G.coreExposed = false
  G.pulseCountdown = 0
  for (const s of R.stars) setVisible(s, false)
  if (onVictory) onVictory()
}

function updateDying(dt: number) {
  B.t += dt
  if (B.dyingStage === 0) {
    B.dyingStage = 1
    music(null)
    B.pitchTarget = 5
    B.headPitchTarget = 40
    B.jawTarget = 0
    applyMat(R.core, M.vCoreHot)
    for (const e of R.eyes) applyMat(e, M.white)
  }
  if (B.dyingStage === 1 && B.t > 1.2) {
    B.dyingStage = 2
    for (const c of R.cracks) {
      setVisible(c, true)
      applyMat(c, M.white)
    }
    sfx('armour_crack', 1, 0.6)
  }
  B.shake = Math.min(1.5, B.t * 0.35)
  if (B.dyingStage === 2 && B.t > 2.6) {
    B.dyingStage = 3
    sfx('armour_break', 1, 0.7)
    for (const o of R.orbit) setVisible(o, false)
    for (let i = 0; i < 8; i++) burst(pivotToWorld(v(rand(-2, 2), rand(0, 3), rand(0, 6))), 2, M.vArmour, 2, 0.6, 3, 2.5)
  }
  if (B.dyingStage === 3 && B.t > 3.8) {
    B.dyingStage = 4
    for (const h of R.horns) setVisible(h, false)
    for (const h of R.hornParts) setVisible(h, false)
    burst(headToWorld(v(0, 2, 0.5)), 14, M.vHornHot, 7, 0.4, 6, 1.6)
    sfx('shatter', 1, 0.7)
  }
  if (B.dyingStage === 4 && B.t > 5) {
    B.dyingStage = 5
    const c = bossCorePos()
    sfx('explosion', 1, 0.8)
    G.flashWhite = 0.9
    flash(c, 26, M.white, 1.1)
    for (const m of [M.crystalCyan, M.crystalPink, M.crystalGold, M.petalPink, M.bloom, M.vHorn]) burst(c, 8, m, 14, 0.5, 12, 2.2)
    shockRing(v(B.pos.x, 0.1, B.pos.z), 2, 48, 2.4, M.bloomRing, 0.8, 1.2)
    hideRig()
    B.state = 'gone'
    if (onRestore) onRestore()
  }
}

function hideRig() {
  B.y = -40
  Transform.getMutable(R.root).position = v(B.pos.x, -40, B.pos.z)
}

// ---------------------------------------------------------------- public flow

export function bossBeginIntro(skip: boolean) {
  resetBoss()
  B.state = 'intro'
  B.t = skip ? 1.6 : 0
  B.y = skip ? 0 : -12
  B.yaw = yawTo(INTRO_POS, v(32, 0, 10))
}

export function resetBoss() {
  B.state = 'hidden'
  B.pos = v(INTRO_POS.x, 0, INTRO_POS.z)
  B.y = -14
  B.yaw = 200
  B.scale = 1
  B.scaleTarget = 1
  B.pitch = 0
  B.pitchTarget = 0
  B.headPitch = 0
  B.headPitchTarget = 0
  B.jaw = 0
  B.jawTarget = 0
  B.mouth = 0
  B.hornScale = 1
  B.plates = [2, 2]
  B.shieldUp = false
  B.shieldHits = 0
  B.attack = null
  B.last = null
  B.attacksDone = 0
  B.attacksSinceMove = 0
  B.sinceCannon = 0
  B.firstAttack = true
  B.recoil = 0
  B.shake = 0
  B.spin = 0
  B.walking = false
  B.stunned = false
  B.tailLift = 0
  G.phase = 1
  G.bossHp = CFG.bossMaxHp
  G.armour = 4
  G.shieldUp = false
  G.shieldHits = 0
  G.coreExposed = false
  G.pulseCountdown = 0
  G.bossLabel = 'VORAX — THE GUARDIAN'
  for (const p of R.bodyParts) applyMat(p, M.vBody)
  for (let i = 0; i < 2; i++) {
    setVisible(R.plates[i], true)
    setVisible(R.plateTrim[i], true)
    applyMat(R.plates[i], M.vArmour)
  }
  setVisible(R.shield, false)
  for (const c of R.cracks) {
    setVisible(c, false)
    applyMat(c, M.vCrack)
  }
  for (const s of R.spikes) setVisible(s, false)
  for (const s of R.stars) setVisible(s, false)
  for (const h of R.horns) setVisible(h, true)
  for (const h of R.hornParts) {
    setVisible(h, true)
    applyMat(h, M.vHorn)
  }
  for (const o of R.orbit) setVisible(o, true)
  for (const e of R.eyes) applyMat(e, M.vEye)
  applyMat(R.core, M.vCore)
  hideTelegraph()
  hideLane()
  setCorruptionRate(0)
  Transform.getMutable(R.root).position = v(B.pos.x, B.y, B.pos.z)
}

function updateIntro(dt: number) {
  B.t += dt
  if (B.t < 2.2) {
    B.y = Math.min(0, -12 + (B.t / 2.2) * 12)
    B.shake = 0.6
    if (Math.random() < dt * 10) burst(v(B.pos.x + rand(-5, 5), 0.3, B.pos.z + rand(-5, 5)), 2, M.rock, 6, 0.5, 8)
    if (B.t < dt * 1.5) {
      sfx('roar_big')
      sfx('slam', 0.8, 0.7)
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
  }
  if (B.t > 3.8) {
    B.pitchTarget = 0
    B.headPitchTarget = 0
    B.state = 'idle'
    B.t = 0.6
  }
}

export function bossSystem(dt: number) {
  if (!R) return
  if (B.state === 'hidden' || B.state === 'gone') return
  const pt = Transform.getOrNull(engine.PlayerEntity)

  if (G.mode === 'fight' || B.state === 'dying') {
    switch (B.state) {
      case 'intro':
        updateIntro(dt)
        break
      case 'idle': {
        if (pt) faceToward(pt.position, dt, 120)
        B.t -= dt
        if (B.t <= 0) {
          if (B.attacksSinceMove >= (G.phase === 3 ? 2 : 3)) {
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
  B.shake = Math.max(0, B.shake - dt * 1.5)

  // tail spin for the sweep
  if (B.attack === 'tail' && B.sub === 'act') {
    const k = 1 - B.t / TIMING.tail.act
    B.spin = k * 360
  } else B.spin = smooth(B.spin, 0, 30, dt)

  // breathing / idle motion
  const breathe = Math.sin(G.now * 1.6) * 1.5
  if (B.walking) B.legPhase += dt * (B.attack === 'charge' ? 14 : 7)
  const legSwing = B.walking ? Math.sin(B.legPhase) * 22 : 0
  if (B.walking && B.attack !== 'charge') {
    if (Math.sin(B.legPhase) * Math.sin(B.legPhase - dt * 7) < 0) {
      sfx('stomp', 0.7, rand(0.9, 1.1))
      burst(frontPoint(4), 2, M.path, 3, 0.3, 2, 0.6)
    }
  }

  const root = Transform.getMutable(R.root)
  root.position = rootPos()
  root.rotation = yawQ()
  root.scale = v(B.scale, B.scale, B.scale)
  Transform.getMutable(R.pivot).rotation = Quaternion.fromEulerDegrees(B.pitch + B.recoil * -8 + breathe * 0.4, 0, 0)
  Transform.getMutable(R.head).rotation = Quaternion.fromEulerDegrees(B.headPitch + breathe, Math.sin(G.now * 0.7) * 6, 0)
  Transform.getMutable(R.jaw).rotation = Quaternion.fromEulerDegrees(B.jaw, 0, 0)
  Transform.getMutable(R.frontLegs[0]).rotation = Quaternion.fromEulerDegrees(legSwing - B.pitch * 0.6, 0, 0)
  Transform.getMutable(R.frontLegs[1]).rotation = Quaternion.fromEulerDegrees(-legSwing - B.pitch * 0.6, 0, 0)
  Transform.getMutable(R.backLegs[0]).rotation = Quaternion.fromEulerDegrees(-legSwing * 0.8, 0, 0)
  Transform.getMutable(R.backLegs[1]).rotation = Quaternion.fromEulerDegrees(legSwing * 0.8, 0, 0)
  for (let i = 0; i < R.tail.length; i++) {
    const sway = Math.sin(G.now * 1.8 - i * 0.6) * (B.attack === 'tail' && B.sub === 'act' ? 4 : 9)
    const lift = B.tailLift * 8 - 4
    Transform.getMutable(R.tail[i]).rotation = Quaternion.fromEulerDegrees(i === 0 ? -lift - 10 : lift * 0.4, sway, 0)
  }
  const m = Math.max(0.001, B.mouth)
  Transform.getMutable(R.mouthGlow).scale = v(m, m, m)
  for (const h of R.horns) Transform.getMutable(h).scale = v(B.hornScale, B.hornScale, B.hornScale)
  // orbiting fragments
  for (let i = 0; i < R.orbit.length; i++) {
    const a = G.now * 0.9 + (i * Math.PI * 2) / R.orbit.length
    const tr = Transform.getMutable(R.orbit[i])
    tr.position = v(Math.cos(a) * 4.2, 3.2 + Math.sin(G.now * 2 + i) * 0.5, 3 + Math.sin(a) * 4.2)
    tr.rotation = Quaternion.fromEulerDegrees(G.now * 40 + i * 30, G.now * 60, 0)
  }
  // core pulse
  const cs = 2.2 * (1 + Math.sin(G.now * (G.coreExposed ? 8 : 3)) * (G.coreExposed ? 0.12 : 0.05))
  Transform.getMutable(R.core).scale = v(cs, cs, cs)
  // shield shimmer
  if (B.shieldUp) {
    const s = 9.4 * (1 + Math.sin(G.now * 4) * 0.02)
    Transform.getMutable(R.shield).scale = v(s, s, s)
  }
  // dizzy stars
  if (B.stunned || B.state === 'exhausted') {
    for (let i = 0; i < R.stars.length; i++) {
      const a = G.now * 4 + (i * Math.PI * 2) / 3
      Transform.getMutable(R.stars[i]).position = v(Math.cos(a) * 1.6, 2.4, 1 + Math.sin(a) * 1.6)
    }
  }
  // telegraph pulse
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
  const mid = v((from.x + to.x) / 2, 0.08, (from.z + to.z) / 2)
  const len = hdist(from, to) + 6
  const tr = Transform.getMutable(lane)
  tr.position = mid
  tr.rotation = Quaternion.fromEulerDegrees(0, yawTo(from, to), 0)
  tr.scale = v(7 * B.scale, 0.06, len)
  setVisible(lane, true)
}
function hideLane() {
  setVisible(lane, false)
}
