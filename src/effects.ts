// Lightweight scripted visual effects: debris, shock rings, flashes, floating text.
import { engine, Entity, Transform, TextShape, Billboard, BillboardMode, MeshRenderer, Material, MaterialTransparencyMode, ParticleSystem, PBParticleSystem_BlendMode, PBParticleSystem_SimulationSpace } from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { M, MatDef, applyMat, spawn, setVisible, v, rand, groundHeight } from './util'

// ---------------------------------------------------------------- debris

type MV = Vector3.MutableVector3
type Debris = { e: Entity; pos: MV; vel: MV; spin: MV; rot: MV; life: number; size: number; active: boolean }
const debris: Debris[] = []
const MAX_DEBRIS = 70

function getDebris(): Debris {
  for (const d of debris) if (!d.active) return d
  if (debris.length < MAX_DEBRIS) {
    const e = spawn({ shape: 'box', pos: v(0, -20, 0), scale: 0.3 })
    const d: Debris = { e, pos: v(0, 0, 0), vel: v(0, 0, 0), spin: v(0, 0, 0), rot: v(0, 0, 0), life: 0, size: 0.3, active: false }
    debris.push(d)
    return d
  }
  // recycle the oldest-looking one
  let best = debris[0]
  for (const d of debris) if (d.life < best.life) best = d
  return best
}

// Bursts are particle puffs (no flying cubes): earthy materials make soft dust clouds, glowing
// ones make sparks. A small pool of emitters is fired in turn; each emits for a moment, then stops.
type Puff = { e: Entity; stopAt: number }
const puffs: Puff[] = []
let puffNext = 0
let effT = 0
function puffEmitter(): Puff {
  if (puffs.length < 18) {
    const e = engine.addEntity()
    Transform.create(e, { position: v(0, -20, 0) })
    ParticleSystem.create(e, { rate: 0, maxParticles: 60 })
    puffs.push({ e, stopAt: 0 })
    return puffs[puffs.length - 1]
  }
  const p = puffs[puffNext]
  puffNext = (puffNext + 1) % puffs.length
  return p
}

export function burst(pos: Vector3, count: number, m: MatDef, speed = 6, size = 0.3, up = 6, life = 1.4) {
  const glowing = !!m.e && (m.ei ?? 1) > 0.5
  const p = puffEmitter()
  Transform.getMutable(p.e).position = v(pos.x, pos.y, pos.z)
  const c = glowing ? Color4.create(m.e!.r, m.e!.g, m.e!.b, 1) : Color4.create(m.c.r, m.c.g, m.c.b, 0.7)
  const burstDur = 0.12
  ParticleSystem.createOrReplace(p.e, {
    texture: { src: 'assets/textures/spark.png' },
    blendMode: glowing ? PBParticleSystem_BlendMode.PSB_ADD : PBParticleSystem_BlendMode.PSB_ALPHA,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    rate: Math.max(10, (glowing ? count : count * 1.5) / burstDur),
    lifetime: life * (glowing ? 0.6 : 0.9),
    maxParticles: 60,
    initialSize: glowing ? { start: size * 0.6, end: size * 1.1 } : { start: size * 2, end: size * 3.5 },
    sizeOverTime: glowing ? { start: 1, end: 0 } : { start: 0.6, end: 1.8 },
    initialVelocitySpeed: glowing ? { start: speed * 0.5, end: speed * 1.1 } : { start: speed * 0.2, end: speed * 0.5 },
    gravity: glowing ? Math.max(2, up * 0.8) : -0.4,
    initialColor: { start: c, end: c },
    colorOverTime: { start: Color4.create(1, 1, 1, glowing ? 1 : 0.8), end: Color4.create(1, 1, 1, 0) },
    shape: ParticleSystem.Shape.Sphere({ radius: Math.max(0.2, size) })
  })
  p.stopAt = effT + burstDur
}

function updatePuffs(dt: number) {
  effT += dt
  for (const p of puffs) if (p.stopAt > 0 && effT >= p.stopAt) {
    p.stopAt = 0
    ParticleSystem.getMutable(p.e).rate = 0
  }
}

/** Pieces that fly from `from` points into a target (used when Vorax consumes the world). */
type Flyer = { e: Entity; from: Vector3; to: () => Vector3; t: number; dur: number; size: number; arc: number }
const flyers: Flyer[] = []

