// Fragments, throwing, Vorax's projectiles and Volt reflection.
import { lightFlash, setBallLight } from './atmosphere'
import { ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace, engine, Entity, Transform } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { M, MatDef, applyMat, spawn, setVisible, v, rand, groundHeight, hdist, clampToArena, ARENA, stoneChunk, SPARK_TEX } from './util'
import { model, hasModel } from './assets'
import { G, CFG, FragKind, addEnergy, pip, guide } from './state'
import { burst, flash, popup, shockRing, disc } from './effects'
import { sfx } from './audio'
import { bossTargets, bossTakeHit, BossTarget, HitKind, bossCorePos } from './boss'
import { hurtPlayer, voltFieldAge, voltFieldActive, markFormUsed } from './player'

// ---------------------------------------------------------------- trails

type Trail = { parts: Entity[]; hist: Vector3[] }

function makeTrail(at: Vector3, n: number, size: number, m: MatDef): Trail {
  const parts: Entity[] = []
  for (let i = 0; i < n; i++) parts.push(spawn({ shape: 'sphere', pos: at, scale: size * (1 - i / (n + 1)), m }))
  return { parts, hist: [] }
}

function updateTrail(t: Trail, pos: Vector3) {
  t.hist.unshift(v(pos.x, pos.y, pos.z))
  if (t.hist.length > t.parts.length * 2 + 2) t.hist.pop()
  for (let i = 0; i < t.parts.length; i++) {
    const p = t.hist[Math.min(t.hist.length - 1, (i + 1) * 2)]
    Transform.getMutable(t.parts[i]).position = p
  }
}

function recolorTrail(t: Trail, m: MatDef) {
  for (const p of t.parts) applyMat(p, m)
}

function removeTrail(t: Trail) {
  for (const p of t.parts) engine.removeEntity(p)
}

// ---------------------------------------------------------------- fragments on the ground

type Fragment = { e: Entity; kind: FragKind; pos: Vector3; t: number }
const fragments: Fragment[] = []
const MAX_FRAGMENTS = 18
let fragFrame = 0
const LOOSE_MIN = 9 // always this many throwable blocks lying around the battlefield
let looseTimer = 0

/** Keeps the battlefield stocked with loose blocks (they also pop out of the ground mid-fight). */
function maintainLoose(dt: number) {
  if (G.mode !== 'fight') return
  looseTimer -= dt
  if (looseTimer > 0 || fragments.length >= LOOSE_MIN) return
  looseTimer = fragments.length < 4 ? 0.4 : 1.6
  const pt = Transform.getOrNull(engine.PlayerEntity)
  const bp = bossCorePos()
  for (let tries = 0; tries < 12; tries++) {
    const p = v(rand(ARENA.minX + 2, ARENA.maxX - 2), 0, rand(ARENA.minZ + 2, ARENA.maxZ - 2))
    if (hdist(p, bp) < 8) continue
    if (pt && hdist(p, pt.position) < 3) continue
    spawnFragment('rock', p, true)
    burst(v(p.x, 0.3, p.z), 5, M.dust, 3, 0.4, 3, 0.7)
    return
  }
}

function fragMat(kind: FragKind): MatDef {
  return kind === 'crystal' ? M.crystalCyan : M.rock
}

/** Throwable terrain fragment: a basalt chunk (the molten wall model) or a primitive fallback. */
function makeFragMesh(kind: FragKind, pos: Vector3, parent?: Entity): Entity {
  if (hasModel('stoneBlock')) {
    const holder = spawn({ pos, scale: v(0.95, 0.95, 0.95), euler: [rand(-15, 15), rand(0, 360), rand(-15, 15)], parent })
    model('stoneBlock', holder)
    return holder
  }
  if (kind === 'crystal') return spawn({ shape: 'box', pos, scale: v(0.45, 0.8, 0.45), euler: [30, 0, 30], m: M.crystalCyan, parent })
  return stoneChunk({ pos, scale: v(0.75, 0.6, 0.65), parent })
}

/** Removes an entity and any model children it holds. */
function kill(e: Entity) {
  engine.removeEntityWithChildren(e)
}

