import { finaleRelease, finaleSystem } from './finale'
import { clearArena } from './destructibles'
import { mokiVictory } from './player'
// Encounter flow: title → fight → victory / defeat → instant retry, plus scoring and sky.
import { setMood } from './atmosphere'
import { movePlayerTo } from '~system/RestrictedActions'
import { G, CFG, SPAWN, SPAWN_LOOK, banner, pip, resetStats, guide, guideSystem, resetGuide } from './state'
import { sfx, music } from './audio'
import { bossBeginIntro, resetBoss, setBossCallbacks } from './boss'
import { resetPlayer } from './player'
import { clearCombat } from './combat'
import { clearCorruption, worldPurifiedPct } from './corruption'
import { resetDestructibles } from './destructibles'
import { clearEffects } from './effects'
import { clearHazards } from './hazards'
import { setWorldMood, resetWorldMood } from './world'

export const FIGHT_LIMIT = CFG.maxTime - 12 // leaves room for the victory sequence inside 5 minutes

let victoryAt = 0
let restoredAt = 0
let victoryMusicPlayed = false
let hintTimer = 0

export function initEncounter() {
  setMood('title')
  setBossCallbacks(onVictory, onRestore, onPhase)
  music('title')
}

function onPhase(p: number) {
  // phase transition recovery: restore one heart
  if (G.hearts < CFG.maxHearts) {
    G.hearts++
    G.healFlash = 0.8
    sfx('heal', 0.7)
  }
  if (p === 2) {
    setMood('phase2')
    setWorldMood(1)
  }
}

let victoryEmoted = false

export function startFight(isRetry: boolean) {
  finaleRelease()
  victoryEmoted = false
  resetGuide()
  guide('start', 'TITAN · BREAK HIS ARMOUR', [['LMB', 'Smash the floor to tear out a stone'], ['E', 'Grab it, then tap E to throw at his chest'], ['Hold E', 'Charged throw: breaks 2 armour layers']])
  clearCombat()
  clearEffects()
  clearCorruption()
  clearHazards()
  resetDestructibles()
  resetWorldMood()
  resetStats()
  resetPlayer()
  resetBoss()
  G.time = 0
  G.result = null
  G.defeatReason = ''
  G.hitsTaken = []
  G.assist = 1
  G.lastBossDamageAt = G.now
  G.flashWhite = 0
  G.mode = 'fight'
  G.runs++
  hintTimer = 0
  victoryMusicPlayed = false
  setMood('phase1')
  if (isRetry) {
    movePlayerTo({ newRelativePosition: SPAWN, cameraTarget: SPAWN_LOOK })
  }
  bossBeginIntro(isRetry)
  music('phase1')
  sfx('start')
  banner('VORAX, THE WORLD DEVOURER', 'Break his armour · Reflect his attacks · Restore Auralis', 3.2)
  pip("That's Vorax! Click to smash a chunk out of the ground, press E to grab it, then E again to throw it at his armour!", 3, 6)
}

function onVictory() {
  G.mode = 'victory'
  victoryAt = G.now
  restoredAt = 0
  G.result = null
  pip('YOU DID IT, MOKI!', 4, 4)
}

function onRestore() {
  restoredAt = G.now
  clearCombat()
  clearCorruption(true)
  clearArena()
  setWorldMood(2)
  setMood('victory')
  banner('THE WORLD HAS BEEN SAVED', 'From destruction, life returns.', 5)
}

function defeat(reason: string) {
  if (G.mode !== 'fight') return
  clearHazards()
  G.mode = 'defeat'
  G.defeatReason = reason
  G.retryReadyAt = G.now + 1.2
  music(null)
  sfx('defeat')
  clearCombat()
  pip(reason === 'time' ? 'Vorax devoured the kingdom... Again! We can do this!' : "Ouch... Let's try again, Moki! You'll get him!", 4, 5)
}