export function flyInto(from: Vector3, to: () => Vector3, m: MatDef, dur = 1.4, size = 0.7, make?: (e: Entity) => void) {
  const e = make ? spawn({ pos: from, scale: size, euler: [rand(0, 90), rand(0, 90), 0] }) : spawn({ shape: 'sphere', pos: from, scale: size * 0.6, m })
  if (make) make(e)
  flyers.push({ e, from: v(from.x, from.y, from.z), to, t: 0, dur, size, arc: rand(3, 7) })
}

// ---------------------------------------------------------------- rings / discs

type Ring = {
  parts: Entity[]
  center: Vector3
  r0: number
  r1: number
  t: number
  dur: number
  thick: number
  height: number
  onUpdate?: (r: number) => void
}
const rings: Ring[] = []
const ringPool: Entity[][] = []
const SEGMENTS = 22

export function shockRing(
  center: Vector3,
  r0: number,
  r1: number,
  dur: number,
  m: MatDef,
  thick = 0.5,
  height = 0.6,
  onUpdate?: (r: number) => void
) {
  const tint = m.e ? Color4.create(m.e.r, m.e.g, m.e.b, 1) : Color4.create(m.c.r, m.c.g, m.c.b, 1)
  fireRing(center, Math.max(r1, 0.6), dur, 0, tint, r0, true)
  if (!onUpdate) return // cosmetic: the textured ring is the whole effect
  const parts = ringPool.pop() ?? []
  if (parts.length === 0) {
    for (let i = 0; i < SEGMENTS; i++) parts.push(spawn({ shape: 'box', pos: v(0, -20, 0) }))
  }
  for (const p of parts) {
    applyMat(p, m)
    setVisible(p, true)
  }
  rings.push({ parts, center: v(center.x, center.y, center.z), r0, r1, t: 0, dur, thick, height, onUpdate })
}

type Disc = { e: Entity; center: Vector3; r0: number; r1: number; t: number; dur: number; h: number }
const discs: Disc[] = []
const discPool: Entity[] = []

export function disc(center: Vector3, r0: number, r1: number, dur: number, m: MatDef, h = 0.08) {
  const e = discPool.pop() ?? spawn({ shape: 'cyl', pos: v(0, -20, 0) })
  applyMat(e, m)
  setVisible(e, true)
  discs.push({ e, center: v(center.x, center.y, center.z), r0, r1, t: 0, dur, h })
}

// ---------------------------------------------------------------- flashes

type Flash = { e: Entity; pos: Vector3; size: number; t: number; dur: number }
const flashes: Flash[] = []
const flashPool: Entity[] = []

/** A flash of light: a soft bloom of glowing sprites (never a solid sphere). */
export function flash(pos: Vector3, size: number, m: MatDef = M.white, dur = 0.35) {
  const p = puffEmitter()
  Transform.getMutable(p.e).position = v(pos.x, pos.y, pos.z)
  const c = m.e ? Color4.create(Math.min(1, m.e.r * 1.1), Math.min(1, m.e.g * 1.1), Math.min(1, m.e.b * 1.1), 0.9) : Color4.create(m.c.r, m.c.g, m.c.b, 0.8)
  ParticleSystem.createOrReplace(p.e, {
    texture: { src: 'assets/textures/spark.png' },
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    simulationSpace: PBParticleSystem_SimulationSpace.PSS_WORLD,
    rate: 90,
    lifetime: Math.max(0.15, dur),
    maxParticles: 12,
    initialSize: { start: size * 0.7, end: size * 1.1 },
    sizeOverTime: { start: 0.6, end: 1.4 },
    initialVelocitySpeed: { start: 0, end: 0.3 },
    gravity: 0,
    initialColor: { start: c, end: c },
    colorOverTime: { start: Color4.create(1, 1, 1, 0.9), end: Color4.create(1, 1, 1, 0) },
    shape: ParticleSystem.Shape.Point({})
  })
  p.stopAt = effT + 0.06
}

// ---------------------------------------------------------------- floating text

type Popup = { e: Entity; pos: Vector3; t: number; dur: number }
const popups: Popup[] = []
const popupPool: Entity[] = []

export function popup(pos: Vector3, text: string, color: Color4 = Color4.White(), size = 4, dur = 1.2) {
  let e = popupPool.pop()
  if (!e) {
    e = engine.addEntity()
    Transform.create(e, { position: pos })
    Billboard.create(e, { billboardMode: BillboardMode.BM_ALL })
  }
  TextShape.createOrReplace(e, {
    text,
    fontSize: size,
    textColor: color,
    outlineWidth: 0.25,
    outlineColor: Color3.create(0.1, 0.05, 0.15)
  })
  setVisible(e, true)
  popups.push({ e, pos: v(pos.x, pos.y, pos.z), t: 0, dur })
}

