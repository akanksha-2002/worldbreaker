// Sky, sun, fog and scene lights. The fog hides the world outside the arena and the sky colours
// set the ambient light, so each phase of the fight gets its own mood.
// Mobile clients ignore Skybox/Sun/EnvironmentFog, and desktop "Low" renders no scene lights:
// nothing gameplay-critical depends on any of this (emissive materials carry the readability).
import { engine, Entity, Transform, LightSource, Skybox, Sun, EnvironmentFog, SkyboxTime, TransitionMode, ColorGradient } from '@dcl/sdk/ecs'
import { Color3, Color4, Vector3 } from '@dcl/sdk/math'
import { ARENA, v } from './util'

export type Mood = 'title' | 'phase1' | 'phase2' | 'pulse' | 'victory'

const C = (r: number, g: number, b: number): ColorGradient => ({ keys: [{ time: 0, color: Color4.create(r, g, b, 1) }] })

type MoodDef = {
  time: number
  zenith: [number, number, number]
  horizon: [number, number, number]
  nadir: [number, number, number]
  rim: [number, number, number]
  clouds: [number, number, number]
  cloudOpacity: number
  sun: [number, number, number]
  sunIntensity: number
  fog: [number, number, number]
  fogDensity: number
}

const MOODS: Record<Mood, MoodDef> = {
  // smoky amber: ash-filled sky lit from below by lava
  title: { time: 61200, zenith: [0.32, 0.2, 0.17], horizon: [0.85, 0.5, 0.3], nadir: [0.3, 0.17, 0.11], rim: [1.4, 0.65, 0.25], clouds: [0.35, 0.24, 0.2], cloudOpacity: 0.85, sun: [1, 0.72, 0.45], sunIntensity: 0.9, fog: [0.42, 0.26, 0.19], fogDensity: 0.016 },
  phase1: { time: 61200, zenith: [0.3, 0.18, 0.15], horizon: [0.85, 0.47, 0.27], nadir: [0.3, 0.16, 0.1], rim: [1.5, 0.6, 0.22], clouds: [0.32, 0.21, 0.18], cloudOpacity: 0.9, sun: [1, 0.7, 0.42], sunIntensity: 0.9, fog: [0.4, 0.24, 0.17], fogDensity: 0.018 },
  // corrupted: deeper crimson, thicker smoke
  phase2: { time: 63000, zenith: [0.26, 0.1, 0.1], horizon: [0.85, 0.3, 0.17], nadir: [0.28, 0.1, 0.07], rim: [1.8, 0.45, 0.15], clouds: [0.28, 0.13, 0.12], cloudOpacity: 0.95, sun: [1, 0.5, 0.3], sunIntensity: 0.8, fog: [0.38, 0.16, 0.12], fogDensity: 0.022 },
  pulse: { time: 63000, zenith: [0.22, 0.06, 0.08], horizon: [0.9, 0.22, 0.12], nadir: [0.25, 0.07, 0.05], rim: [2.2, 0.35, 0.12], clouds: [0.25, 0.09, 0.1], cloudOpacity: 1, sun: [1, 0.4, 0.25], sunIntensity: 0.7, fog: [0.36, 0.11, 0.09], fogDensity: 0.025 },
  // restored: clear golden daylight
  victory: { time: 50400, zenith: [0.35, 0.55, 0.85], horizon: [0.85, 0.85, 0.75], nadir: [0.35, 0.4, 0.35], rim: [1.2, 1.05, 0.8], clouds: [1, 0.97, 0.92], cloudOpacity: 0.6, sun: [1, 0.95, 0.85], sunIntensity: 1.1, fog: [0.75, 0.8, 0.82], fogDensity: 0.006 }
}

let current: Mood | null = null

