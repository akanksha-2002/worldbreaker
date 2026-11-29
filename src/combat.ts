// Fragments, throwing, Vorax's projectiles and Volt reflection.
import { engine, Entity, Transform } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { M, MatDef, applyMat, spawn, setVisible, v, rand, groundHeight, hdist, clampToArena } from './util'
import { G, CFG, FragKind, addEnergy, pip } from './state'
import { burst, flash, popup, shockRing } from './effects'
import { sfx } from './audio'
import { bossTargets, bossTakeHit, BossTarget, HitKind } from './boss'
import { hurtPlayer, voltFieldAge, voltFieldActive, markFormUsed } from './player'

// ---------------------------------------------------------------- fragments on the ground

type Fragment = { e: Entity; kind: FragKind; pos: Vector3; t: number; life: number }
const fragments: Fragment[] = []
const MAX_FRAGMENTS = 16

function fragMat(kind: FragKind): MatDef {
  return kind === 'crystal' ? M.crystalCyan : kind === 'seed' ? M.seed : M.rock
}

function makeFragMesh(kind: FragKind, pos: Vector3, parent?: Entity): Entity {
  if (kind === 'seed') return spawn({ shape: 'sphere', pos, scale: 0.7, m: M.seed, parent })
  if (kind === 'crystal') return spawn({ shape: 'box', pos, scale: v(0.45, 0.8, 0.45), euler: [30, 0, 30], m: M.crystalCyan, parent })
  return spawn({ shape: 'box', pos, scale: v(0.75, 0.6, 0.65), euler: [20, 30, 10], m: M.rock, parent })
}

export function spawnFragment(kind: FragKind, at: Vector3, pop = false) {
  const p = clampToArena(at, 1)
  const y = groundHeight(p.x, p.z) + 0.55
  if (fragments.length >= MAX_FRAGMENTS) {
    const old = fragments.shift()
    if (old) engine.removeEntity(old.e)
  }
  const e = makeFragMesh(kind, v(p.x, y, p.z))
  fragments.push({ e, kind, pos: v(p.x, y, p.z), t: pop ? -0.4 : rand(0, 5), life: 60 })
}

export function nearestFragment(p: Vector3, reach = 2.6): Fragment | null {
  let best: Fragment | null = null
  let bd = reach
  for (const f of fragments) {
    const d = hdist(p, f.pos)
    if (d < bd && Math.abs(p.y + 0.5 - f.pos.y) < 2.2) {
      bd = d
      best = f
    }
  }
  return best
}

export function takeFragment(f: Fragment) {
  const i = fragments.indexOf(f)
  if (i >= 0) fragments.splice(i, 1)
  engine.removeEntity(f.e)
}

export function fragmentCount() {
  return fragments.length
}

// ---------------------------------------------------------------- carried fragment visual

let carryEntity: Entity | null = null
let carryKind: FragKind | null = null
let carryGlow = false

export function updateCarryVisual(dt: number) {
  const want = G.carry ? G.carry.kind : null
  if (want !== carryKind) {
    if (carryEntity) engine.removeEntity(carryEntity)
    carryEntity = null
    carryKind = want
    if (want) {
      carryEntity = makeFragMesh(want, v(0.65, 2.0, 0.1), engine.PlayerEntity)
      carryGlow = false
    }
  }
  if (carryEntity) {
    const t = Transform.getMutable(carryEntity)
    t.position = v(0.65, 2.0 + Math.sin(G.now * 4) * 0.1, 0.1)
    t.rotation = Quaternion.fromEulerDegrees(G.now * 90, G.now * 140, 0)
    const glow = G.energy >= CFG.enhanceCost && G.carry?.kind !== 'seed'
    if (glow !== carryGlow) {
      carryGlow = glow
      applyMat(carryEntity, glow ? M.crystalGold : fragMat(carryKind!))
    }
  }
}

// ---------------------------------------------------------------- player projectiles

type PKind = FragKind | 'reflect' | 'bolt' | 'ultimate'
type PProj = {
  e: Entity
  kind: PKind
  pos: Vector3
  vel: Vector3.MutableVector3
  speed: number
  target: BossTarget['id'] | null
  dmg: number
  armour: number
  enhanced: boolean
  life: number
}
const pprojs: PProj[] = []

function camForward(): Vector3 {
  const cam = Transform.getOrNull(engine.CameraEntity)
  if (!cam) return v(0, 0, 1)
  return Vector3.normalize(Vector3.rotate(Vector3.Forward(), cam.rotation))
}

