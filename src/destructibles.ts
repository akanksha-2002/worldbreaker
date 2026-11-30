// Breakable environment (rocks, crystals, pillars, shortcut walls, energy containers) and pickups.
import { engine, Entity, Transform, MeshCollider, MeshRenderer } from '@dcl/sdk/ecs'
import { Vector3 } from '@dcl/sdk/math'
import { M, MatDef, spawn, setVisible, v, rand, hdist, groundHeight, ARENA, ARENA_CENTER, stoneChunk } from './util'
import { G, addEnergy, CFG, pip, SPAWN } from './state'
import { burst, flash, popup } from './effects'
import { sfx } from './audio'
import { spawnFragment } from './combat'
import { Color4 } from '@dcl/sdk/math'
import { hasModel, model } from './assets'

export type DKind = 'rock' | 'crystal' | 'pillar' | 'wall' | 'container'

type Destructible = {
  kind: DKind
  root: Entity
  colliders: Entity[]
  rubble: Entity
  pos: Vector3
  radius: number
  maxHp: number
  hp: number
  broken: boolean
  regrowAt: number
  shake: number
  parts: Entity[]
  reward: 'energy' | 'heart'
  baseY: number
}

const items: Destructible[] = []

function make(kind: DKind, x: number, z: number, opts: { yaw?: number; reward?: 'energy' | 'heart'; y?: number; size?: number } = {}) {
  const y = opts.y ?? groundHeight(x, z)
  const root = spawn({ pos: v(x, y, z), euler: [0, opts.yaw ?? rand(0, 360), 0] })
  const colliders: Entity[] = []
  const useModel = hasModel(kind)
  let radius = 1.2
  let hp = 1
  let rubbleM: MatDef = M.stoneDark
  const sz = opts.size ?? 1
  if (kind === 'rock') {
    // a mossy grey-green outcrop with gold veins: 3-4 stones heaped together
    const c = spawn({ parent: root, pos: v(0, 0.7 * sz, 0), scale: v(2.3 * sz, 1.5 * sz, 2.3 * sz), collider: true })
    MeshCollider.setSphere(c)
    colliders.push(c)
    const n = 3 + Math.floor(rand(0, 2))
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.4, 0.4)
      const rr = i === 0 ? 0 : 0.6 * sz
      const big = i === 0
      if (hasModel('stoneBlock')) {
        const k = (big ? 2.1 : rand(1.2, 1.6)) * sz
        const h = spawn({ parent: root, pos: v(Math.cos(a) * rr, (big ? 0.55 : 0.3) * sz, Math.sin(a) * rr), euler: [rand(-20, 20), rand(0, 360), rand(-25, 25)], scale: v(k, k, k) })
        model('stoneBlock', h)
      } else
        stoneChunk({
          parent: root,
          pos: v(Math.cos(a) * rr, (big ? 0.65 : 0.38) * sz, Math.sin(a) * rr),
          scale: big ? v(1.6 * sz, 1.3 * sz, 1.5 * sz) : v(rand(0.8, 1.1) * sz, rand(0.7, 0.9) * sz, rand(0.8, 1.1) * sz),
          euler: [rand(-10, 10), rand(0, 360), rand(-10, 10)],
          vein: big || i % 2 === 1
        })
    }
    radius = 1.25 * sz
  } else if (kind === 'crystal') {
    spawn({ shape: 'sphere', parent: root, pos: v(0, 0.15, 0), scale: v(1.8, 0.6, 1.8), m: M.stoneDark })
    colliders.push(spawn({ shape: 'box', parent: root, pos: v(0, 1.2, 0), scale: v(0.7, 2.4, 0.7), euler: [8, 0, 6], m: M.crystalCyan, collider: true }))
    spawn({ shape: 'box', parent: root, pos: v(0.55, 0.8, 0.2), scale: v(0.45, 1.5, 0.45), euler: [0, 20, -28], m: M.crystalPink })
    spawn({ shape: 'box', parent: root, pos: v(-0.5, 0.7, -0.2), scale: v(0.4, 1.3, 0.4), euler: [20, 0, 25], m: M.crystalCyan })
    radius = 1
    rubbleM = M.crystalCyan
  } else if (kind === 'pillar') {
    colliders.push(spawn({ shape: 'cyl', parent: root, pos: v(0, 2.5, 0), scale: v(1.5, 5, 1.5), m: M.ruin, collider: true }))
    spawn({ shape: 'box', parent: root, pos: v(0, 5.2, 0), scale: v(2, 0.5, 2), m: M.ruinDark })
    spawn({ shape: 'box', parent: root, pos: v(0, 0.25, 0), scale: v(2, 0.5, 2), m: M.ruinDark })
    spawn({ shape: 'box', parent: root, pos: v(0, 3.4, 0.76), scale: v(0.5, 0.5, 0.05), m: M.goldGlow })
    radius = 1.1
    hp = 2
    rubbleM = M.ruinDark
  } else if (kind === 'wall') {
    colliders.push(spawn({ shape: 'box', parent: root, pos: v(0, 1.5, 0), scale: v(3.2, 3, 1), m: M.ruin, collider: true }))
    spawn({ shape: 'box', parent: root, pos: v(0, 1.6, 0.52), scale: v(2.2, 0.12, 0.05), euler: [0, 0, 18], m: M.goldGlow })
    spawn({ shape: 'box', parent: root, pos: v(0.3, 1.0, 0.52), scale: v(1.2, 0.1, 0.05), euler: [0, 0, -30], m: M.goldGlow })
    spawn({ shape: 'box', parent: root, pos: v(0, 1.6, -0.52), scale: v(2.2, 0.12, 0.05), euler: [0, 0, -18], m: M.goldGlow })
    radius = 1.8
    hp = 2
    rubbleM = M.ruinDark
  } else {
    colliders.push(spawn({ shape: 'box', parent: root, pos: v(0, 0.6, 0), scale: v(1.2, 1.2, 1.2), m: M.gold, collider: true }))
    spawn({ shape: 'sphere', parent: root, pos: v(0, 0.6, 0), scale: 0.9, m: opts.reward === 'heart' ? M.heartfruit : M.crystalCyan })
    spawn({ shape: 'box', parent: root, pos: v(0, 1.25, 0), scale: v(1.35, 0.15, 1.35), m: M.goldGlow })
    radius = 0.9
    rubbleM = M.gold
  }
  if (useModel) {
    // hide the primitive visuals but keep their colliders; show the GLB instead
    const kids: Entity[] = []
    for (const [e, t] of engine.getEntitiesWith(Transform)) if (t.parent === root) kids.push(e)
    for (const e of kids) {
      if (colliders.includes(e)) MeshRenderer.deleteFrom(e)
      else engine.removeEntity(e)
    }
    model(kind, root)
  }
  const rubble = spawn({ parent: root })
  for (let i = 0; i < (hasModel('stoneBlock') ? 3 : 4); i++) {
    if (hasModel('stoneBlock')) {
      const k = rand(0.45, 0.7)
      const h = spawn({ parent: rubble, pos: v(rand(-radius, radius) * 0.7, 0.1, rand(-radius, radius) * 0.7), euler: [rand(-20, 20), rand(0, 360), rand(-20, 20)], scale: v(k, k * 0.6, k) })
      model('stoneBlock', h)
    } else spawn({ shape: 'box', parent: rubble, pos: v(rand(-radius, radius), 0.15, rand(-radius, radius)), scale: v(rand(0.3, 0.7), rand(0.15, 0.35), rand(0.3, 0.6)), euler: [0, rand(0, 90), 0], m: rubbleM })
  }
  setVisible(rubble, false)
  const parts: Entity[] = []
  for (const [e, t] of engine.getEntitiesWith(Transform)) if (t.parent === root && e !== rubble) parts.push(e)
  items.push({
    parts,
    kind,
    root,
    colliders,
    rubble,
    pos: v(x, y, z),
    radius,
    maxHp: hp,
    hp,
    broken: false,
    regrowAt: 0,
    shake: 0,
    reward: opts.reward ?? 'energy',
    baseY: y
  })
}

