// Shared helpers: entity construction, materials, math and terrain height.
import {
  engine,
  Entity,
  Transform,
  MeshRenderer,
  MeshCollider,
  Material,
  MaterialTransparencyMode,
  VisibilityComponent
} from '@dcl/sdk/ecs'
import { Color3, Color4, Quaternion, Vector3 } from '@dcl/sdk/math'

// ---------------------------------------------------------------- materials

export type MatDef = {
  c: Color4
  e?: Color3
  ei?: number
  m?: number
  r?: number
  alpha?: boolean
}

export function hex(h: string, a = 1): Color4 {
  const c = Color4.fromHexString(h)
  return Color4.create(c.r, c.g, c.b, a)
}
export function hex3(h: string): Color3 {
  const c = Color4.fromHexString(h)
  return Color3.create(c.r, c.g, c.b)
}

export function mat(c: string, opts: Partial<Omit<MatDef, 'c'>> & { a?: number; glow?: string } = {}): MatDef {
  return {
    c: hex(c, opts.a ?? 1),
    e: opts.glow ? hex3(opts.glow) : opts.e,
    ei: opts.ei,
    m: opts.m,
    r: opts.r,
    alpha: opts.alpha ?? (opts.a !== undefined && opts.a < 1)
  }
}

export function applyMat(e: Entity, d: MatDef) {
  Material.setPbrMaterial(e, {
    albedoColor: d.c,
    emissiveColor: d.e,
    emissiveIntensity: d.ei ?? (d.e ? 1 : 0),
    metallic: d.m ?? 0,
    roughness: d.r ?? 0.85,
    transparencyMode: d.alpha ? MaterialTransparencyMode.MTM_ALPHA_BLEND : MaterialTransparencyMode.MTM_OPAQUE,
    castShadows: !d.alpha
  })
}