/** Pick the boss target closest to where the player is aiming (aim assist). */
function assistTarget(from: Vector3, dir: Vector3, maxAngle: number): BossTarget | null {
  const cam = Transform.getOrNull(engine.CameraEntity)
  const eye = cam ? cam.position : from
  let best: BossTarget | null = null
  let bestA = maxAngle
  for (const t of bossTargets()) {
    if (t.id === 'body') continue
    const to = Vector3.normalize(Vector3.subtract(t.pos, eye))
    const a = (Math.acos(Math.max(-1, Math.min(1, Vector3.dot(to, dir)))) * 180) / Math.PI
    // prefer high-priority targets slightly
    const score = a - t.priority * 3
    if (score < bestA) {
      bestA = score
      best = t
    }
  }
  return best
}

export function throwCarried() {
  if (!G.carry) return
  const pt = Transform.get(engine.PlayerEntity)
  const from = v(pt.position.x, pt.position.y + 1.9, pt.position.z)
  const dir = camForward()
  const kind = G.carry.kind
  let enhanced = false
  if (kind !== 'seed' && G.energy >= CFG.enhanceCost) {
    enhanced = true
    G.energy -= CFG.enhanceCost
  }
  const tgt = assistTarget(from, dir, 32)
  const e = makeFragMesh(kind, from)
  if (enhanced) applyMat(e, M.crystalGold)
  const speed = 30
  pprojs.push({
    e,
    kind,
    pos: from,
    vel: Vector3.scale(dir, speed),
    speed,
    target: tgt ? tgt.id : null,
    dmg: kind === 'seed' ? CFG.dmgSeed : enhanced ? CFG.dmgEnhanced : CFG.dmgFragment,
    armour: enhanced ? 2 : 1,
    enhanced,
    life: 2.2
  })
  G.carry = null
  G.stats.throws++
  sfx('throw', 0.9, enhanced ? 0.85 : 1)
}

export function fireDischarge() {
  const pt = Transform.get(engine.PlayerEntity)
  const from = v(pt.position.x, pt.position.y + 1.4, pt.position.z)
  const dir = camForward()
  const tgt = assistTarget(from, dir, 60)
  const e = spawn({ shape: 'sphere', pos: from, scale: 0.9, m: M.projReflect })
  pprojs.push({ e, kind: 'bolt', pos: from, vel: Vector3.scale(dir, 34), speed: 34, target: tgt ? tgt.id : 'core', dmg: CFG.dmgDischarge, armour: 1, enhanced: true, life: 2 })
  G.stats.discharges++
  G.stats.counters++
  sfx('discharge')
  flash(from, 2.4, M.projReflect, 0.3)
}

function launchReflect(at: Vector3, ultimate: boolean) {
  const e = spawn({ shape: 'sphere', pos: at, scale: ultimate ? 3.2 : 1.6, m: M.projReflect })
  const targets = bossTargets()
  const shield = targets.find((t) => t.id === 'shield')
  pprojs.push({
    e,
    kind: ultimate ? 'ultimate' : 'reflect',
    pos: v(at.x, at.y, at.z),
    vel: v(0, 6, 0),
    speed: ultimate ? 26 : 32,
    target: shield ? 'shield' : 'core',
    dmg: ultimate ? 999 : CFG.dmgReflect,
    armour: 2,
    enhanced: true,
    life: 4
  })
}

function segmentHitsSphere(a: Vector3, b: Vector3, c: Vector3, r: number): boolean {
  const ab = Vector3.subtract(b, a)
  const ac = Vector3.subtract(c, a)
  const len2 = Vector3.dot(ab, ab)
  const t = len2 > 0 ? Math.max(0, Math.min(1, Vector3.dot(ac, ab) / len2)) : 0
  const closest = Vector3.add(a, Vector3.scale(ab, t))
  return Vector3.distanceSquared(closest, c) <= r * r
}

function updatePlayerProjectiles(dt: number) {
  for (let i = pprojs.length - 1; i >= 0; i--) {
    const p = pprojs[i]
    p.life -= dt
    const targets = bossTargets()
    if (p.target) {
      const t = targets.find((x) => x.id === p.target) ?? targets.find((x) => x.id === 'core') ?? targets.find((x) => x.id !== 'body')
      if (t) {
        const want = Vector3.scale(Vector3.normalize(Vector3.subtract(t.pos, p.pos)), p.speed)
        const k = Math.min(1, dt * (p.kind === 'reflect' || p.kind === 'ultimate' ? 6 : 9))
        p.vel = Vector3.lerp(p.vel, want, k)
      }
    } else if (p.kind !== 'bolt') {
      p.vel.y -= 5 * dt
    }
    const prev = v(p.pos.x, p.pos.y, p.pos.z)
    p.pos = Vector3.add(p.pos, Vector3.scale(p.vel, dt))
    const tr = Transform.getMutable(p.e)
    tr.position = v(p.pos.x, p.pos.y, p.pos.z)
    tr.rotation = Quaternion.fromEulerDegrees(G.now * 720, G.now * 500, 0)

    let done = false
    for (const t of targets) {
      if (segmentHitsSphere(prev, p.pos, t.pos, t.r + (p.target ? 0.6 : 0.3))) {
        const hk: HitKind = p.kind === 'ultimate' ? 'ultimate' : p.kind === 'reflect' ? 'reflect' : p.kind === 'bolt' ? 'bolt' : p.kind === 'seed' ? 'seed' : 'fragment'
        bossTakeHit({ kind: hk, dmg: p.dmg, armour: p.armour, target: t.id, pos: p.pos, enhanced: p.enhanced })
        done = true
        break
      }
    }
    if (!done) {
      const g = groundHeight(p.pos.x, p.pos.z)
      if (p.pos.y < g + 0.2 || p.life <= 0) {
        done = true
        // missed fragments land and can be picked up again
        if (p.kind === 'rock' || p.kind === 'crystal' || p.kind === 'seed') {
          spawnFragment(p.kind, p.pos)
          burst(v(p.pos.x, g + 0.3, p.pos.z), 4, fragMat(p.kind), 3, 0.25, 4)
          sfx('clank', 0.6)
        }
      }
    }
    if (done) {
      engine.removeEntity(p.e)
      pprojs.splice(i, 1)
    }
  }
}