export function spawnFragment(kind: FragKind, at: Vector3, pop = false) {
  const p = clampToArena(at, 1)
  const y = groundHeight(p.x, p.z) + 0.55
  if (fragments.length >= MAX_FRAGMENTS) {
    const old = fragments.shift()
    if (old) kill(old.e)
  }
  const e = makeFragMesh(kind, v(p.x, y, p.z))
  fragments.push({ e, kind, pos: v(p.x, y, p.z), t: pop ? -0.4 : rand(0, 5) })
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

/** Picking up: the chunk flies from the floor up to Moki's shoulder. */
type Lift = { e: Entity; from: Vector3; t: number }
const lifts: Lift[] = []
export function takeFragment(f: Fragment) {
  const i = fragments.indexOf(f)
  if (i >= 0) fragments.splice(i, 1)
  lifts.push({ e: f.e, from: v(f.pos.x, f.pos.y, f.pos.z), t: 0 })
  burst(v(f.pos.x, f.pos.y, f.pos.z), 4, M.dust, 2, 0.25, 3, 0.6)
}
function updateLifts(dt: number) {
  const pt = Transform.getOrNull(engine.PlayerEntity)
  for (let i = lifts.length - 1; i >= 0; i--) {
    const l = lifts[i]
    l.t += dt / 0.22
    const to = pt ? v(pt.position.x, pt.position.y + 1.75, pt.position.z) : l.from
    const k = Math.min(1, l.t)
    const e = 1 - (1 - k) * (1 - k)
    const tr = Transform.getMutable(l.e)
    tr.position = v(l.from.x + (to.x - l.from.x) * e, l.from.y + (to.y - l.from.y) * e + Math.sin(k * Math.PI) * 0.6, l.from.z + (to.z - l.from.z) * e)
    if (k >= 1) {
      kill(l.e)
      lifts.splice(i, 1)
    }
  }
}

// ---------------------------------------------------------------- carried fragment visual

let carryEntity: Entity | null = null
let carryKind: FragKind | null = null
let carryGlow = false

function updateCarryVisual() {
  const want = G.carry ? G.carry.kind : null
  if (want !== carryKind) {
    if (carryEntity) kill(carryEntity)
    carryEntity = null
    carryKind = want
    if (want) {
      carryEntity = makeFragMesh(want, v(0.65, 2.0, 0.1), engine.PlayerEntity)
      carryGlow = false
    }
  }
  if (carryEntity) {
    const t = Transform.getMutable(carryEntity)
    // held low over the right shoulder so it never blocks the camera
    t.position = v(0.55, 1.75 + Math.sin(G.now * 4) * 0.06, -0.15)
    t.rotation = Quaternion.fromEulerDegrees(G.now * 90, G.now * 140, 0)
    t.scale = hasModel('stoneBlock') ? v(0.5, 0.5, 0.5) : carryKind === 'crystal' ? v(0.25, 0.45, 0.25) : v(0.4, 0.32, 0.35)
    const glow = G.energy >= CFG.enhanceCost
    if (glow !== carryGlow) {
      carryGlow = glow
      if (!hasModel('stoneBlock')) applyMat(carryEntity, glow ? M.crystalGold : fragMat(carryKind!))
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
  trail: Trail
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
    const score = a - t.priority * 3
    if (score < bestA) {
      bestA = score
      best = t
    }
  }
  return best
}

/**
 * Third-person cameras look down at the player, so throws often aim below a 7 m tall boss.
 * If the player is facing Vorax horizontally (within 50 degrees) we home onto his weak point.
 */
function facingAssist(from: Vector3, dir: Vector3): BossTarget | null {
  const ts = bossTargets().filter((t) => t.id !== 'body').sort((a, b) => b.priority - a.priority)
  if (!ts.length) return null
  const t = ts[0]
  const hx = t.pos.x - from.x
  const hz = t.pos.z - from.z
  const hl = Math.hypot(hx, hz)
  const dl = Math.hypot(dir.x, dir.z)
  if (hl < 0.1 || dl < 0.1) return t
  const cos = (hx * dir.x + hz * dir.z) / (hl * dl)
  return cos > Math.cos((50 * Math.PI) / 180) && hl < 45 ? t : null
}

export function throwCarried(charged = false) {
  if (!G.carry) return
  const pt = Transform.get(engine.PlayerEntity)
  const from = v(pt.position.x, pt.position.y + 1.9, pt.position.z)
  const dir = camForward()
  const kind = G.carry.kind
  let enhanced = false
  if (G.energy >= CFG.enhanceCost) {
    enhanced = true
    G.energy -= CFG.enhanceCost
  }
  const tgt = assistTarget(from, dir, 32) ?? facingAssist(from, dir)
  const e = makeFragMesh(kind, from)
  if (charged) {
    Transform.getMutable(e).scale = Vector3.scale(Transform.get(e).scale, 1.4)
    spawn({ shape: 'sphere', parent: e, scale: 1.5, m: M.trailGold })
    lightFlash(from, Color3.create(1, 0.75, 0.35), 30000, 0.25)
  }
  if (enhanced) {
    if (hasModel('stoneBlock')) spawn({ shape: 'sphere', parent: e, scale: 1.4, m: M.trailGold })
    else applyMat(e, M.crystalGold)
  }
  const speed = charged ? 40 : 32
  const base = enhanced ? CFG.dmgEnhanced : CFG.dmgFragment
  pprojs.push({
    e,
    kind,
    pos: from,
    vel: Vector3.scale(dir, speed),
    speed,
    target: tgt ? tgt.id : null,
    dmg: charged ? Math.round(base * 1.6) : base,
    armour: enhanced || charged ? 2 : 1,
    enhanced,
    life: 2.2,
    trail: makeTrail(from, 4, enhanced || charged ? 0.45 : 0.3, enhanced || charged ? M.trailGold : M.dust)
  })
  G.carry = null
  G.stats.throws++
  sfx('throw', 0.9, enhanced ? 0.85 : 1)
  flash(from, 0.9, enhanced ? M.goldGlow : M.dust, 0.15)
}

export function fireDischarge() {
  const pt = Transform.get(engine.PlayerEntity)
  const from = v(pt.position.x, pt.position.y + 1.4, pt.position.z)
  const dir = camForward()
  const tgt = assistTarget(from, dir, 70)
  const e = spawn({ shape: 'sphere', pos: from, scale: 0.9, m: M.projReflect })
  pprojs.push({
    e,
    kind: 'bolt',
    pos: from,
    vel: Vector3.scale(dir, 34),
    speed: 34,
    target: tgt ? tgt.id : 'core',
    dmg: CFG.dmgDischarge,
    armour: 1,
    enhanced: true,
    life: 2,
    trail: makeTrail(from, 6, 0.6, M.trailBlue)
  })
  G.stats.discharges++
  G.stats.counters++
  sfx('discharge')
  flash(from, 2.4, M.projReflect, 0.3)
}

function launchReflect(at: Vector3, ultimate: boolean, oldTrail: Trail) {
  const size = ultimate ? 4.4 : 2.4
  const e = spawn({ pos: at })
  const holder = spawn({ parent: e, scale: size })
  if (!model('energyBall', holder)) spawn({ shape: 'sphere', parent: holder, m: M.projReflect })
  spawn({ shape: 'sphere', parent: e, scale: size * 1.25, m: M.voltField })
  recolorTrail(oldTrail, M.trailBlue)
  pprojs.push({
    e,
    kind: ultimate ? 'ultimate' : 'reflect',
    pos: v(at.x, at.y, at.z),
    vel: v(0, 6, 0),
    speed: ultimate ? 26 : 32,
    target: 'core',
    dmg: ultimate ? 999 : CFG.dmgReflect,
    armour: 2,
    enhanced: true,
    life: 4,
    trail: oldTrail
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
    updateTrail(p.trail, p.pos)

    let done = false
    for (const t of targets) {
      if (segmentHitsSphere(prev, p.pos, t.pos, t.r + (p.target ? 0.6 : 0.3))) {
        const hk: HitKind = p.kind === 'ultimate' ? 'ultimate' : p.kind === 'reflect' ? 'reflect' : p.kind === 'bolt' ? 'bolt' : 'fragment'
        bossTakeHit({ kind: hk, dmg: p.dmg, armour: p.armour, target: t.id, pos: p.pos, enhanced: p.enhanced })
        done = true
        break
      }
    }
    if (!done) {
      const g = groundHeight(p.pos.x, p.pos.z)
      if (p.pos.y < g + 0.2 || p.life <= 0) {
        done = true
        if (p.kind === 'rock' || p.kind === 'crystal') {
          spawnFragment(p.kind, p.pos)
          burst(v(p.pos.x, g + 0.3, p.pos.z), 4, fragMat(p.kind), 3, 0.25, 4)
          sfx('clank', 0.6)
        }
      }
    }
    if (done) {
      kill(p.e)
      removeTrail(p.trail)
      pprojs.splice(i, 1)
    }
  }
}

// ---------------------------------------------------------------- Vorax projectiles

export type BKind = 'big' | 'ultimate'
type BProj = {
  root: Entity
  parts: Entity[]
  shell: Entity
  shards: Entity[]
  kind: BKind
  pos: Vector3
  vel: Vector3
  speed: number
  cur: number // current rolling speed (ramps up to speed)
  bounced: boolean
  homingDist: number
  turn: number
  life: number
  radius: number
  trail: Trail
  rolling: boolean
  roll: number
  lastScorch: number
}
const bprojs: BProj[] = []
let onUltimateMissed: (() => void) | null = null

export function setUltimateMissHandler(fn: () => void) {
  onUltimateMissed = fn
}

/**
 * 'big' = Devourer's Cannon: a large energy ball that drops from his jaw and ROLLS along the
 * floor after the player, scorching a trail (reflect it with Volt). 'ultimate' = the
 * Extinction Pulse sphere, which flies.
 * Both are layered: hot core (or the energyBall model) + shell + orbiting shards + trail.
 */
export function fireBossProjectile(kind: BKind, from: Vector3) {
  const radius = kind === 'big' ? 1.4 : 2.6
  if (kind === 'big') guide('volt', 'MAGMA BALL! SWITCH TO VOLT', [['2  or  F', 'Become Volt'], ['LMB', 'Click as the ball reaches you'], ['Perfect timing', 'Reflects it back for 30 damage']], '#5EC8FF')
  const root = spawn({ pos: from })
  const parts: Entity[] = []
  const holder = spawn({ parent: root, scale: radius * 2 })
  const ballModel = model('energyBall', holder)
  if (ballModel) parts.push(ballModel, holder)
  else {
    engine.removeEntity(holder)
    parts.push(spawn({ shape: 'sphere', parent: root, scale: radius * 1.4, m: kind === 'big' ? M.projBig : M.projUltimate }))
  }
  // the magma ball is wrapped in real flames (ballFire); only the ultimate keeps a glowing shell
  const shell = spawn({ shape: 'sphere', parent: root, scale: kind === 'big' ? 0.01 : radius * 2.2, m: kind === 'big' ? M.shellOrange : M.shellViolet })
  const shards: Entity[] = []
  if (kind !== 'big') for (let i = 0; i < 4; i++) shards.push(spawn({ shape: 'box', parent: root, scale: v(0.25 * radius, 0.6 * radius, 0.25 * radius), m: M.vHornHot }))
  ballFire(root, radius, kind === 'big')
  const chest = playerChest()
  const dir = kind === 'big' ? Vector3.normalize(v(chest.x - from.x, 0, chest.z - from.z)) : Vector3.normalize(Vector3.subtract(chest, from))
  const speed = kind === 'big' ? 11 : 8.5
  bprojs.push({
    rolling: kind === 'big',
    roll: 0,
    lastScorch: 0,
    root,
    parts,
    shell,
    shards,
    kind,
    pos: v(from.x, from.y, from.z),
    // the magma ball is spat down in front of him, bounces once, then rolls and picks up speed
    vel: kind === 'big' ? v(dir.x * 3, 2, dir.z * 3) : Vector3.scale(dir, speed),
    cur: kind === 'big' ? 3 : speed,
    bounced: false,
    speed,
    homingDist: kind === 'big' ? 6 : 9,
    turn: kind === 'big' ? 1.7 : 1.8,
    life: kind === 'ultimate' ? 9 : 7,
    radius,
    trail: makeTrail(from, kind === 'big' ? 2 : 7, radius * (kind === 'big' ? 0.5 : 1.3), kind === 'big' ? M.trailOrange : M.trailViolet)
  })
  sfx('projectile', 0.9, kind === 'big' ? 0.9 : 0.6)
  if (kind === 'big') sfx('roll', 1)
}

/** Roaring flames, black smoke and sparks pouring off a magma ball (emitted in world space, so they trail). */
const FLAME_TEX = { src: 'assets/textures/flame.png' }
function ballFire(root: Entity, r: number, big: boolean) {
  const hot = big ? Color4.create(1, 0.78, 0.3, 1) : Color4.create(1, 0.45, 0.85, 1)
  const deep = big ? Color4.create(1, 0.3, 0.04, 1) : Color4.create(0.6, 0.1, 0.9, 1)
  // licking flames wrapped around the ball (flame sprite, alpha-blended so they read as fire, not glow)
  const flames = spawn({ parent: root })
  ParticleSystem.create(flames, {
    texture: FLAME_TEX,
    blendMode: PBParticleSystem_BlendMode.PSB_ALPHA,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    rate: 110,
    lifetime: 0.55,
    maxParticles: 80,
    initialSize: { start: r * 0.7, end: r * 1.1 },
    sizeOverTime: { start: 1, end: 0.3 },
    initialVelocitySpeed: { start: 1.5, end: 3.5 },
    gravity: -5,
    initialColor: big ? { start: Color4.create(1, 0.9, 0.75, 1), end: Color4.create(1, 0.6, 0.45, 1) } : { start: Color4.create(0.9, 0.5, 1, 1), end: Color4.create(0.6, 0.3, 1, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(0.8, 0.25, 0.1, 0) },
    shape: ParticleSystem.Shape.Sphere({ radius: r * 0.95 })
  })
  // a hot inner blaze
  const blaze = spawn({ parent: root })
  ParticleSystem.create(blaze, {
    texture: FLAME_TEX,
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    rate: 45,
    lifetime: 0.35,
    maxParticles: 24,
    initialSize: { start: r * 0.9, end: r * 1.3 },
    sizeOverTime: { start: 1, end: 0.2 },
    initialVelocitySpeed: { start: 0.5, end: 1.5 },
    gravity: -3,
    initialColor: { start: hot, end: deep },
    colorOverTime: { start: Color4.create(1, 1, 1, 0.8), end: Color4.create(1, 0.3, 0.05, 0) },
    shape: ParticleSystem.Shape.Sphere({ radius: r * 0.4 })
  })
  const smoke = spawn({ parent: root })
  ParticleSystem.create(smoke, {
    texture: SPARK_TEX,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    rate: 22,
    lifetime: 1.8,
    maxParticles: 44,
    initialSize: { start: r * 1.2, end: r * 1.8 },
    sizeOverTime: { start: 0.7, end: 2.2 },
    initialVelocitySpeed: { start: 0.3, end: 1 },
    gravity: -0.8,
    initialColor: { start: Color4.create(0.1, 0.07, 0.06, 0.7), end: Color4.create(0.18, 0.1, 0.08, 0.6) },
    colorOverTime: { start: Color4.create(1, 1, 1, 0.7), end: Color4.create(1, 1, 1, 0) },
    shape: ParticleSystem.Shape.Sphere({ radius: r * 0.7 })
  })
  const sparks = spawn({ parent: root })
  ParticleSystem.create(sparks, {
    texture: SPARK_TEX,
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    rate: 40,
    lifetime: 1,
    maxParticles: 50,
    initialSize: { start: 0.12, end: 0.25 },
    sizeOverTime: { start: 1, end: 0 },
    initialVelocitySpeed: { start: 3, end: 7 },
    gravity: 6,
    initialColor: { start: Color4.create(1, 0.9, 0.5, 1), end: Color4.create(1, 0.5, 0.1, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    shape: ParticleSystem.Shape.Sphere({ radius: r })
  })
}

export function playerChest(): Vector3 {
  const pt = Transform.getOrNull(engine.PlayerEntity)
  if (!pt) return v(16, 1, 8)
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
  burst(at, 16, M.vHornHot, 9, 0.5, 9)
  if (pt && Vector3.distance(v(pt.position.x, pt.position.y + 1, pt.position.z), at) < 4.8) hurtPlayer('pulse', at)
  if (onUltimateMissed) onUltimateMissed()
}

function removeBProj(b: BProj) {
  engine.removeEntityWithChildren(b.root)
}

function updateBossProjectiles(dt: number) {
  const lit = bprojs.find((b) => b.kind === 'big' || b.kind === 'ultimate')
  setBallLight(lit ? lit.pos : null, lit?.kind === 'ultimate')
  const chest = playerChest()
  const fieldActive = voltFieldActive()
  const age = voltFieldAge()
  for (let i = bprojs.length - 1; i >= 0; i--) {
    const b = bprojs[i]
    b.life -= dt
    const prev = v(b.pos.x, b.pos.y, b.pos.z)
    if (b.rolling) {
      const g = groundHeight(b.pos.x, b.pos.z) + b.radius
      const toP = v(chest.x - b.pos.x, 0, chest.z - b.pos.z)
      const dist = Vector3.length(toP)
      let hx = b.vel.x
      let hz = b.vel.z
      if (dist > b.homingDist && dist > 0.01) {
        hx += ((toP.x / dist) * b.speed - hx) * Math.min(1, dt * b.turn)
        hz += ((toP.z / dist) * b.speed - hz) * Math.min(1, dt * b.turn)
      }
      const grounded = b.pos.y <= g + 0.05
      if (grounded) b.cur = Math.min(b.speed, b.cur + 7 * dt)
      const hl = Math.hypot(hx, hz) || 1
      hx = (hx / hl) * b.cur
      hz = (hz / hl) * b.cur
      let vy = b.vel.y
      let y = b.pos.y
      if (y > g + 0.05) {
        vy -= 28 * dt
        y += vy * dt
        if (y <= g) {
          y = g
          vy = b.bounced ? 0 : 6
          b.bounced = true
          if (vy > 0) y = g + 0.06
          sfx('stomp', 0.8, 0.8)
          shockRing(v(b.pos.x, g - b.radius, b.pos.z), 0.5, 3.5, 0.35, M.trailOrange, 0.3, 0.5)
          burst(v(b.pos.x, g - b.radius + 0.2, b.pos.z), 6, M.projBig, 4, 0.25, 4, 0.7)
        }
      } else {
        y = g
        vy = 0
      }
      b.vel = v(hx, vy, hz)
      b.pos = v(b.pos.x + hx * dt, y, b.pos.z + hz * dt)
      b.roll += ((b.cur * dt) / b.radius) * (180 / Math.PI)
      const tr = Transform.getMutable(b.root)
      tr.position = v(b.pos.x, b.pos.y, b.pos.z)
      tr.rotation = Quaternion.fromEulerDegrees(b.roll, (Math.atan2(hx, hz) * 180) / Math.PI, 0)
      if (y <= g + 0.05 && G.now - b.lastScorch > 0.12) {
        b.lastScorch = G.now
        disc(v(b.pos.x, g - b.radius, b.pos.z), b.radius * 0.6, b.radius * 1.1, 0.9, M.trailOrange, 0.05)
      }
    } else {
      const toP = Vector3.subtract(chest, b.pos)
      const dist = Vector3.length(toP)
      if (dist > b.homingDist) {
        const want = Vector3.scale(Vector3.normalize(toP), b.speed)
        b.vel = Vector3.lerp(b.vel, want, Math.min(1, dt * b.turn))
        b.vel = Vector3.scale(Vector3.normalize(b.vel), b.speed)
      }
      b.pos = Vector3.add(b.pos, Vector3.scale(b.vel, dt))
      Transform.getMutable(b.root).position = v(b.pos.x, b.pos.y, b.pos.z)
    }
    const ps = b.radius * 2.2 * (1 + Math.sin(G.now * 22) * 0.1)
    Transform.getMutable(b.shell).scale = v(ps, ps, ps)
    for (let k = 0; k < b.shards.length; k++) {
      const a = G.now * 6 + (k * Math.PI) / 2
      const tr = Transform.getMutable(b.shards[k])
      tr.position = v(Math.cos(a) * b.radius * 1.5, Math.sin(a * 1.3) * b.radius * 0.6, Math.sin(a) * b.radius * 1.5)
      tr.rotation = Quaternion.fromEulerDegrees(G.now * 300, G.now * 200 + k * 40, 0)
    }
    updateTrail(b.trail, b.pos)

    const near = closestOnSegment(prev, b.pos, chest)
    let resolved = false
    let keepTrail = false
    if (fieldActive && near < b.radius + 1.6) {
      const perfectStart = b.kind === 'ultimate' ? 0.12 : CFG.perfectStart
      const perfectEnd = b.kind === 'ultimate' ? 0.78 : CFG.perfectEnd
      const perfect = age >= perfectStart && age <= perfectEnd
      markFormUsed('volt')
      if (perfect) {
        lightFlash(b.pos, Color3.create(0.4, 0.85, 1), 60000, 0.35)
        G.stats.perfect++
        G.stats.reflections++
        G.stats.counters++
        addEnergy(15)
        sfx('perfect')
        G.flashWhite = 0.25
        flash(b.pos, 4, M.voltPerfect, 0.35)
        burst(b.pos, 12, M.projReflect, 7, 0.25, 4, 0.8)
        popup(v(b.pos.x, b.pos.y + 1.4, b.pos.z), 'PERFECT!', Color4.fromHexString('#FFFFFF'), 6, 1.4)
        launchReflect(b.pos, b.kind === 'ultimate', b.trail)
        keepTrail = true
        if (b.kind === 'ultimate') pip('YES! Ride it home, Moki!', 3, 2.5)
        resolved = true
      } else if (b.kind === 'big') {
        addEnergy(10)
        G.stats.absorbs++
        sfx('absorb')
        popup(v(b.pos.x, b.pos.y + 1, b.pos.z), 'ABSORBED +10', Color4.fromHexString('#9FE8FF'), 3.5)
        pip('Absorbed! Raise the field a heartbeat later — as it touches you — to send it BACK!', 2, 3.5)
        flash(b.pos, 2.5, M.voltField, 0.3)
        resolved = true
      }
      // an imperfect parry on the ultimate does nothing: dodge it!
    }
    if (!resolved && near < b.radius + 0.6) {
      if (b.kind === 'ultimate') explodeUltimate(b.pos)
      else {
        hurtPlayer('cannon', b.pos)
        burst(b.pos, 8, M.projBig, 6, 0.3, 5)
        flash(b.pos, 3, M.projBig, 0.25)
      }
      resolved = true
    }
    if (!resolved) {
      const g = groundHeight(b.pos.x, b.pos.z)
      const outOfArena = b.pos.x < ARENA.minX || b.pos.x > ARENA.maxX || b.pos.z < ARENA.minZ || b.pos.z > ARENA.maxZ
      if ((!b.rolling && b.pos.y < g + b.radius * 0.5) || b.life <= 0 || outOfArena) {
        if (b.kind === 'ultimate') explodeUltimate(v(b.pos.x, g + 1, b.pos.z))
        else {
          burst(v(b.pos.x, g + 0.3, b.pos.z), 8, M.projBig, 5, 0.3, 5)
          shockRing(v(b.pos.x, g, b.pos.z), 0.5, 4, 0.4, M.trailOrange, 0.3, 0.5)
          sfx('impact', 0.6, 1.3)
          spawnFragment('crystal', v(b.pos.x, 0, b.pos.z))
        }
        resolved = true
      }
    }
    if (resolved) {
      removeBProj(b)
      if (!keepTrail) removeTrail(b.trail)
      bprojs.splice(i, 1)
    }
  }
}

export function bossBallActive() {
  return bprojs.some((b) => b.kind === 'big')
}

export function hasLiveUltimate() {
  return bprojs.some((b) => b.kind === 'ultimate') || pprojs.some((p) => p.kind === 'ultimate')
}

export function clearCombat() {
  for (const f of fragments.splice(0)) kill(f.e)
  for (const l of lifts.splice(0)) kill(l.e)
  for (const p of pprojs.splice(0)) {
    kill(p.e)
    removeTrail(p.trail)
  }
  for (const b of bprojs.splice(0)) {
    removeBProj(b)
    removeTrail(b.trail)
  }
}

export function clearBossProjectiles() {
  for (const b of bprojs.splice(0)) {
    burst(b.pos, 4, M.projBig, 3, 0.3, 3)
    removeBProj(b)
    removeTrail(b.trail)
  }
}

export function combatSystem(dt: number) {
  maintainLoose(dt)
  fragFrame++
  for (let fi = 0; fi < fragments.length; fi++) {
    const f = fragments[fi]
    f.t += dt
    // resting stones bob gently; each is refreshed every 3rd frame (still ~20 Hz), popping ones every frame
    if (f.t >= 0 && (fi + fragFrame) % 3 !== 0) continue
    const tr = Transform.getMutable(f.e)
    const popUp = f.t < 0 ? Math.sin(((f.t + 0.4) / 0.4) * Math.PI) * 1.2 : 0
    tr.position = v(f.pos.x, f.pos.y + Math.sin(f.t * 2.5) * 0.12 + popUp, f.pos.z)
    tr.rotation = Quaternion.fromEulerDegrees(20, f.t * 60, 10)
  }
  updateCarryVisual()
  updateLifts(dt)
  updatePlayerProjectiles(dt)
  updateBossProjectiles(dt)
}

export function setFragmentsVisible(visible: boolean) {
  for (const f of fragments) setVisible(f.e, visible)
}