// Palette shared across the scene so materials are reused.
export const M = {
  grass: mat('#7BC86C'),
  grassDark: mat('#5AA65A'),
  grove: mat('#4FB59B'),
  ruinGround: mat('#CDB98F'),
  path: mat('#E8C98A'),
  stone: mat('#B8A88F'),
  stoneDark: mat('#8C7E6A'),
  ruin: mat('#D9C7A3'),
  ruinDark: mat('#A8977A'),
  moss: mat('#6DBE5A'),
  cliff: mat('#8E7BA8'),
  cliffDark: mat('#6E5C8A'),
  cliffTop: mat('#7CC96B'),
  water: mat('#4FC3F7', { a: 0.75, glow: '#2FA8E0', ei: 0.6 }),
  waterMurky: mat('#7A4FA0', { a: 0.8, glow: '#6A2C90', ei: 0.4 }),
  foam: mat('#E8FBFF', { a: 0.8, glow: '#FFFFFF', ei: 0.4 }),
  crystalCyan: mat('#5FF4FF', { glow: '#3FE0FF', ei: 1.6, a: 0.9, r: 0.2 }),
  crystalPink: mat('#FF7BD5', { glow: '#FF4FC8', ei: 1.6, a: 0.9, r: 0.2 }),
  crystalGold: mat('#FFD55A', { glow: '#FFB830', ei: 1.8, r: 0.2 }),
  trunk: mat('#8B5A3C'),
  leafPink: mat('#FF9ECF'),
  leafTeal: mat('#4DD0B5'),
  leafGreen: mat('#58C25A'),
  petalPink: mat('#FF6FB5', { glow: '#FF6FB5', ei: 0.25 }),
  petalYellow: mat('#FFE066', { glow: '#FFD23F', ei: 0.3 }),
  petalBlue: mat('#7FB8FF', { glow: '#5F98FF', ei: 0.25 }),
  petalGrey: mat('#9A9A9A'),
  stem: mat('#3FA34D'),
  gold: mat('#FFC94A', { m: 0.7, r: 0.35 }),
  goldGlow: mat('#FFE08A', { glow: '#FFC94A', ei: 2 }),
  white: mat('#FFFFFF', { glow: '#FFFFFF', ei: 2 }),
  black: mat('#111111'),
  // boss
  vBody: mat('#5B5470', { r: 0.9 }),
  vBodyDark: mat('#433C55', { r: 0.9 }),
  vArmour: mat('#9C8FB0', { m: 0.3, r: 0.5 }),
  vArmourTrim: mat('#FFC94A', { m: 0.7, r: 0.35 }),
  vHorn: mat('#B388FF', { glow: '#9C6BFF', ei: 1.2, r: 0.2 }),
  vHornHot: mat('#FF8BD8', { glow: '#FF4FD8', ei: 3, r: 0.2 }),
  vCore: mat('#C070FF', { glow: '#A040FF', ei: 3 }),
  vCoreHot: mat('#FFFFFF', { glow: '#FF9BFF', ei: 6 }),
  vEye: mat('#FFE14D', { glow: '#FFD000', ei: 3 }),
  vEyeAngry: mat('#FF5A3C', { glow: '#FF2A00', ei: 4 }),
  vClaw: mat('#E8E0FF', { r: 0.3 }),
  vFinal: mat('#2E2440', { r: 0.9 }),
  vCrack: mat('#FF4FD8', { glow: '#FF4FD8', ei: 3 }),
  vShield: mat('#B060FF', { a: 0.28, glow: '#A040FF', ei: 1.2 }),
  vMouth: mat('#FF7A30', { glow: '#FF5A10', ei: 3 }),
  // telegraphs / fx
  warn: mat('#FF3030', { a: 0.35, glow: '#FF2020', ei: 1.2 }),
  warnStrong: mat('#FF5030', { a: 0.55, glow: '#FF3010', ei: 2 }),
  shock: mat('#FFE6B0', { a: 0.85, glow: '#FFB040', ei: 2 }),
  corruptWarn: mat('#B040D0', { a: 0.35, glow: '#9020B0', ei: 1 }),
  corrupt: mat('#2A0E3A', { a: 0.9, glow: '#A020C0', ei: 0.9 }),
  restored: mat('#7DFFB0', { a: 0.45, glow: '#3DFF90', ei: 1.2 }),
  projSmall: mat('#FF7BF0', { glow: '#FF3FE0', ei: 4 }),
  projBig: mat('#FF8A3C', { glow: '#FF5010', ei: 5 }),
  projUltimate: mat('#FFFFFF', { glow: '#FF60FF', ei: 7 }),
  projReflect: mat('#9FE8FF', { glow: '#3FC8FF', ei: 6 }),
  titan: mat('#FF8A2B', { glow: '#FF6A00', ei: 1.6, m: 0.3, r: 0.4 }),
  titanDark: mat('#B5541C', { glow: '#FF4A00', ei: 0.4, m: 0.3, r: 0.5 }),
  volt: mat('#3FA9FF', { glow: '#2F8FFF', ei: 2, m: 0.2, r: 0.3 }),
  voltDark: mat('#1E4E9A', { glow: '#3FA9FF', ei: 0.6, m: 0.2, r: 0.4 }),
  bloom: mat('#2ED47A', { glow: '#20B860', ei: 1.4, r: 0.5 }),
  bloomPink: mat('#FF8FD0', { glow: '#FF5FB8', ei: 1.4, r: 0.5 }),
  voltField: mat('#7FD8FF', { a: 0.25, glow: '#3FA9FF', ei: 2 }),
  voltPerfect: mat('#FFFFFF', { a: 0.45, glow: '#9FE8FF', ei: 4 }),
  bloomRing: mat('#7DFFB0', { a: 0.4, glow: '#3DFF90', ei: 2 }),
  titanRing: mat('#FFB060', { a: 0.6, glow: '#FF7A10', ei: 2 }),
  pip: mat('#FFD54A', { glow: '#FFC020', ei: 2.5, a: 0.92 }),
  seed: mat('#4BE38A', { glow: '#FF6FD0', ei: 1.5 }),
  rock: mat('#9C8B78'),
  heartfruit: mat('#FF4F7A', { glow: '#FF2F60', ei: 1.2 }),
  dizzy: mat('#FFE14D', { glow: '#FFE14D', ei: 3 }),
  ivory: mat('#F2EAD8', { r: 0.6 }),
  trailOrange: mat('#FF9A40', { a: 0.45, glow: '#FF6A10', ei: 3 }),
  trailBlue: mat('#9FE8FF', { a: 0.45, glow: '#3FC8FF', ei: 3 }),
  trailViolet: mat('#E070FF', { a: 0.45, glow: '#C040FF', ei: 3 }),
  trailGold: mat('#FFE08A', { a: 0.45, glow: '#FFC94A', ei: 2.5 }),
  shellOrange: mat('#FFB070', { a: 0.3, glow: '#FF7020', ei: 2 }),
  shellBlue: mat('#BFF0FF', { a: 0.3, glow: '#5FD0FF', ei: 2 }),
  shellViolet: mat('#F0B0FF', { a: 0.3, glow: '#D060FF', ei: 2.5 }),
  crack: mat('#24183A', { r: 1 }),
  crackGlow: mat('#FF7A30', { glow: '#FF5010', ei: 2.5 }),
  dust: mat('#E8D2A8', { a: 0.6 }),
  // molten corruption
  molten: mat('#3A0A12', { glow: '#FF4A12', ei: 1.8, r: 0.4 }),
  moltenHot: mat('#FF8A2A', { glow: '#FF6A10', ei: 3.2, r: 0.3 }),
  moltenWarn: mat('#FF7A30', { a: 0.35, glow: '#FF5A10', ei: 1.6 }),
  moltenWave: mat('#FF7A2A', { a: 0.85, glow: '#FF4A00', ei: 3 }),
  jadeGlow: mat('#7FFFD4', { a: 0.45, glow: '#3FFFC0', ei: 1.8 }),
  spike: mat('#7FE8FF', { glow: '#3FC8FF', ei: 1.8, a: 0.92, r: 0.15 }),
  spikeWarn: mat('#BFF4FF', { a: 0.45, glow: '#7FE0FF', ei: 2 })
}