/**
 * Smashable terrain covering the battlefield (Bananza-style): basalt outcrops and glowing
 * crystal clusters. Each one breaks into throwable fragments and regrows ~12 s later.
 * Vorax ploughs straight through them. Layout is seeded, so it's the same every visit.
 */
export function buildDestructibles() {
  let seed = 1337
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647)
  const spots: { x: number; z: number }[] = []
  const keepClear = [
    { x: SPAWN.x, z: SPAWN.z, r: 6 }, // where the player starts
    { x: ARENA_CENTER.x, z: ARENA_CENTER.z, r: 5 } // the centre medallion
  ]
  let tries = 0
  while (spots.length < 46 && tries++ < 6000) {
    const x = ARENA.minX + 3 + rnd() * (ARENA.maxX - ARENA.minX - 6)
    const z = ARENA.minZ + 3 + rnd() * (ARENA.maxZ - ARENA.minZ - 6)
    if (keepClear.some((k) => Math.hypot(x - k.x, z - k.z) < k.r)) continue
    if (spots.some((s) => Math.hypot(x - s.x, z - s.z) < 5.3)) continue
    spots.push({ x, z })
  }
  spots.forEach((s, i) => {
    make('rock', s.x, s.z, { yaw: rnd() * 360, size: 0.8 + rnd() * 0.5 })
  })
  // loose scree scattered between them (decoration only)
  {
    for (let i = 0; i < 24; i++) {
      const x = ARENA.minX + 1 + rnd() * (ARENA.maxX - ARENA.minX - 2)
      const z = ARENA.minZ + 1 + rnd() * (ARENA.maxZ - ARENA.minZ - 2)
      if (Math.hypot(x - SPAWN.x, z - SPAWN.z) < 3) continue
      const k = 0.25 + rnd() * 0.35
      if (hasModel('stoneBlock')) {
        const h = spawn({ pos: v(x, k * 0.2, z), euler: [rnd() * 30 - 15, rnd() * 360, rnd() * 30 - 15], scale: v(k * 1.4, k * 1.4, k * 1.4) })
        model('stoneBlock', h)
      } else stoneChunk({ pos: v(x, k * 0.3, z), scale: v(k * 1.3, k * 0.8, k), vein: false })
    }
  }
}

