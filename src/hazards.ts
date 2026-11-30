// Temporary battlefield hazards that Vorax creates: molten walls and crystal eruptions.
// Everything is pooled and scripted (no physics): walls rise from a warning strip, block
// movement with a box collider, then dissolve. Crystal spikes erupt and shatter into
// throwable fragments.
import { engine, Entity, Transform, MeshCollider, MeshRenderer, Material, MaterialTransparencyMode, ParticleSystem, PBParticleSystem_BlendMode } from '@dcl/sdk/ecs'
import { Color4, Quaternion, Vector3 } from '@dcl/sdk/math'
import { M, spawn, setVisible, v, rand, hdist, groundHeight, yawTo, clampToArena, SPARK_TEX } from './util'
import { G } from './state'
import { burst, flash } from './effects'
import { sfx } from './audio'
import { model, hasModel } from './assets'
import { hurtPlayer } from './player'
import { spawnFragment } from './combat'

// ---------------------------------------------------------------- molten walls

type WallState = 'free' | 'warn' | 'rise' | 'up' | 'sink'
type Wall = {
  root: Entity // scaled to the wall's size; holds the collider
  body: Entity | null // primitive visual (when no GLB)
  strip: Entity // glowing warning strip on the floor
  state: WallState
  t: number
  life: number
  pos: Vector3
  yaw: number
  len: number
  height: number
  collide: boolean
}
const walls: Wall[] = []

function getWall(): Wall {
  for (const w of walls) if (w.state === 'free') return w
  const root = spawn({ pos: v(0, -30, 0) })
  let body: Entity | null = null
  if (!model('moltenWall', root)) {
    body = spawn({ shape: 'box', parent: root, pos: v(0, 0.5, 0), m: M.molten })
    spawn({ shape: 'box', parent: root, pos: v(0, 0.97, 0), scale: v(1.02, 0.08, 1.15), m: M.moltenHot })
  }
  const strip = spawn({ shape: 'box', pos: v(0, -30, 0), m: M.moltenWarn })
  const w: Wall = { root, body, strip, state: 'free', t: 0, life: 0, pos: v(0, 0, 0), yaw: 0, len: 1, height: 1, collide: false }
  setVisible(root, false)
  setVisible(strip, false)
  walls.push(w)
  return w
}

/**
 * A broken line of molten wall segments from `a` to `b`. Gaps between segments are always
 * left open, and a segment never rises on top of the player, so the player can't be trapped.
 */
export function moltenWallLine(a: Vector3, b: Vector3, opts: { seg?: number; gap?: number; height?: number; warn?: number; life?: number } = {}) {
  const seg = opts.seg ?? 4
  const gap = opts.gap ?? 2.6
  const height = opts.height ?? 2.6
  const warn = opts.warn ?? 1.1
  const life = opts.life ?? 5
  const len = hdist(a, b)
  if (len < 1) return
  const dir = v((b.x - a.x) / len, 0, (b.z - a.z) / len)
  const yaw = yawTo(a, b) + 90 // wall length runs along local X
  let d = gap * 0.5
  let i = 0
  while (d + seg <= len + 0.01) {
    const mid = clampToArena(v(a.x + dir.x * (d + seg / 2), 0, a.z + dir.z * (d + seg / 2)), 1)
    const w = getWall()
    w.state = 'warn'
    w.t = warn + i * 0.06
    w.life = life
    w.pos = v(mid.x, groundHeight(mid.x, mid.z), mid.z)
    w.yaw = yaw
    w.len = seg
    w.height = height
    w.collide = false
    const st = Transform.getMutable(w.strip)
    st.position = v(w.pos.x, w.pos.y + 0.09, w.pos.z)
    st.rotation = Quaternion.fromEulerDegrees(0, yaw, 0)
    st.scale = v(seg, 0.05, 1.2)
    setVisible(w.strip, true)
    d += seg + gap
    i++
  }
}