// ---------------------------------------------------------------- entities

export type Shape = 'box' | 'sphere' | 'cyl' | 'cone' | 'plane'

export type SpawnOpts = {
  shape?: Shape
  pos?: Vector3
  scale?: Vector3 | number
  rot?: Quaternion
  euler?: [number, number, number]
  parent?: Entity
  m?: MatDef
  collider?: boolean
  rTop?: number
  rBot?: number
}

export function v(x: number, y: number, z: number) {
  return Vector3.create(x, y, z)
}

export function spawn(o: SpawnOpts = {}): Entity {
  const e = engine.addEntity()
  const scale = typeof o.scale === 'number' ? v(o.scale, o.scale, o.scale) : o.scale ?? v(1, 1, 1)
  Transform.create(e, {
    position: o.pos ?? v(0, 0, 0),
    scale,
    rotation: o.rot ?? (o.euler ? Quaternion.fromEulerDegrees(o.euler[0], o.euler[1], o.euler[2]) : Quaternion.Identity()),
    parent: o.parent
  })
  switch (o.shape) {
    case 'box':
      MeshRenderer.setBox(e)
      if (o.collider) MeshCollider.setBox(e)
      break
    case 'sphere':
      MeshRenderer.setSphere(e)
      if (o.collider) MeshCollider.setSphere(e)
      break
    case 'cyl':
      MeshRenderer.setCylinder(e, o.rBot ?? 0.5, o.rTop ?? 0.5)
      if (o.collider) MeshCollider.setCylinder(e, o.rBot ?? 0.5, o.rTop ?? 0.5)
      break
    case 'cone':
      MeshRenderer.setCylinder(e, o.rBot ?? 0.5, o.rTop ?? 0)
      if (o.collider) MeshCollider.setCylinder(e, o.rBot ?? 0.5, o.rTop ?? 0)
      break
    case 'plane':
      MeshRenderer.setPlane(e)
      if (o.collider) MeshCollider.setPlane(e)
      break
  }
  if (o.m) applyMat(e, o.m)
  return e
}

export function setVisible(e: Entity, visible: boolean) {
  VisibilityComponent.createOrReplace(e, { visible, propagateToChildren: true })
}

export function setPos(e: Entity, p: Vector3) {
  const t = Transform.getMutable(e)
  t.position = Vector3.create(p.x, p.y, p.z)
}

export function setScale(e: Entity, s: Vector3 | number) {
  const t = Transform.getMutable(e)
  t.scale = typeof s === 'number' ? v(s, s, s) : Vector3.create(s.x, s.y, s.z)
}

export function setRot(e: Entity, x: number, y: number, z: number) {
  Transform.getMutable(e).rotation = Quaternion.fromEulerDegrees(x, y, z)
}

// ---------------------------------------------------------------- math

export const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x)
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const rand = (a: number, b: number) => a + Math.random() * (b - a)
export const pick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)]
export const hdist = (a: Vector3, b: Vector3) => Math.hypot(a.x - b.x, a.z - b.z)

/** Move value toward target by at most step. */
export function approach(x: number, target: number, step: number) {
  if (x < target) return Math.min(target, x + step)
  return Math.max(target, x - step)
}

/** Exponential smoothing that is frame-rate independent. */
export function smooth(x: number, target: number, rate: number, dt: number) {
  return target + (x - target) * Math.exp(-rate * dt)
}

/** Shortest signed angle difference in degrees. */
export function angleDiff(a: number, b: number) {
  let d = (b - a) % 360
  if (d > 180) d -= 360
  if (d < -180) d += 360
  return d
}

/** Yaw (degrees) that makes +Z point from `from` toward `to`. */
export function yawTo(from: Vector3, to: Vector3) {
  return (Math.atan2(to.x - from.x, to.z - from.z) * 180) / Math.PI
}