// ---------------------------------------------------------------- Vorax projectiles

export type BKind = 'small' | 'big' | 'ultimate'
type BProj = { e: Entity; kind: BKind; pos: Vector3; vel: Vector3; speed: number; homingDist: number; turn: number; life: number; radius: number }
const bprojs: BProj[] = []
let onUltimateMissed: (() => void) | null = null

export function setUltimateMissHandler(fn: () => void) {
  onUltimateMissed = fn
}

export function fireBossProjectile(kind: BKind, from: Vector3) {
  const radius = kind === 'small' ? 0.55 : kind === 'big' ? 1.3 : 2.6
  const e = spawn({ shape: 'sphere', pos: from, scale: radius * 2, m: kind === 'small' ? M.projSmall : kind === 'big' ? M.projBig : M.projUltimate })
  const chest = playerChest()
  const dir = Vector3.normalize(Vector3.subtract(chest, from))
  const speed = kind === 'small' ? 13 : kind === 'big' ? 10 : 8.5
  bprojs.push({
    e,
    kind,
    pos: v(from.x, from.y, from.z),
    vel: Vector3.scale(dir, speed),
    speed,
    homingDist: kind === 'small' ? 5 : kind === 'big' ? 7 : 9,
    turn: kind === 'small' ? 1.6 : kind === 'big' ? 2.2 : 1.8,
    life: kind === 'ultimate' ? 9 : 6,
    radius
  })
  sfx('projectile', 0.8, kind === 'small' ? 1.3 : kind === 'big' ? 0.9 : 0.6)
}

export function playerChest(): Vector3 {
  const pt = Transform.getOrNull(engine.PlayerEntity)
  if (!pt) return v(32, 1, 10)
  return v(pt.position.x, pt.position.y + 1.1, pt.position.z)
}

function closestOnSegment(a: Vector3, b: Vector3, c: Vector3): number {
  const ab = Vector3.subtract(b, a)
  const len2 = Vector3.dot(ab, ab)
  const t = len2 > 0 ? Math.max(0, Math.min(1, Vector3.dot(Vector3.subtract(c, a), ab) / len2)) : 0
  return Vector3.distance(Vector3.add(a, Vector3.scale(ab, t)), c)
}

function explodeUltimate(at: Vector3) {
  const pt = Transform.getOrNull(engine.PlayerEntity)
  sfx('explosion')
  flash(at, 9, M.projUltimate, 0.6)
  shockRing(v(at.x, groundHeight(at.x, at.z), at.z), 1, 9, 0.7, M.shock, 0.6, 1)
  burst(at, 16, M.projSmall, 9, 0.5, 9)
  if (pt && Vector3.distance(v(pt.position.x, pt.position.y + 1, pt.position.z), at) < 4.8) hurtPlayer('pulse', at)
  if (onUltimateMissed) onUltimateMissed()
}

