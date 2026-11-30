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
  /** uniform scale, or [x, y, z] for non-uniform fitting */
  scale?: number | [number, number, number]
  offset?: [number, number, number]
  rotation?: [number, number, number]
  /** Optional animation clip names inside the GLB. Leave empty if the model has none. */
  clips?: Partial<Record<'idle' | 'walk' | 'slam' | 'charge' | 'roar' | 'hit' | 'death', string>>
}

// Measurements come from inspecting the optimized GLBs (see ASSETS.md):
//  vorax / vorax_phase2  4.5 x 3.22 x 4.47, origin at the centre, faces +Z, feet at y = -1.61
//  battlefield           80 x 24 x 64 (foundation clipped), floor at y = 3.51, rising 1.18 deg toward glTF +X (= Decentraland -X, the loader mirrors X);
//                        open floor x -32..32, z -24..20 in model space
//  molten_wall           0.60 (X) x 0.26 (Y) x 0.15 (Z), origin at the centre
//  molten_pool           2.50 x 0.19 x 2.05 disc, origin at the centre
//  energy_ball           0.30 diameter
//  gauntlets             0.45 cube-ish, origin at the centre
export const VORAX_MODEL_SCALE = 1.37 // model units -> rig units (the rig is then scaled by Vorax's size)

export const ASSETS = {
  // Vorax hangs off his hip pivot; this offset puts the model's centre where the rig expects it.
  vorax: { src: 'assets/models/vorax_rig.glb', scale: VORAX_MODEL_SCALE, offset: [-0.58, 0.27, 0.82], rotation: [0, 0, 0], clips: {} } as AssetSlot,
  voraxPhase2: { src: 'assets/models/vorax2_rig.glb', scale: VORAX_MODEL_SCALE, offset: [-0.58, 0.27, 0.82], rotation: [0, 0, 0], clips: {} } as AssetSlot,
  // Battlefield: placed by world.ts (position/levelling) — scale/rotation here are applied under that.
  battlefield: { src: 'assets/models/battlefield.glb', scale: 1, rotation: [0, 0, 1.18] } as AssetSlot,
  // Hazards, fitted to a 1 m unit so the game can scale them freely
  moltenWall: { src: 'assets/models/molten_wall.glb', scale: [1 / 0.6, 1 / 0.264, 1 / 0.146], offset: [0, 0.5, 0] } as AssetSlot,
  moltenPuddle: { src: 'assets/models/molten_pool.glb', scale: [1 / 2.5, 0.6, 1 / 2.05], offset: [0, 0.02, 0] } as AssetSlot,
  energyBall: { src: 'assets/models/energy_ball.glb', scale: 1 / 0.3 } as AssetSlot,
  /** basalt chunks (fragments, armour plates, debris) reuse the molten wall model */
  // Your stone block (tex_mesh_6), matte, 3k tris. Unit-normalised to ~1 x 0.66 x 0.5 m.
  stoneBlock: { src: 'assets/models/stone_block.glb', scale: [1 / 0.6, 1 / 0.4, 1 / 0.3] } as AssetSlot,
  rockChunk: { src: '', // retired: looked like glossy orange shards in-client
    scale: [1 / 0.6, 1 / 0.264, 1 / 0.146] } as AssetSlot,
  // faceted obsidian spike cluster with molten cracks (tools/make_spike.py): 1 m tall, ~0.9 m wide
  crystalSpike: { src: 'assets/models/spike.glb', scale: 1 } as AssetSlot,
  // Gauntlets on the native avatar's hands
  gauntletTitan: { src: 'assets/models/gauntlet_titan.glb', scale: 0.8, offset: [0, 0, 0], rotation: [0, 0, 0] } as AssetSlot,
  gauntletVolt: { src: 'assets/models/gauntlet_volt.glb', scale: 0.8, offset: [0, 0, 0], rotation: [0, 0, 0] } as AssetSlot,
  // Moki is supplied but not used: Decentraland can't animate a custom player model (see README)
  // Moki, the hero (tex_mesh_10, stone golem, 6k tris). 0.32 m model -> ~1.7 m, feet on the ground.
  moki: { src: '', scale: 1 } as AssetSlot,
  // Moki cut into five rigid parts, each with its origin at its joint (shoulder / hip), so the
  // limbs can swing. 0.32 m model x 5.3 = ~1.7 m.
  // Moki with a skeleton (tools/rig_moki.py), one file per gauntlet pair; feet at the origin
  mokiTitanRig: { src: 'assets/models/moki_titan_rig.glb', scale: 5.3, offset: [0, 0.85, 0] } as AssetSlot,
  mokiVoltRig: { src: 'assets/models/moki_volt_rig.glb', scale: 5.3, offset: [0, 0.85, 0] } as AssetSlot,
  mokiBody: { src: 'assets/models/moki_body.glb', scale: 5.3 } as AssetSlot,
  mokiArmL: { src: 'assets/models/moki_armL.glb', scale: 5.3 } as AssetSlot,
  mokiArmR: { src: 'assets/models/moki_armR.glb', scale: 5.3 } as AssetSlot,
  mokiLegL: { src: 'assets/models/moki_legL.glb', scale: 5.3 } as AssetSlot,
  mokiLegR: { src: 'assets/models/moki_legR.glb', scale: 5.3 } as AssetSlot,
  // Breakable props / scenery (not used on the jade battlefield)
  crystal: { src: '', scale: 1 } as AssetSlot,
  rock: { src: '', scale: 1 } as AssetSlot,
  pillar: { src: '', scale: 1 } as AssetSlot,
  wall: { src: '', scale: 1 } as AssetSlot,
  container: { src: '', scale: 1 } as AssetSlot,
  tree: { src: '', scale: 1 } as AssetSlot,
  temple: { src: '', scale: 1 } as AssetSlot,
  arch: { src: '', scale: 1 } as AssetSlot,
  bridge: { src: '', scale: 1 } as AssetSlot,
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
  const sc = a.scale ?? 1
  const s = typeof sc === 'number' ? [sc, sc, sc] : sc
  const o = a.offset ?? [0, 0, 0]
  const r = a.rotation ?? [0, 0, 0]
  Transform.create(e, {
    parent,
    position: Vector3.create(o[0], o[1], o[2]),
    rotation: Quaternion.fromEulerDegrees(r[0], r[1], r[2]),
    scale: Vector3.create(s[0], s[1], s[2])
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
