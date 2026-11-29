// Spreading violet corruption: a grid of reusable ground patches with four states.
import { engine, Entity, Transform, MeshRenderer, Material, MaterialTransparencyMode } from '@dcl/sdk/ecs'
import { Vector3, Color4 } from '@dcl/sdk/math'
import { M, applyMat, spawn, setVisible, v, groundHeight, rand, ARENA } from './util'
import { G, CFG, addEnergy, SPAWN } from './state'
import { popup, flyInto } from './effects'
import { inRiver } from './world'

type CellState = 'healthy' | 'warning' | 'corrupted' | 'restored'
type Cell = { e: Entity; lava: Entity | null; d: number; grow: number; shrink: number; x: number; z: number; y: number; state: CellState; t: number; ix: number; iz: number }

const SIZE = 5
const ORIGIN_X = ARENA.minX
const ORIGIN_Z = ARENA.minZ
const NX = Math.floor((ARENA.maxX - ARENA.minX) / SIZE)
const NZ = Math.floor((ARENA.maxZ - ARENA.minZ) / SIZE)
const grid: (Cell | null)[][] = []
const cells: Cell[] = []
let spreadTimer = 0
export let corruptionRate = 0 // seconds between spread ticks (0 = no spreading)
const MAX_SHARE = 0.3
let exposure = 0

function cellAt(x: number, z: number): Cell | null {
  const ix = Math.floor((x - ORIGIN_X) / SIZE)
  const iz = Math.floor((z - ORIGIN_Z) / SIZE)
  if (ix < 0 || iz < 0 || ix >= NX || iz >= NZ) return null
  return grid[ix][iz]
}

export function buildCorruption() {
  for (let ix = 0; ix < NX; ix++) {
    grid.push([])
    for (let iz = 0; iz < NZ; iz++) {
      const x = ORIGIN_X + ix * SIZE + SIZE / 2
      const z = ORIGIN_Z + iz * SIZE + SIZE / 2
      const h = groundHeight(x, z)
      const d = SIZE / 2 - 0.2
      const flat = [groundHeight(x - d, z - d), groundHeight(x + d, z - d), groundHeight(x - d, z + d), groundHeight(x + d, z + d)].every(
        (k) => Math.abs(k - h) < 0.01
      )
      const wet = inRiver(x, z) || inRiver(x, z - 1.4) || inRiver(x, z + 1.4)
      const nearSpawn = Math.abs(x - SPAWN.x) < 6 && z < SPAWN.z + 6
      if (!flat || wet || nearSpawn) {
        grid[ix].push(null)
        continue
      }
      // round, slightly irregular molten pools that overlap into organic shapes
      const pd = SIZE * rand(1.12, 1.32)
      const jx = x + rand(-0.4, 0.4)
      const jz = z + rand(-0.4, 0.4)
      const e = spawn({ shape: 'cyl', pos: v(jx, h + 0.04 + rand(0, 0.01), jz), scale: v(pd, 0.06, pd * rand(0.8, 1)), euler: [0, rand(0, 180), 0], m: M.molten })
      setVisible(e, false)
      // magma pool decal: crust plates split by glowing cracks, soft round edge
      const holder = spawn({ pos: v(jx, h + 0.03 + (ix * 7 + iz * 3) % 5 * 0.004, jz), scale: v(pd, 1, pd), euler: [0, rand(0, 360), 0] })
      const plane = spawn({ parent: holder, euler: [90, 0, 0] })
      MeshRenderer.setPlane(plane)
      Material.setPbrMaterial(plane, {
        texture: Material.Texture.Common({ src: 'assets/textures/lava_pool.png' }),
        emissiveTexture: Material.Texture.Common({ src: 'assets/textures/lava_pool_glow.png' }),
        emissiveColor: Color4.create(1, 0.55, 0.2, 1),
        emissiveIntensity: 2.2,
        transparencyMode: MaterialTransparencyMode.MTM_ALPHA_BLEND,
        roughness: 0.7,
        metallic: 0
      })
      setVisible(holder, false)
      const lava: Entity | null = holder
      const c: Cell = { e, lava, d: pd, grow: 1, shrink: 0, x, z, y: h, state: 'healthy', t: 0, ix, iz }
      grid[ix].push(c)
      cells.push(c)
    }
  }
}