// ---------------------------------------------------------------- update

// ---------------------------------------------------------------- fire shockwaves (textured)
// A ragged ring of fire racing across the floor, fading as it grows.
type FireRing = { e: Entity; center: Vector3; r0: number; r1: number; t: number; dur: number; delay: number; tint: Color4; tex: string; linear: boolean; rot?: Quaternion; step: number }
const fireRings: FireRing[] = []
const fireRingPool: Entity[] = []
export function fireRing(center: Vector3, r1: number, dur = 1.2, delay = 0, tint: Color4 = Color4.create(1, 0.55, 0.2, 1), r0 = 0.5, linear = false, rot?: Quaternion) {
  let e = fireRingPool.pop()
  if (!e) {
    e = spawn({ pos: v(0, -20, 0) })
    MeshRenderer.setPlane(e)
  }
  setVisible(e, false)
  // warm tints use the fiery texture; cool ones (Volt) use the white version so the colour stays clean
  const tex = tint.b > tint.r ? 'assets/textures/shock_ring_w.png' : 'assets/textures/shock_ring.png'
  fireRings.push({ e, center: v(center.x, center.y, center.z), r0, r1, t: -delay, dur, delay, tint, tex, linear, rot, step: -1 })
}
function updateFireRings(dt: number) {
  for (let i = fireRings.length - 1; i >= 0; i--) {
    const f = fireRings[i]
    f.t += dt
    if (f.t < 0) continue
    const k = Math.min(1, f.t / f.dur)
    const ease = f.linear ? k : 1 - Math.pow(1 - k, 2.2)
    const r = f.r0 + (f.r1 - f.r0) * ease
    const a = 1 - k * k
    setVisible(f.e, true)
    const t = Transform.getMutable(f.e)
    t.position = f.rot ? v(f.center.x, f.center.y, f.center.z) : v(f.center.x, f.center.y + 0.12 + i * 0.01, f.center.z)
    t.rotation = f.rot ? Quaternion.multiply(f.rot, Quaternion.fromEulerDegrees(0, 0, f.t * 90)) : Quaternion.fromEulerDegrees(90, f.t * 25, 0)
    t.scale = v(r * 2, r * 2, 1)
    // materials are expensive to rebuild: only do it when the fade crosses one of 10 steps
    const step = Math.round(a * 10)
    if (step !== f.step) {
      f.step = step
      const aq = step / 10
      Material.setPbrMaterial(f.e, {
      texture: Material.Texture.Common({ src: f.tex }),
      emissiveTexture: Material.Texture.Common({ src: f.tex }),
      albedoColor: Color4.create(f.tint.r, f.tint.g, f.tint.b, aq),
      emissiveColor: Color4.create(f.tint.r, f.tint.g, f.tint.b, 1),
      emissiveIntensity: 3 * aq,
      transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
      })
    }
    if (k >= 1) {
      setVisible(f.e, false)
      Transform.getMutable(f.e).position = v(0, -20, 0)
      fireRingPool.push(f.e)
      fireRings.splice(i, 1)
    }
  }
}

/** A shockwave burst facing `dir` (a ring of force punched through the air), plus sparks and light. */
export function impactBurst(at: Vector3, dir: Vector3, size: number, tint: Color4, sparks: MatDef) {
  const rot = Quaternion.fromLookAt(v(0, 0, 0), dir)
  fireRing(at, size, 0.28, 0, tint, size * 0.15, false, rot)
  fireRing(at, size * 1.6, 0.4, 0.05, Color4.create(tint.r, tint.g, tint.b, 1), size * 0.3, false, rot)
  burst(at, Math.round(8 + size * 6), sparks, 5 + size * 3, 0.16, 3, 0.5)
}

export function clearEffects() {
  for (const f of fireRings) {
    setVisible(f.e, false)
    fireRingPool.push(f.e)
  }
  fireRings.length = 0
  clearSpikesAndCraters()
  for (const d of debris) {
    d.active = false
    setVisible(d.e, false)
  }
  for (const r of rings.splice(0)) {
    for (const p of r.parts) setVisible(p, false)
    ringPool.push(r.parts)
  }
  for (const d of discs.splice(0)) {
    setVisible(d.e, false)
    discPool.push(d.e)
  }
  for (const f of flashes.splice(0)) {
    setVisible(f.e, false)
    flashPool.push(f.e)
  }
  for (const p of popups.splice(0)) {
    setVisible(p.e, false)
    popupPool.push(p.e)
  }
  for (const f of flyers.splice(0)) engine.removeEntity(f.e)
}

