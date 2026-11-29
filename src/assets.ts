// Replaceable 3D assets.
//
// Every visual in WORLDBREAKER has a primitive-shape fallback, so the game is complete
// without any models. To swap in a GLB (e.g. from Meshy or Aholo):
//   1. drop the file in assets/models/
//   2. set `src` below, e.g. src: 'assets/models/vorax.glb'
//   3. tune scale / offset / rotation until it lines up in the preview
// Gameplay (hit boxes, colliders, weak points) never depends on the model, so a model
// can be swapped at any time without breaking the fight.
import { engine, Entity, Transform, GltfContainer, ColliderLayer, Animator } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'

export type AssetSlot = {
  src: string
  scale?: number
  offset?: [number, number, number]
  rotation?: [number, number, number]
  /** Optional animation clip names inside the GLB. Leave empty if the model has none. */
  clips?: Partial<Record<'idle' | 'walk' | 'slam' | 'charge' | 'roar' | 'hit' | 'death', string>>
}

export const ASSETS = {
  // Vorax. Phase-2 model is optional; if empty the phase-1 model is tinted/scaled.
  // Offset [0, -4.2, 2.2] puts a model whose origin is on the ground between its back feet
  // (facing +Z) in the right place, because Vorax models hang off his body pivot. See ASSETS.md.
  vorax: { src: '', scale: 1, offset: [0, -4.2, 2.2], rotation: [0, 0, 0], clips: {} } as AssetSlot,
  voraxPhase2: { src: '', scale: 1, offset: [0, -4.2, 2.2], rotation: [0, 0, 0], clips: {} } as AssetSlot,
  // ---- Battlefield (supplied): one continuous jade arena. Origin at the arena centre on the floor.
  // When set, the built-in tiles/fence/pillars are hidden; the invisible boundary colliders stay.
  battlefield: { src: '', scale: 1 } as AssetSlot,
  // ---- Hazards (supplied). Each is authored at 1 m and scaled by the game:
  //   moltenWall   1 m long (X) × 1 m tall (Y) × 1 m thick (Z), origin at bottom centre
  //   moltenPuddle 1 m diameter disc, origin at centre on the floor
  //   crystalSpike 1 m tall spike, origin at its base
  //   energyBall   1 m diameter sphere, origin at centre
  moltenWall: { src: '', scale: 1 } as AssetSlot,
  moltenPuddle: { src: '', scale: 1 } as AssetSlot,
  crystalSpike: { src: '', scale: 1 } as AssetSlot,
  energyBall: { src: '', scale: 1 } as AssetSlot,
  // Breakable props (visual only; colliders stay primitive)
  crystal: { src: '', scale: 1 } as AssetSlot,
  rock: { src: '', scale: 1 } as AssetSlot,
  pillar: { src: '', scale: 1 } as AssetSlot,
  wall: { src: '', scale: 1 } as AssetSlot,
  container: { src: '', scale: 1 } as AssetSlot,
  // Scenery
  tree: { src: '', scale: 1 } as AssetSlot,
  temple: { src: '', scale: 1 } as AssetSlot,
  arch: { src: '', scale: 1 } as AssetSlot,
  bridge: { src: '', scale: 1 } as AssetSlot,
  // Characters / attachments
  pip: { src: '', scale: 1 } as AssetSlot,
  gauntlet: { src: '', scale: 1 } as AssetSlot
}

export type AssetKey = keyof typeof ASSETS

export function hasModel(key: AssetKey) {
  return !!ASSETS[key].src
}

/** Spawns the GLB for `key` under `parent`, or returns null when no model is configured. */
export function model(key: AssetKey, parent: Entity, collide = false): Entity | null {
  const a = ASSETS[key]
  if (!a.src) return null
  const e = engine.addEntity()
  const s = a.scale ?? 1
  const o = a.offset ?? [0, 0, 0]
  const r = a.rotation ?? [0, 0, 0]
  Transform.create(e, {
    parent,
    position: Vector3.create(o[0], o[1], o[2]),
    rotation: Quaternion.fromEulerDegrees(r[0], r[1], r[2]),
    scale: Vector3.create(s, s, s)
  })
  GltfContainer.create(e, {
    src: a.src,
    visibleMeshesCollisionMask: collide ? ColliderLayer.CL_PHYSICS : ColliderLayer.CL_NONE,
    invisibleMeshesCollisionMask: collide ? ColliderLayer.CL_PHYSICS : ColliderLayer.CL_NONE
  })
  const clips = a.clips ? Object.values(a.clips).filter((c): c is string => !!c) : []
  if (clips.length) {
    Animator.create(e, {
      states: clips.map((clip) => ({ clip, playing: clip === a.clips?.idle, loop: true, shouldReset: false }))
    })
  }
  return e
}

/** Plays a named clip on a model entity if that clip is configured. Safe to call always. */
export function playClip(e: Entity | null, key: AssetKey, which: keyof NonNullable<AssetSlot['clips']>) {
  if (!e) return
  const clip = ASSETS[key].clips?.[which]
  if (!clip || !Animator.has(e)) return
  Animator.playSingleAnimation(e, clip, true)
}