function setState(c: Cell, s: CellState, t = 0) {
  // pools grow out of the floor when they form, and shrink away when purified
  if (s === 'corrupted' && c.state !== 'corrupted') c.grow = 0
  if (c.state === 'corrupted' && s === 'restored' && c.lava) {
    c.shrink = 0.45
    c.state = s
    c.t = t
    return
  }
  c.state = s
  c.t = t
  if (c.lava) setVisible(c.lava, s === 'corrupted')
  if (s === 'healthy' || (s === 'corrupted' && c.lava)) {
    setVisible(c.e, false)
    return
  }
  setVisible(c.e, true)
  applyMat(c.e, s === 'warning' ? M.moltenWarn : s === 'corrupted' ? M.molten : M.jadeGlow)
  const tr = Transform.getMutable(c.e)
  tr.scale = v(c.d, s === 'corrupted' ? 0.1 : 0.06, tr.scale.z)
}

function corruptedCount() {
  let n = 0
  for (const c of cells) if (c.state === 'corrupted' || c.state === 'warning') n++
  return n
}

function capacity() {
  return Math.floor(cells.length * MAX_SHARE)
}

/** Mark cells within radius as warning; they become corrupted after `delay` seconds. */
export function corruptArea(p: Vector3, radius: number, delay = 1.6) {
  let budget = capacity() - corruptedCount()
  const list = cells
    .filter((c) => c.state === 'healthy' && Math.hypot(c.x - p.x, c.z - p.z) < radius + SIZE * 0.5)
    .sort((a, b) => Math.hypot(a.x - p.x, a.z - p.z) - Math.hypot(b.x - p.x, b.z - p.z))
  for (const c of list) {
    if (budget <= 0) break
    setState(c, 'warning', delay)
    budget--
  }
}

/** Cone of corruption from `origin` toward `dir` (normalized, horizontal). */
export function corruptCone(origin: Vector3, dir: Vector3, length: number, halfAngleDeg: number, delay = 1.6) {
  let budget = capacity() - corruptedCount()
  const cos = Math.cos((halfAngleDeg * Math.PI) / 180)
  for (const c of cells) {
    if (budget <= 0) break
    if (c.state !== 'healthy') continue
    const dx = c.x - origin.x
    const dz = c.z - origin.z
    const d = Math.hypot(dx, dz)
    if (d < 2 || d > length) continue
    if ((dx * dir.x + dz * dir.z) / d < cos) continue
    setState(c, 'warning', delay)
    budget--
  }
}

export function setCorruptionRate(seconds: number) {
  corruptionRate = seconds
}

/** Volt discharge purification. Returns the number of newly purified patches. */
export function purify(p: Vector3, radius: number): number {
  let n = 0
  for (const c of cells) {
    if (Math.hypot(c.x - p.x, c.z - p.z) > radius + SIZE * 0.55) continue
    if (c.state === 'corrupted') {
      n++
      setState(c, 'restored', 10)
    } else if (c.state === 'warning') {
      setState(c, 'restored', 10)
    } else if (c.state === 'healthy') {
      setState(c, 'restored', 10)
    }
  }
  if (n > 0) {
    addEnergy(5 * n)
    G.stats.purified += n
    popup(v(p.x, p.y + 2.5, p.z), `+${5 * n} ENERGY`, Color4.fromHexString('#7DFFB0'), 3)
  }
  return n
}