function computeResult() {
  const t = G.time
  const s = G.stats
  const purifiedPct = worldPurifiedPct()
  const completion = 3000
  const timeScore = Math.round(2500 * Math.max(0, Math.min(1, (FIGHT_LIMIT - t) / (FIGHT_LIMIT - 100))))
  const health = Math.round((1500 * G.hearts) / CFG.maxHearts)
  const counters = Math.min(1500, (s.perfect + s.discharges) * 250 + Math.min(s.absorbs, 6) * 50)
  const restoration = Math.min(1000, s.purified * 80 + (s.corruptedTotal === 0 ? 400 : 0))
  const used = (s.formsUsed.titan ? 1 : 0) + (s.formsUsed.volt ? 1 : 0)
  const versatility = Math.round((500 * used) / 2)
  const score = completion + timeScore + health + counters + restoration + versatility
  let rank = 'C'
  let title = 'Survivor of Auralis'
  if (score >= 8500) {
    rank = 'S'
    title = 'Guardian of Auralis'
  } else if (score >= 7000) {
    rank = 'A'
    title = 'The Worldbreaker'
  } else if (score >= 5500) {
    rank = 'B'
    title = 'Stone Champion'
  }
  G.result = {
    time: t,
    hearts: G.hearts,
    purifiedPct,
    perfect: s.perfect,
    score,
    rank,
    title,
    breakdown: [
      ['Completion', completion],
      ['Time', timeScore],
      ['Health', health],
      ['Counters', counters],
      ['Restoration', restoration],
      ['Versatility', versatility]
    ]
  }
  G.retryReadyAt = G.now + 1.5
}

export function encounterSystem(dt: number, pressedE: boolean) {
  finaleSystem()
  guideSystem(dt)
  if (G.mode === 'fight') {
    if (G.time > 16) guide('pound', 'GROUND POUND', [['Space, then LMB', 'Jump and slam: rips up stones all around'], ['Near Vorax', 'The shockwave staggers him']])
    if (G.hearts <= 2) guide('heal', 'LOW HEALTH', [['Smash rocks', 'Glowing red heartfruit heals you'], ['Red zones', 'Get out of the warnings fast']], '#FF6A3A', 6)
  }
  if (G.mode === 'title') {
    if (pressedE) startFight(G.runs > 0)
    return
  }
  if (G.mode === 'fight') {
    G.time += dt
    if (G.hearts <= 0) defeat('hearts')
    else if (G.time >= FIGHT_LIMIT) defeat('time')
    // adaptive assistance
    G.hitsTaken = G.hitsTaken.filter((t) => G.now - t < 30)
    const struggling = G.hitsTaken.length >= 3 || G.now - G.lastBossDamageAt > 35
    G.assist = struggling ? 1.25 : 1
    hintTimer -= dt
    if (G.now - G.lastBossDamageAt > 25 && hintTimer <= 0) {
      hintTimer = 14
      if (G.phase === 1 && !G.coreExposed) pip('Hint: as Titan, click to tear a chunk from the ground, press E to grab it, aim at his chest plates and press E!', 2, 6)
      else if (G.phase === 2) pip('Hint: when his jaw glows orange, press F for Volt and click just as the sphere reaches you!', 2, 6)
      else pip('Hint: his glowing core is open — throw fragments at it with E, or smash it up close!', 2, 5)
    }
    return
  }
  if (G.mode === 'victory') {
    // the fanfare bursts in at the climax of his death (when the rays flare), not after the cinematic
    if (!victoryMusicPlayed && G.now - victoryAt > 4.2) {
      victoryMusicPlayed = true
      music('victory')
    }
    // hand the camera back after the aerial sweep, then Moki celebrates
    if (restoredAt > 0 && !victoryEmoted && G.now - restoredAt > 5.5) {
      victoryEmoted = true
      finaleRelease()
      mokiVictory()
    }
    if (restoredAt > 0 && !G.result && G.now - restoredAt > 7) computeResult()
    if (G.result && pressedE && G.now > G.retryReadyAt) startFight(true)
    return
  }
  if (G.mode === 'defeat') {
    if (pressedE && G.now > G.retryReadyAt) startFight(true)
  }
}

export function victoryElapsed() {
  return G.mode === 'victory' ? G.now - victoryAt : 0
}
