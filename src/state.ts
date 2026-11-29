// Global encounter state shared by every module (local to each visitor).
import { Vector3 } from '@dcl/sdk/math'

export type Form = 'titan' | 'volt' | 'bloom'
export type Mode = 'title' | 'fight' | 'victory' | 'defeat'
export type FragKind = 'rock' | 'crystal' | 'seed'

export const CFG = {
  maxHearts: 6,
  maxEnergy: 100,
  bossMaxHp: 200,
  phase2At: 140,
  phase3At: 60,
  pulseAt: 20,
  maxTime: 285,
  formCooldown: 0.5,
  smashCooldown: 0.65,
  parryCooldown: 1.5,
  parryDuration: 0.8,
  perfectStart: 0.25,
  perfectEnd: 0.55,
  bloomCooldown: 3,
  bloomRadius: 4.5,
  immunity: 1,
  corruptionTick: 2,
  dmgSmash: 12,
  dmgFragment: 20,
  dmgEnhanced: 30,
  dmgReflect: 30,
  dmgDischarge: 25,
  dmgSeed: 20,
  enhanceCost: 30,
  dischargeCost: 30
}

export const SPAWN = Vector3.create(32, 0.2, 7)
export const SPAWN_LOOK = Vector3.create(32, 3, 40)

export type Carry = { kind: FragKind; enhanced: boolean } | null

export const G = {
  mode: 'title' as Mode,
  now: 0, // seconds since scene start
  time: 0, // seconds since fight start
  hearts: CFG.maxHearts,
  energy: 0,
  form: 'titan' as Form,
  formCd: 0,
  smashCd: 0,
  parryCd: 0,
  bloomCd: 0,
  carry: null as Carry,
  seedProgress: 0,
  seedsWaiting: 0,
  invuln: 0,
  hurtFlash: 0,
  healFlash: 0,
  lastJumpAt: -99,
  // boss mirror for HUD
  bossHp: CFG.bossMaxHp,
  phase: 1,
  bossLabel: 'VORAX — THE GUARDIAN',
  armour: 4, // remaining armour integrity (phase 1)
  shieldHits: 0, // hits landed on shield (phase 2)
  shieldUp: false,
  coreExposed: false,
  pulseCountdown: 0,
  // UI messages
  banner: { title: '', sub: '', t: 0, dur: 0 },
  pip: { text: '', t: 0, prio: 0 },
  flashWhite: 0,
  // assist / hints
  lastBossDamageAt: 0,
  hitsTaken: [] as number[],
  assist: 1,
  // stats
  stats: {
    perfect: 0,
    absorbs: 0,
    reflections: 0,
    discharges: 0,
    purified: 0,
    corruptedTotal: 0,
    counters: 0,
    smashes: 0,
    throws: 0,
    formsUsed: { titan: false, volt: false, bloom: false } as Record<Form, boolean>
  },
  result: null as null | {
    time: number
    hearts: number
    purifiedPct: number
    perfect: number
    score: number
    rank: string
    title: string
    breakdown: [string, number][]
  },
  defeatReason: '',
  retryReadyAt: 0,
  runs: 0
}

export function resetStats() {
  G.stats = {
    perfect: 0,
    absorbs: 0,
    reflections: 0,
    discharges: 0,
    purified: 0,
    corruptedTotal: 0,
    counters: 0,
    smashes: 0,
    throws: 0,
    formsUsed: { titan: false, volt: false, bloom: false }
  }
}

export function banner(title: string, sub = '', dur = 2.6) {
  G.banner = { title, sub, t: dur, dur }
}

/** Pip speaks. Higher priority interrupts lower; equal priority replaces after 1s. */
export function pip(text: string, prio = 1, dur = 3.2) {
  if (G.pip.t > 0 && prio < G.pip.prio) return
  if (G.pip.t > 0 && prio === G.pip.prio && G.pip.text === text) {
    G.pip.t = Math.max(G.pip.t, dur)
    return
  }
  G.pip = { text, t: dur, prio }
}

export function addEnergy(n: number) {
  G.energy = Math.max(0, Math.min(CFG.maxEnergy, G.energy + n))
}

export function isAirborne() {
  return G.now - G.lastJumpAt < 0.85
}