export function effectsSystem(dt: number) {
  updatePuffs(dt)
  updateFireRings(dt)
  terrainFxSystem(dt)
  // debris
  for (const d of debris) {
    if (!d.active) continue
    d.life -= dt
    d.vel.y -= 22 * dt
    d.pos.x += d.vel.x * dt
    d.pos.y += d.vel.y * dt
    d.pos.z += d.vel.z * dt
    const g = groundHeight(d.pos.x, d.pos.z) + d.size * 0.5
    if (d.pos.y < g) {
      d.pos.y = g
      d.vel.y = Math.abs(d.vel.y) * 0.3
      d.vel.x *= 0.6
      d.vel.z *= 0.6
    }
    d.rot.x += d.spin.x * dt
    d.rot.y += d.spin.y * dt
    d.rot.z += d.spin.z * dt
    const shrink = Math.min(1, d.life / 0.35)
    const t = Transform.getMutable(d.e)
    t.position = v(d.pos.x, d.pos.y, d.pos.z)
    t.rotation = Quaternion.fromEulerDegrees(d.rot.x, d.rot.y, d.rot.z)
    const s = Math.max(0.001, d.size * shrink)
    t.scale = v(s, s, s)
    if (d.life <= 0) {
      d.active = false
      setVisible(d.e, false)
    }
  }
  // flyers
  for (let i = flyers.length - 1; i >= 0; i--) {
    const f = flyers[i]
    f.t += dt
    const k = Math.min(1, f.t / f.dur)
    const e = k * k
    const to = f.to()
    const t = Transform.getMutable(f.e)
    t.position = v(
      f.from.x + (to.x - f.from.x) * e,
      f.from.y + (to.y - f.from.y) * e + Math.sin(k * Math.PI) * f.arc,
      f.from.z + (to.z - f.from.z) * e
    )
    t.rotation = Quaternion.fromEulerDegrees(f.t * 300, f.t * 200, 0)
    const s = f.size * (1 - k * 0.6)
    t.scale = v(s, s, s)
    if (k >= 1) {
      engine.removeEntity(f.e)
      flyers.splice(i, 1)
    }
  }
  // rings
  for (let i = rings.length - 1; i >= 0; i--) {
    const r = rings[i]
    r.t += dt
    const k = Math.min(1, r.t / r.dur)
    const rad = r.r0 + (r.r1 - r.r0) * k
    const seg = ((2 * Math.PI * rad) / SEGMENTS) * 1.05
    for (let s = 0; s < r.parts.length; s++) {
      const a = (s / r.parts.length) * Math.PI * 2
      const t = Transform.getMutable(r.parts[s])
      t.position = v(r.center.x + Math.cos(a) * rad, r.center.y + r.height * 0.5 * (1 - k * 0.5), r.center.z + Math.sin(a) * rad)
      t.rotation = Quaternion.fromEulerDegrees(0, (-a * 180) / Math.PI + 90, 0)
      t.scale = v(seg, r.height * (1 - k * 0.6), r.thick)
    }
    if (r.onUpdate) r.onUpdate(rad)
    if (k >= 1) {
      for (const p of r.parts) setVisible(p, false)
      ringPool.push(r.parts)
      rings.splice(i, 1)
    }
  }
  // discs
  for (let i = discs.length - 1; i >= 0; i--) {
    const d = discs[i]
    d.t += dt
    const k = Math.min(1, d.t / d.dur)
    const rad = d.r0 + (d.r1 - d.r0) * (1 - (1 - k) * (1 - k))
    const t = Transform.getMutable(d.e)
    t.position = v(d.center.x, d.center.y + 0.06, d.center.z)
    t.scale = v(rad * 2, d.h * (1 - k), rad * 2)
    if (k >= 1) {
      setVisible(d.e, false)
      discPool.push(d.e)
      discs.splice(i, 1)
    }
  }
  // flashes
  for (let i = flashes.length - 1; i >= 0; i--) {
    const f = flashes[i]
    f.t += dt
    const k = Math.min(1, f.t / f.dur)
    const s = f.size * (0.3 + 0.7 * Math.sin(k * Math.PI * 0.5)) * (1 - k * 0.4)
    const t = Transform.getMutable(f.e)
    t.position = v(f.pos.x, f.pos.y, f.pos.z)
    t.scale = v(s, s, s)
    if (k >= 1) {
      setVisible(f.e, false)
      flashPool.push(f.e)
      flashes.splice(i, 1)
    }
  }
  // popups
  for (let i = popups.length - 1; i >= 0; i--) {
    const p = popups[i]
    p.t += dt
    const k = Math.min(1, p.t / p.dur)
    const t = Transform.getMutable(p.e)
    t.position = v(p.pos.x, p.pos.y + k * 1.6, p.pos.z)
    const s = k < 0.15 ? 0.6 + k * 3 : 1
    t.scale = v(s, s, s)
    if (k >= 1) {
      setVisible(p.e, false)
      popupPool.push(p.e)
      popups.splice(i, 1)
    }
  }
}