function playerNearWall(w: Wall, margin: number): boolean {
  const pt = Transform.getOrNull(engine.PlayerEntity)
  if (!pt) return false
  const p = pt.position
  // the wall runs along the line direction (yaw - 90 is the line's heading)
  const r = ((w.yaw - 90) * Math.PI) / 180
  const lx = Math.sin(r)
  const lz = Math.cos(r)
  const dx = p.x - w.pos.x
  const dz = p.z - w.pos.z
  const along = Math.abs(dx * lx + dz * lz)
  const across = Math.abs(dx * lz - dz * lx)
  return along < w.len / 2 + margin && across < 0.6 + margin && p.y < w.pos.y + w.height
}

function setWallTransform(w: Wall, k: number) {
  const tr = Transform.getMutable(w.root)
  const h = Math.max(0.01, w.height * k)
  tr.position = v(w.pos.x, w.pos.y - (1 - k) * 0.2, w.pos.z)
  tr.rotation = Quaternion.fromEulerDegrees(0, w.yaw, 0)
  tr.scale = v(w.len, h, 1.1)
}

function updateWalls(dt: number) {
  for (const w of walls) {
    if (w.state === 'free') continue
    w.t -= dt
    if (w.state === 'warn') {
      const st = Transform.getMutable(w.strip)
      st.scale = v(w.len, 0.05 + Math.abs(Math.sin(G.now * 12)) * 0.06, 1.2)
      if (w.t <= 0) {
        setVisible(w.strip, false)
        if (playerNearWall(w, 0.3)) {
          // never rise on top of the player: fizzle instead
          burst(v(w.pos.x, w.pos.y + 0.3, w.pos.z), 6, M.moltenHot, 3, 0.3, 4, 0.8)
          w.state = 'free'
          setVisible(w.root, false)
          continue
        }
        w.state = 'rise'
        w.t = 0.35
        setVisible(w.root, true)
        setWallTransform(w, 0.01)
        burst(v(w.pos.x, w.pos.y + 0.4, w.pos.z), 6, M.moltenHot, 5, 0.35, 7, 0.9)
        sfx('wall_rise', 0.6, rand(0.9, 1.1))
      }
    } else if (w.state === 'rise') {
      const k = 1 - Math.max(0, w.t) / 0.35
      setWallTransform(w, k * (1.15 - 0.15 * k))
      if (w.t <= 0) {
        w.state = 'up'
        w.t = w.life
        setWallTransform(w, 1)
        MeshCollider.setBox(w.root)
        w.collide = true
      }
    } else if (w.state === 'up') {
      // gentle molten bubbling
      const tr = Transform.getMutable(w.root)
      tr.scale = v(w.len, w.height * (1 + Math.sin(G.now * 6 + w.pos.x) * 0.03), 1.1)
      if (playerNearWall(w, 0.35)) hurtPlayer('molten', w.pos)
      if (w.t <= 0) {
        w.state = 'sink'
        w.t = 0.6
        MeshCollider.deleteFrom(w.root)
        w.collide = false
      }
    } else if (w.state === 'sink') {
      const k = Math.max(0, w.t) / 0.6
      setWallTransform(w, k)
      if (Math.random() < dt * 8) burst(v(w.pos.x + rand(-w.len / 2, w.len / 2) * 0.5, w.pos.y + 0.3, w.pos.z), 1, M.moltenHot, 2, 0.3, 3, 0.6)
      if (w.t <= 0) {
        w.state = 'free'
        setVisible(w.root, false)
        Transform.getMutable(w.root).position = v(0, -30, 0)
      }
    }
  }
}

// ---------------------------------------------------------------- crystal eruptions

type SpikeState = 'free' | 'warn' | 'up' | 'shatter'
type Spike = { root: Entity; mark: Entity; embers: Entity; state: SpikeState; t: number; pos: Vector3; h: number; drops: boolean; tilt: [number, number]; yaw: number }
const spikes: Spike[] = []