function updateBossProjectiles(dt: number) {
  const chest = playerChest()
  const fieldActive = voltFieldActive()
  const age = voltFieldAge()
  for (let i = bprojs.length - 1; i >= 0; i--) {
    const b = bprojs[i]
    b.life -= dt
    const toP = Vector3.subtract(chest, b.pos)
    const dist = Vector3.length(toP)
    if (dist > b.homingDist) {
      const want = Vector3.scale(Vector3.normalize(toP), b.speed)
      b.vel = Vector3.lerp(b.vel, want, Math.min(1, dt * b.turn))
      b.vel = Vector3.scale(Vector3.normalize(b.vel), b.speed)
    }
    const prev = v(b.pos.x, b.pos.y, b.pos.z)
    b.pos = Vector3.add(b.pos, Vector3.scale(b.vel, dt))
    const tr = Transform.getMutable(b.e)
    tr.position = v(b.pos.x, b.pos.y, b.pos.z)
    const pulse = b.radius * 2 * (1 + Math.sin(G.now * 20) * 0.08)
    tr.scale = v(pulse, pulse, pulse)

    const near = closestOnSegment(prev, b.pos, chest)
    let resolved = false
    // Volt field interception
    if (fieldActive && near < b.radius + 1.6) {
      const perfectStart = b.kind === 'ultimate' ? 0.12 : CFG.perfectStart
      const perfectEnd = b.kind === 'ultimate' ? 0.78 : CFG.perfectEnd
      const perfect = age >= perfectStart && age <= perfectEnd
      markFormUsed('volt')
      if (b.kind === 'small') {
        addEnergy(8)
        G.stats.absorbs++
        sfx('absorb')
        popup(v(b.pos.x, b.pos.y + 0.8, b.pos.z), 'ABSORBED +8', Color4.fromHexString('#9FE8FF'), 2.6)
        flash(b.pos, 1.4, M.voltPerfect, 0.25)
        resolved = true
      } else if (perfect) {
        G.stats.perfect++
        G.stats.reflections++
        G.stats.counters++
        sfx('perfect')
        G.flashWhite = 0.25
        flash(b.pos, 4, M.voltPerfect, 0.35)
        popup(v(b.pos.x, b.pos.y + 1.4, b.pos.z), 'PERFECT!', Color4.fromHexString('#FFFFFF'), 6, 1.4)
        launchReflect(b.pos, b.kind === 'ultimate')
        if (b.kind === 'ultimate') pip('YES! Ride it home, Moki!', 3, 2.5)
        resolved = true
      } else if (b.kind === 'big') {
        addEnergy(5)
        sfx('parry')
        popup(v(b.pos.x, b.pos.y + 1, b.pos.z), 'BLOCKED', Color4.fromHexString('#9FE8FF'), 3.5)
        pip('Blocked! Parry a moment later — right as it reaches you — to send it back!', 2, 3.5)
        flash(b.pos, 2.5, M.voltField, 0.3)
        resolved = true
      }
      // an imperfect parry on the ultimate does nothing: dodge it!
    }
    if (!resolved && near < b.radius + 0.6) {
      if (b.kind === 'ultimate') explodeUltimate(b.pos)
      else {
        hurtPlayer(b.kind === 'big' ? 'cannon' : 'barrage', b.pos)
        burst(b.pos, 6, b.kind === 'big' ? M.projBig : M.projSmall, 5, 0.3, 5)
      }
      resolved = true
    }
    if (!resolved) {
      const g = groundHeight(b.pos.x, b.pos.z)
      if (b.pos.y < g + b.radius * 0.5 || b.life <= 0) {
        if (b.kind === 'ultimate') explodeUltimate(v(b.pos.x, g + 1, b.pos.z))
        else {
          burst(v(b.pos.x, g + 0.3, b.pos.z), 5, b.kind === 'big' ? M.projBig : M.projSmall, 4, 0.3, 4)
          sfx('impact', 0.5, 1.3)
          // projectiles that miss leave a little debris to throw back
          if (b.kind === 'big') spawnFragment('crystal', v(b.pos.x, 0, b.pos.z))
        }
        resolved = true
      }
    }
    if (resolved) {
      engine.removeEntity(b.e)
      bprojs.splice(i, 1)
    }
  }
}

export function hasLiveUltimate() {
  return bprojs.some((b) => b.kind === 'ultimate') || pprojs.some((p) => p.kind === 'ultimate')
}

export function clearCombat() {
  for (const f of fragments.splice(0)) engine.removeEntity(f.e)
  for (const p of pprojs.splice(0)) engine.removeEntity(p.e)
  for (const b of bprojs.splice(0)) engine.removeEntity(b.e)
}

export function clearBossProjectiles() {
  for (const b of bprojs.splice(0)) {
    burst(b.pos, 4, M.projSmall, 3, 0.3, 3)
    engine.removeEntity(b.e)
  }
}

export function combatSystem(dt: number) {
  for (const f of fragments) {
    f.t += dt
    f.life -= dt
    const tr = Transform.getMutable(f.e)
    const popUp = f.t < 0 ? Math.sin(((f.t + 0.4) / 0.4) * Math.PI) * 1.2 : 0
    tr.position = v(f.pos.x, f.pos.y + Math.sin(f.t * 2.5) * 0.12 + popUp, f.pos.z)
    tr.rotation = Quaternion.fromEulerDegrees(20, f.t * 60, 10)
  }
  updateCarryVisual(dt)
  updatePlayerProjectiles(dt)
  updateBossProjectiles(dt)
}

export function setFragmentsVisible(visible: boolean) {
  for (const f of fragments) setVisible(f.e, visible)
}