// ---------------------------------------------------------------- rock spikes & craters

type Spike = { e: Entity; base: Vector3; h: number; t: number; dur: number }
const spikes: Spike[] = []
const spikePool: Entity[] = []

/** Rocky spikes that erupt from the ground in a ring, then sink back. */
export function spikeRing(center: Vector3, radius: number, count: number, m: MatDef, height = 1.6) {
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rand(-0.15, 0.15)
    const x = center.x + Math.cos(a) * radius
    const z = center.z + Math.sin(a) * radius
    const e = spikePool.pop() ?? spawn({ shape: 'cone', pos: v(0, -20, 0), rBot: 0.5, rTop: 0 })
    applyMat(e, m)
    setVisible(e, true)
    const t = Transform.getMutable(e)
    t.rotation = Quaternion.fromEulerDegrees(rand(-20, 20), rand(0, 360), rand(-20, 20))
    spikes.push({ e, base: v(x, groundHeight(x, z), z), h: height * rand(0.7, 1.2), t: 0, dur: 0.9 })
  }
}

type Crater = { parts: Entity[]; t: number; dur: number; r: number; center: Vector3 }
const craters: Crater[] = []

/** A scorched crater with glowing cracks that lingers after a big impact. */
export function crater(center: Vector3, r: number, dur = 4) {
  const g = groundHeight(center.x, center.z)
  const parts: Entity[] = [spawn({ shape: 'cyl', pos: v(center.x, g + 0.03, center.z), scale: v(r * 1.6, 0.02, r * 1.6), m: M.crack })]
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * 360 + rand(-20, 20)
    const len = r * rand(0.9, 1.5)
    const rad = (a * Math.PI) / 180
    parts.push(
      spawn({
        shape: 'box',
        pos: v(center.x + Math.sin(rad) * len * 0.5, g + 0.05, center.z + Math.cos(rad) * len * 0.5),
        scale: v(0.18, 0.03, len),
        euler: [0, a, 0],
        m: M.crackGlow
      })
    )
  }
  craters.push({ parts, t: 0, dur, r, center: v(center.x, g, center.z) })
}

export function clearSpikesAndCraters() {
  for (const s of spikes.splice(0)) {
    setVisible(s.e, false)
    spikePool.push(s.e)
  }
  for (const c of craters.splice(0)) for (const p of c.parts) engine.removeEntity(p)
}

export function terrainFxSystem(dt: number) {
  for (let i = spikes.length - 1; i >= 0; i--) {
    const s = spikes[i]
    s.t += dt
    const k = s.t / s.dur
    const rise = k < 0.15 ? k / 0.15 : k > 0.6 ? Math.max(0, 1 - (k - 0.6) / 0.4) : 1
    const t = Transform.getMutable(s.e)
    const h = Math.max(0.01, s.h * rise)
    t.position = v(s.base.x, s.base.y + h / 2 - 0.1, s.base.z)
    t.scale = v(0.7, h, 0.7)
    if (k >= 1) {
      setVisible(s.e, false)
      spikePool.push(s.e)
      spikes.splice(i, 1)
    }
  }
  for (let i = craters.length - 1; i >= 0; i--) {
    const c = craters[i]
    c.t += dt
    const fade = c.t > c.dur - 1 ? Math.max(0.01, c.dur - c.t) : 1
    if (c.t > c.dur - 1) {
      for (const p of c.parts) {
        const t = Transform.getMutable(p)
        t.scale = v(t.scale.x * (0.97 + 0.03 * fade), t.scale.y, t.scale.z * (0.97 + 0.03 * fade))
      }
    }
    if (c.t >= c.dur) {
      for (const p of c.parts) engine.removeEntity(p)
      craters.splice(i, 1)
    }
  }
}