function getSpike(): Spike {
  for (const s of spikes) if (s.state === 'free') return s
  const root = spawn({ pos: v(0, -30, 0) })
  if (!model('crystalSpike', root)) {
    if (hasModel('rockChunk')) {
      // basalt shards with molten seams (the molten wall model stood on end)
      const a = spawn({ parent: root, pos: v(0, 0.5, 0), scale: v(0.55, 1, 0.5), euler: [0, rand(0, 180), 0] })
      model('rockChunk', a)
      const b = spawn({ parent: root, pos: v(0.3, 0.3, 0.1), scale: v(0.35, 0.6, 0.3), euler: [0, rand(0, 180), -22] })
      model('rockChunk', b)
    } else {
      spawn({ shape: 'cone', parent: root, pos: v(0, 0.5, 0), scale: v(0.55, 1, 0.55), rBot: 0.5, rTop: 0, m: M.spike })
      spawn({ shape: 'cone', parent: root, pos: v(0.25, 0.3, 0.1), scale: v(0.3, 0.6, 0.3), rBot: 0.5, rTop: 0, euler: [0, 0, -25], m: M.crystalPink })
    }
  }
  // a glowing lava crack opens where the spike will burst through, with embers rising from it
  const mark = spawn({ pos: v(0, -30, 0) })
  const crackPlane = spawn({ parent: mark, euler: [90, rand(0, 360), 0], scale: v(1.6, 1.6, 1) })
  MeshRenderer.setPlane(crackPlane)
  Material.setPbrMaterial(crackPlane, {
    texture: Material.Texture.Common({ src: 'assets/textures/lava_pool.png' }),
    emissiveTexture: Material.Texture.Common({ src: 'assets/textures/lava_pool_glow.png' }),
    emissiveColor: Color4.create(1, 0.5, 0.15, 1),
    emissiveIntensity: 3,
    transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND
  })
  const embers = spawn({ parent: mark })
  ParticleSystem.create(embers, {
    active: false,
    texture: SPARK_TEX,
    blendMode: PBParticleSystem_BlendMode.PSB_ADD,
    rate: 20,
    lifetime: 0.8,
    maxParticles: 20,
    initialSize: { start: 0.12, end: 0.22 },
    sizeOverTime: { start: 1, end: 0 },
    initialVelocitySpeed: { start: 1, end: 2.5 },
    gravity: -2,
    initialColor: { start: Color4.create(1, 0.7, 0.25, 1), end: Color4.create(1, 0.3, 0.05, 1) },
    colorOverTime: { start: Color4.create(1, 1, 1, 1), end: Color4.create(1, 1, 1, 0) },
    shape: ParticleSystem.Shape.Sphere({ radius: 0.5 })
  })
  const s: Spike = { root, mark, embers, state: 'free', t: 0, pos: v(0, 0, 0), h: 1, drops: false, tilt: [0, 0], yaw: 0 }
  setVisible(root, false)
  setVisible(mark, false)
  spikes.push(s)
  return s
}

/** Crystal spikes burst from the floor around `center`; some shatter into throwable fragments. */
export function crystalEruption(center: Vector3, count: number, radius: number, opts: { warn?: number; height?: number; drops?: number } = {}) {
  const warn = opts.warn ?? 0.7
  const height = opts.height ?? 2.4
  let drops = opts.drops ?? 2
  for (let i = 0; i < count; i++) {
    const a = (i / count) * Math.PI * 2 + rand(-0.2, 0.2)
    const r = radius * rand(0.75, 1.1)
    const p = clampToArena(v(center.x + Math.cos(a) * r, 0, center.z + Math.sin(a) * r), 1)
    const s = getSpike()
    s.state = 'warn'
    s.t = warn + rand(0, 0.25)
    s.pos = v(p.x, groundHeight(p.x, p.z), p.z)
    s.h = height * rand(0.75, 1.2)
    s.drops = drops-- > 0
    s.tilt = [rand(-14, 14), rand(-14, 14)]
    s.yaw = rand(0, 360)
    const mt = Transform.getMutable(s.mark)
    mt.position = v(s.pos.x, s.pos.y + 0.08, s.pos.z)
    mt.scale = v(0.2, 1, 0.2)
    setVisible(s.mark, true)
    ParticleSystem.getMutable(s.embers).active = true
  }
}