function breakIt(d: Destructible, byBoss = false) {
  d.broken = true
  d.hp = 0
  for (const c of d.colliders) MeshCollider.deleteFrom(c)
  // hide everything under root except rubble: hide root's visual children by moving them into rubble state
  setChildrenVisible(d, false)
  setVisible(d.rubble, true)
  const center = v(d.pos.x, d.pos.y + 1, d.pos.z)
  const m = d.kind === 'crystal' ? M.crystalCyan : d.kind === 'container' ? M.gold : d.kind === 'rock' ? M.rock : M.ruin
  burst(center, d.kind === 'wall' || d.kind === 'pillar' ? 12 : 8, m, 6, 0.4, 7)
  flash(center, 2.2, d.kind === 'crystal' ? M.crystalCyan : M.white, 0.25)
  sfx(d.kind === 'crystal' ? 'shatter' : 'smash')
  // rewards
  const frags = d.kind === 'pillar' || d.kind === 'wall' || d.kind === 'rock' ? 2 : d.kind === 'container' ? 0 : 1
  for (let i = 0; i < frags; i++) {
    const a = rand(0, Math.PI * 2)
    spawnFragment(d.kind === 'crystal' ? 'crystal' : 'rock', v(d.pos.x + Math.cos(a) * (d.radius + 0.8), 0, d.pos.z + Math.sin(a) * (d.radius + 0.8)), true)
  }
  if (d.kind === 'rock' && G.hearts < CFG.maxHearts && Math.random() < (G.hearts <= 2 ? 0.3 : 0.1)) spawnPickup('heart', v(d.pos.x + rand(-1, 1), 0, d.pos.z + rand(-1, 1)))
  else if (d.kind === 'crystal' || (d.kind === 'rock' && Math.random() < 0.25)) spawnPickup('shard', v(d.pos.x + rand(-1, 1), 0, d.pos.z + rand(-1, 1)))
  if (d.kind === 'container') spawnPickup(d.reward === 'heart' ? 'heart' : 'shard', v(d.pos.x, 0, d.pos.z), d.reward === 'energy' ? 3 : 1)
  if (d.kind === 'wall' && !byBoss) pip('A hidden path! Shortcuts let you slip away from him.', 1, 3)
  if (d.kind === 'rock' && Math.random() < 0.2) spawnPickup('shard', v(d.pos.x, 0, d.pos.z))
  d.regrowAt = d.kind === 'rock' || d.kind === 'crystal' ? G.now + 12 : 0
}

// visibility of everything under root (root itself is an empty transform)
function setChildrenVisible(d: Destructible, visible: boolean) {
  for (const e of d.parts) setVisible(e, visible)
}

function restore(d: Destructible) {
  d.broken = false
  d.hp = d.maxHp
  setChildrenVisible(d, true)
  setVisible(d.rubble, false)
  for (const c of d.colliders) {
    if (d.kind === 'pillar') MeshCollider.setCylinder(c)
    else if (d.kind === 'rock') MeshCollider.setSphere(c)
    else MeshCollider.setBox(c)
  }
}