/** Vorax absorbs every corrupted patch (phase 3 transformation). */
export function absorbAll(target: () => Vector3) {
  let k = 0
  for (const c of cells) {
    if (c.state === 'corrupted' || c.state === 'warning') {
      if (k++ < 14) flyInto(v(c.x, c.y + 0.3, c.z), target, M.molten, 1.2 + Math.random() * 0.6, 0.6)
      setState(c, 'healthy')
    }
  }
}

export function clearCorruption(restoreLook = false) {
  for (const c of cells) {
    if (restoreLook && c.state !== 'healthy') setState(c, 'restored', rand(2, 5))
    else setState(c, 'healthy')
  }
  exposure = 0
}

export function worldPurifiedPct(): number {
  const total = G.stats.corruptedTotal
  if (total <= 0) return 100
  return Math.round(Math.min(1, G.stats.purified / total) * 100)
}

export function corruptionSystem(dt: number, onHurt: (reason: string) => void) {
  for (const c of cells) {
    if (c.state === 'warning') {
      c.t -= dt
      // pulse the warning
      const s = 0.06 + Math.abs(Math.sin(G.now * 8)) * 0.08
      Transform.getMutable(c.e).scale.y = s
      if (c.t <= 0) {
        setState(c, 'corrupted')
        G.stats.corruptedTotal++
      }
    } else if (c.state === 'corrupted' && !c.lava) {
      Transform.getMutable(c.e).scale.y = 0.09 + Math.sin(G.now * 3 + c.x * 0.7 + c.z) * 0.03
    }
    if (c.state === 'corrupted' && c.lava && c.grow < 1) {
      c.grow = Math.min(1, c.grow + dt / 0.8)
      const k = 0.25 + 0.75 * (1 - (1 - c.grow) * (1 - c.grow))
      Transform.getMutable(c.lava).scale = v(c.d * k, 1, c.d * k)
    }
    if (c.shrink > 0 && c.lava) {
      c.shrink -= dt
      const k = Math.max(0.01, c.shrink / 0.45)
      Transform.getMutable(c.lava).scale = v(c.d * k, 1, c.d * k)
      if (c.shrink <= 0) {
        setVisible(c.lava, false)
        setVisible(c.e, true)
        applyMat(c.e, M.jadeGlow)
      }
    }
    if (c.state === 'restored') {
      c.t -= dt
      if (c.t <= 0) setState(c, 'healthy')
    }
  }
  // spreading
  if (corruptionRate > 0 && G.mode === 'fight') {
    spreadTimer -= dt
    if (spreadTimer <= 0) {
      spreadTimer = corruptionRate
      let budget = capacity() - corruptedCount()
      const sources = cells.filter((c) => c.state === 'corrupted')
      for (const s of sources) {
        if (budget <= 0) break
        if (Math.random() > 0.35) continue
        const dirs = [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1]
        ]
        const [dx, dz] = dirs[Math.floor(Math.random() * 4)]
        const nx = s.ix + dx
        const nz = s.iz + dz
        if (nx < 0 || nz < 0 || nx >= NX || nz >= NZ) continue
        const n = grid[nx][nz]
        if (n && n.state === 'healthy') {
          setState(n, 'warning', 1.8)
          budget--
        }
      }
    }
  }
  // damage the player standing on corruption
  const pt = Transform.getOrNull(engine.PlayerEntity)
  if (!pt || G.mode !== 'fight') {
    exposure = 0
    return
  }
  const c = cellAt(pt.position.x, pt.position.z)
  if (c && c.state === 'corrupted' && pt.position.y < c.y + 0.9) {
    exposure += dt
    if (exposure >= CFG.corruptionTick) {
      exposure = 0
      onHurt('corruption')
    }
  } else {
    exposure = 0
  }
}

export function playerOnCorruption(): boolean {
  const pt = Transform.getOrNull(engine.PlayerEntity)
  if (!pt) return false
  const c = cellAt(pt.position.x, pt.position.z)
  return !!c && c.state === 'corrupted'
}
