// Victory cinematic: when Vorax falls the camera cuts to a side shot of him shattering, then
// sweeps up to an aerial view of the restored arena, then hands control back to the player.
// The player is frozen while the scene owns the camera, and both are released on a deadline
// even if something else goes wrong.
import { engine, Entity, Transform, VirtualCamera, MainCamera, InputModifier } from '@dcl/sdk/ecs'
import { Quaternion, Vector3 } from '@dcl/sdk/math'
import { ARENA_CENTER, v } from './util'
import { G } from './state'

let sideCam: Entity | null = null
let aerialCam: Entity | null = null
let lookTarget: Entity | null = null
let releaseAt = 0
let active = false

function ensure() {
  if (sideCam) return
  lookTarget = engine.addEntity()
  Transform.create(lookTarget, { position: v(ARENA_CENTER.x, 4, ARENA_CENTER.z) })
  sideCam = engine.addEntity()
  Transform.create(sideCam, { position: v(ARENA_CENTER.x, 8, ARENA_CENTER.z - 20) })
  VirtualCamera.create(sideCam, { lookAtEntity: lookTarget, fov: 55, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(1.1) } })
  aerialCam = engine.addEntity()
  const ap = v(ARENA_CENTER.x, 40, ARENA_CENTER.z - 34)
  Transform.create(aerialCam, { position: ap, rotation: Quaternion.fromLookAt(ap, v(ARENA_CENTER.x, 0, ARENA_CENTER.z + 2)) })
  VirtualCamera.create(aerialCam, { fov: 62, defaultTransition: { transitionMode: VirtualCamera.Transition.Time(3.5) } })
}

function setCam(e: Entity | undefined) {
  const cam = MainCamera.getMutableOrNull(engine.CameraEntity)
  if (cam) cam.virtualCameraEntity = e
  else if (e) MainCamera.create(engine.CameraEntity, { virtualCameraEntity: e })
}

/** Side-on shot of Vorax breaking apart. `pos` is his position, `yaw` his facing (degrees). */
export function finaleSideShot(pos: Vector3, yaw: number, height: number) {
  ensure()
  const r = (yaw * Math.PI) / 180
  // to his side and a little in front, so we see the profile of the collapse
  const sideX = Math.cos(r)
  const sideZ = -Math.sin(r)
  const fwdX = Math.sin(r)
  const fwdZ = Math.cos(r)
  const camPos = v(pos.x + sideX * 24 + fwdX * 9, 7.5, pos.z + sideZ * 24 + fwdZ * 9)
  Transform.getMutable(sideCam!).position = camPos
  Transform.getMutable(lookTarget!).position = v(pos.x, height, pos.z)
  setCam(sideCam!)
  InputModifier.createOrReplace(engine.PlayerEntity, { mode: InputModifier.Mode.Standard({ disableAll: true }) })
  active = true
  releaseAt = G.now + 14 // safety deadline
}

/** Sweeping aerial view of the restored world. */
export function finaleAerial() {
  ensure()
  setCam(aerialCam!)
  active = true
  releaseAt = Math.min(releaseAt, G.now + 9)
}

/** Back to the normal player camera and controls. */
export function finaleRelease() {
  if (!active) return
  active = false
  setCam(undefined)
  InputModifier.deleteFrom(engine.PlayerEntity)
}

export function finaleSystem() {
  if (active && G.now > releaseAt) finaleRelease()
}