/** Titan smash: hit the nearest intact object within reach. Returns true if something was hit. */
export function smashAt(p: Vector3, reach = 2.6): boolean {
  let best: Destructible | null = null
  let bestD = 1e9
  for (const d of items) {
    if (d.broken) continue
    if (Math.abs(p.y - d.baseY) > 2.5) continue
    const dist = hdist(p, d.pos) - d.radius
    if (dist < reach && dist < bestD) {
      best = d
      bestD = dist
    }
  }
  if (!best) return false
  best.hp -= 1
  best.shake = 0.35
  G.stats.smashes++
  if (best.hp <= 0) breakIt(best)
  else {
    sfx('smash', 0.8, 1.2)
    burst(v(best.pos.x, best.pos.y + 1.5, best.pos.z), 5, M.ruinDark, 4, 0.3, 5)
    popup(v(best.pos.x, best.pos.y + 3, best.pos.z), 'CRACK!', Color4.fromHexString('#FFC070'), 3)
  }
  return true
}

/** Vorax charging through objects destroys them. */
export function crushAround(p: Vector3, r: number) {
  for (const d of items) {
    if (!d.broken && hdist(p, d.pos) < r + d.radius) breakIt(d, true)
  }
}

export function resetDestructibles() {
  for (const d of items) if (d.broken || d.hp !== d.maxHp) restore(d)
  for (const pk of pickups) engine.removeEntity(pk.e)
  pickups.length = 0
}

// ---------------------------------------------------------------- pickups (Genesis Shards & Heartfruit)

type Pickup = { e: Entity; kind: 'shard' | 'heart'; pos: Vector3; t: number; life: number }
const pickups: Pickup[] = []

export function spawnPickup(kind: 'shard' | 'heart', at: Vector3, count = 1) {
  for (let i = 0; i < count; i++) {
    const x = at.x + (count > 1 ? rand(-1.2, 1.2) : 0)
    const z = at.z + (count > 1 ? rand(-1.2, 1.2) : 0)
    const y = groundHeight(x, z) + 0.8
    const e =
      kind === 'shard'
        ? spawn({ shape: 'sphere', pos: v(x, y, z), scale: 0.42, m: M.crystalGold })
        : spawn({ shape: 'sphere', pos: v(x, y, z), scale: 0.6, m: M.heartfruit })
    pickups.push({ e, kind, pos: v(x, y, z), t: rand(0, 6), life: 30 })
  }
}

export function destructiblesSystem(dt: number) {
  const pt = Transform.getOrNull(engine.PlayerEntity)
  for (const d of items) {
    if (d.shake > 0) {
      d.shake -= dt
      const t = Transform.getMutable(d.root)
      const k = Math.max(0, d.shake)
      t.position = v(d.pos.x + Math.sin(G.now * 80) * 0.12 * k * 3, d.pos.y, d.pos.z)
    }
    if (d.broken && d.regrowAt > 0 && G.now > d.regrowAt) {
      // don't regrow on top of the player
      if (!pt || hdist(pt.position, d.pos) > d.radius + 1.5) {
        restore(d)
        flash(v(d.pos.x, d.pos.y + 1, d.pos.z), 1.5, M.bloomRing, 0.4)
      }
    }
  }
  for (let i = pickups.length - 1; i >= 0; i--) {
    const p = pickups[i]
    p.t += dt
    p.life -= dt
    const tr = Transform.getMutable(p.e)
    tr.position = v(p.pos.x, p.pos.y + Math.sin(p.t * 3) * 0.15, p.pos.z)
    tr.rotation = { x: 0, y: Math.sin(p.t), z: 0, w: Math.cos(p.t) }
    let taken = false
    if (pt && G.mode === 'fight') {
      const dx = pt.position.x - p.pos.x
      const dz = pt.position.z - p.pos.z
      const dy = pt.position.y + 1 - p.pos.y
      if (dx * dx + dz * dz < 2.6 && Math.abs(dy) < 2) {
        taken = true
        if (p.kind === 'shard') {
          addEnergy(10)
          sfx('shard')
          popup(v(p.pos.x, p.pos.y + 1, p.pos.z), '+10 ENERGY', Color4.fromHexString('#FFE066'), 2.5)
        } else {
          if (G.hearts < CFG.maxHearts) {
            G.hearts++
            G.healFlash = 0.6
          }
          sfx('heal')
          popup(v(p.pos.x, p.pos.y + 1, p.pos.z), '+1 HEART', Color4.fromHexString('#FF6F9A'), 2.5)
        }
      }
    }
    if (taken || p.life <= 0) {
      engine.removeEntity(p.e)
      pickups.splice(i, 1)
    }
  }
}
