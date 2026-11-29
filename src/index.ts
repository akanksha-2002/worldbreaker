// WORLDBREAKER — Break the world. Become its weapon.
// A five-minute final boss fight for Decentraland (Game Over 2026).
import { engine, TouchScreenControls, InputAction } from '@dcl/sdk/ecs'
import { G } from './state'
import { initAudio } from './audio'
import { buildWorld, worldSystem } from './world'
import { buildDestructibles, destructiblesSystem } from './destructibles'
import { buildCorruption, corruptionSystem } from './corruption'
import { buildBoss, bossSystem } from './boss'
import { buildPlayerVisuals, playerSystem, hurtPlayer } from './player'
import { combatSystem } from './combat'
import { effectsSystem } from './effects'
import { hazardsSystem } from './hazards'
import { initEncounter, encounterSystem } from './encounter'
import { buildLights, atmosphereSystem } from './atmosphere'
import { setupUi } from './ui'

export function main() {
  initAudio()
  buildWorld()
  buildLights()
  buildDestructibles()
  buildCorruption()
  buildBoss()
  buildPlayerVisuals()
  initEncounter()
  setupUi()

  // Mobile: show the F (transform) button alongside jump / pointer / E.
  TouchScreenControls.showAll()
  TouchScreenControls.hide([InputAction.IA_ACTION_3, InputAction.IA_ACTION_4, InputAction.IA_ACTION_5, InputAction.IA_ACTION_6])

  engine.addSystem((rawDt: number) => {
    const dt = Math.min(rawDt, 0.1)
    G.now += dt
    G.banner.t = Math.max(0, G.banner.t - dt)
    G.pip.t = Math.max(0, G.pip.t - dt)
    G.flashWhite = Math.max(0, G.flashWhite - dt * 1.5)

    const { pressedE } = playerSystem(dt)
    encounterSystem(dt, pressedE)
    bossSystem(dt)
    combatSystem(dt)
    corruptionSystem(dt, (reason) => hurtPlayer(reason))
    destructiblesSystem(dt)
    effectsSystem(dt)
    hazardsSystem(dt)
    worldSystem(dt)
    atmosphereSystem(dt)
  })
}