function updateSpikes(dt: number) {
  const pt = Transform.getOrNull(engine.PlayerEntity)
  for (const s of spikes) {
    if (s.state === 'free') continue
    s.t -= dt
    if (s.state === 'warn') {
      // the crack widens and throbs as the spike rises underneath
      const open = Math.min(1, 1 - Math.max(0, s.t) / 1.0)
      const k = (0.5 + open * 0.8) * (1 + Math.abs(Math.sin(G.now * 14)) * 0.12)
      Transform.getMutable(s.mark).scale = v(k, 1, k)
      if (s.t <= 0) {
        s.state = 'up'
        s.t = 2.6
        setVisible(s.mark, false)
        ParticleSystem.getMutable(s.embers).active = false
        setVisible(s.root, true)
        burst(v(s.pos.x, s.pos.y + 0.3, s.pos.z), 7, M.stoneDark, 6, 0.28, 7, 0.9)
        burst(v(s.pos.x, s.pos.y + 0.3, s.pos.z), 6, M.moltenHot, 4, 0.12, 6, 0.6)
        burst(v(s.pos.x, s.pos.y + 0.1, s.pos.z), 5, M.dust, 3, 0.5, 2, 1)
        sfx('smash', 0.45, 1.3)
        if (pt && hdist(pt.position, s.pos) < 1.1 && pt.position.y < s.pos.y + s.h) hurtPlayer('spike', s.pos)
      }
    } else if (s.state === 'up') {
      const age = 2.6 - s.t
      // bursts up past full height, settles; sinks back into the ground at the end
      const rise = Math.min(1, age / 0.14)
      const over = age < 0.14 ? rise * 1.25 : 1 + 0.25 * Math.exp(-(age - 0.14) * 10) * Math.cos((age - 0.14) * 30)
      const sink = s.t < 0.5 ? s.t / 0.5 : 1
      const tr = Transform.getMutable(s.root)
      tr.position = v(s.pos.x, s.pos.y - 0.1 - (1 - sink) * s.h * 0.9, s.pos.z)
      tr.rotation = Quaternion.fromEulerDegrees(s.tilt[0], s.yaw, s.tilt[1])
      const w = 0.9 + s.h * 0.25
      tr.scale = v(w, Math.max(0.01, s.h * over), w)
      if (s.t <= 0) {
        s.state = 'shatter'
        s.t = 0.01
      }
    } else if (s.state === 'shatter') {
      burst(v(s.pos.x, s.pos.y + 0.3, s.pos.z), 5, M.dust, 2, 0.5, 2, 0.9)
      sfx('smash', 0.35, 1.5)
      if (s.drops) spawnFragment('crystal', s.pos, true)
      s.state = 'free'
      setVisible(s.root, false)
      Transform.getMutable(s.root).position = v(0, -30, 0)
    }
  }
}

// ---------------------------------------------------------------- lifecycle

export function clearHazards() {
  for (const w of walls) {
    if (w.collide) MeshCollider.deleteFrom(w.root)
    w.collide = false
    w.state = 'free'
    setVisible(w.root, false)
    setVisible(w.strip, false)
    Transform.getMutable(w.root).position = v(0, -30, 0)
  }
  for (const s of spikes) {
    s.state = 'free'
    setVisible(s.root, false)
    setVisible(s.mark, false)
    ParticleSystem.getMutable(s.embers).active = false
  }
}

export function hazardsSystem(dt: number) {
  updateWalls(dt)
  updateSpikes(dt)
}