export function setMood(m: Mood) {
  if (current === m) return
  const back = current !== null && MOODS[m].time < MOODS[current].time
  current = m
  const d = MOODS[m]
  SkyboxTime.createOrReplace(engine.RootEntity, { fixedTime: d.time, transitionMode: back ? TransitionMode.TM_BACKWARD : TransitionMode.TM_FORWARD })
  Skybox.createOrReplace(engine.RootEntity, {
    skyColors: { zenith: C(...d.zenith), horizon: C(...d.horizon), nadir: C(...d.nadir), rim: C(...d.rim) },
    clouds: { opacity: d.cloudOpacity, speed: 0.02, color: C(...d.clouds) },
    stars: { brightness: 0 }
  })
  Sun.createOrReplace(engine.RootEntity, { color: C(...d.sun), intensity: d.sunIntensity, visible: m === 'victory', direction: v(-0.55, -0.6, 0.6) })
  EnvironmentFog.createOrReplace(engine.RootEntity, { color: C(...d.fog), density: d.fogDensity })
}

// ---------------------------------------------------------------- scene lights
// Medium quality renders the 6 closest lights, High 10. We use 6: Vorax's heart, 4 corner braziers, 1 flash.

let coreLight: Entity
let flashLight: Entity
let ballLight: Entity
let flashT = 0
let flashDur = 0.3
let flashPeak = 0

function point(pos: Vector3, color: Color3, intensity: number, range: number): Entity {
  const e = engine.addEntity()
  Transform.create(e, { position: pos })
  LightSource.create(e, { type: LightSource.Type.Point({}), color, intensity, range })
  return e
}

export function buildLights() {
  const A = ARENA
  // (corner brazier lights removed for performance: every dynamic light adds a pass on the
  // objects it touches; the heart, ball and flash lights are the ones that matter in play)
  void A
  coreLight = point(v(0, -40, 0), Color3.create(1, 0.12, 0.04), 2500, 5)
  flashLight = point(v(0, -40, 0), Color3.create(1, 0.6, 0.3), 0, 22)
  ballLight = point(v(0, -40, 0), Color3.create(1, 0.3, 0.06), 12000, 9)
}

/** Vorax's molten heart lights the floor around him; brighter when the core is exposed. */
let coreT = 0
export function setCoreLight(pos: Vector3 | null, exposed: boolean, pulse: number) {
  if (pos && clock - coreT < 0.066) return
  coreT = clock
  const t = Transform.getMutable(coreLight)
  t.position = pos ?? v(0, -40, 0)
  // a heartbeat: dim red glow on his chest only (short range), brighter when exposed
  LightSource.getMutable(coreLight).intensity = (exposed ? 4500 : 1800) * (0.7 + 0.6 * pulse)
}

/** A brief burst of light (slam impact, reflected ball, armour break). */
export function lightFlash(pos: Vector3, color: Color3, intensity = 60000, dur = 0.3) {
  const t = Transform.getMutable(flashLight)
  t.position = v(pos.x, pos.y + 1.5, pos.z)
  const l = LightSource.getMutable(flashLight)
  l.color = color
  flashPeak = intensity * 0.45 // keep flashes punchy but not floodlights
  flashDur = dur
  flashT = dur
}

let clock = 0
export function atmosphereSystem(dt: number) {
  clock += dt
  if (flashT > 0) {
    flashT = Math.max(0, flashT - dt)
    const k = flashT / flashDur
    LightSource.getMutable(flashLight).intensity = flashPeak * k * k
  }
}

/** The nearest magma ball lights the floor as it rolls (it flickers like fire). */
let ballT = 0
let ballLit = false
export function setBallLight(pos: Vector3 | null, ultimate: boolean) {
  // position follows every frame; the flicker (intensity) updates ~15 times a second
  if (pos || ballLit) Transform.getMutable(ballLight).position = pos ?? v(0, -40, 0)
  ballLit = !!pos
  if (!pos || clock - ballT < 0.066) return
  ballT = clock
  const l = LightSource.getMutable(ballLight)
  l.color = ultimate ? Color3.create(0.9, 0.3, 1) : Color3.create(1, 0.3, 0.06)
  l.intensity = 12000 * (0.75 + Math.random() * 0.5)
}