export function forwardFromYaw(yawDeg: number) {
  const r = (yawDeg * Math.PI) / 180
  return v(Math.sin(r), 0, Math.cos(r))
}

// ---------------------------------------------------------------- terrain

// Walkable area of the arena (the cliffs sit outside it).
/** Scene size in metres. Must equal scene.json's parcel grid × 16 (6 × 6 parcels = 96 m). */
export const WORLD = 96
/** The open jade floor inside the Genesis Sanctuary model (measured from the battlefield GLB). */
export const ARENA = { minX: 18, maxX: 78, minZ: 27, maxZ: 69 }
export const ARENA_CENTER = { x: (ARENA.minX + ARENA.maxX) / 2, z: (ARENA.minZ + ARENA.maxZ) / 2 }
/** Gameplay layout was designed on a 64 m map whose arena spanned 6..58; K maps sizes onto the real arena. */
export const K = (ARENA.maxX - ARENA.minX + ARENA.maxZ - ARENA.minZ) / 2 / 52
/** A layout position (in the 64 m design space) converted to real arena coordinates. */
export function P(x: number, z: number, y = 0) {
  return Vector3.create(ARENA.minX + ((x - 6) / 52) * (ARENA.maxX - ARENA.minX), y, ARENA.minZ + ((z - 6) / 52) * (ARENA.maxZ - ARENA.minZ))
}


type HeightBlock = { minX: number; maxX: number; minZ: number; maxZ: number; top: number }
type Ramp = { minX: number; maxX: number; minZ: number; maxZ: number; axis: 'x' | 'z'; from: number; to: number }

export const heightBlocks: HeightBlock[] = []
export const ramps: Ramp[] = []

export function groundHeight(x: number, z: number): number {
  let h = 0
  for (const b of heightBlocks) {
    if (x >= b.minX && x <= b.maxX && z >= b.minZ && z <= b.maxZ) h = Math.max(h, b.top)
  }
  for (const r of ramps) {
    if (x >= r.minX && x <= r.maxX && z >= r.minZ && z <= r.maxZ) {
      const t = r.axis === 'x' ? (x - r.minX) / (r.maxX - r.minX) : (z - r.minZ) / (r.maxZ - r.minZ)
      h = Math.max(h, lerp(r.from, r.to, t))
    }
  }
  return h
}

export function clampToArena(p: Vector3, margin = 0): Vector3 {
  return v(
    clamp(p.x, ARENA.minX + margin, ARENA.maxX - margin),
    p.y,
    clamp(p.z, ARENA.minZ + margin, ARENA.maxZ - margin)
  )
}

/** Soft round sprite for particle effects (otherwise particles render as hard squares). */
export const SPARK_TEX = { src: 'assets/textures/spark.png' }

// Grey-green stone with moss and a gold vein (the throwable rock look)
export const STONE_M = mat('#858A80', { r: 0.92 })
export const STONE_M2 = mat('#6F756C', { r: 0.95 })
export const MOSS_M = mat('#5C8A45', { r: 1 })
export const VEIN_M = mat('#E2B24C', { glow: '#FFB830', ei: 0.9, m: 0.5, r: 0.4 })

/**
 * A chunky stone: a main block with a mossy cap, a gold vein and a side lump.
 * Returns the main block (it has a mesh, so its material can be swapped for highlighting).
 */
export function stoneChunk(o: { pos: Vector3; scale: Vector3; parent?: Entity; euler?: [number, number, number]; vein?: boolean }): Entity {
  const e = spawn({ shape: 'box', pos: o.pos, scale: o.scale, euler: o.euler ?? [rand(-12, 12), rand(0, 360), rand(-12, 12)], m: STONE_M, parent: o.parent })
  spawn({ shape: 'box', parent: e, pos: v(0.05, 0.42, -0.04), scale: v(0.82, 0.2, 0.8), euler: [4, 18, -3], m: MOSS_M })
  spawn({ shape: 'box', parent: e, pos: v(0.34, -0.08, 0.2), scale: v(0.5, 0.72, 0.62), euler: [0, 35, 8], m: STONE_M2 })
  spawn({ shape: 'box', parent: e, pos: v(-0.3, -0.2, -0.22), scale: v(0.55, 0.55, 0.6), euler: [10, -25, 0], m: STONE_M2 })
  if (o.vein !== false) spawn({ shape: 'box', parent: e, pos: v(0, 0.05, 0.505), scale: v(0.9, 0.07, 0.02), euler: [0, 0, 16], m: VEIN_M })
  return e
}
