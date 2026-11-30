// Restrained fantasy-action HUD: bronze, charcoal, muted gold, jade, amber and cyan.
//   top centre    Vorax's name, health and armour/core status
//   top right     vitality + countdown
//   bottom centre one contextual instruction (or Pip's line)
//   bottom left   the two forms (TITAN amber / VOLT cyan)
//   bottom right  held fragment + energy
//   centre        a small reticle
import ReactEcs, { ReactEcsRenderer, UiEntity, Label } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { G, CFG, Form, GUIDE } from './state'
import { FIGHT_LIMIT } from './encounter'
import { bossBallActive } from './combat'
import { playerOnCorruption } from './corruption'

const C = (h: string, a = 1) => {
  const c = Color4.fromHexString(h)
  return Color4.create(c.r, c.g, c.b, a)
}
const CHARCOAL = C('#16130F', 0.82)
const CHARCOAL_SOFT = C('#16130F', 0.6)
const BRONZE = C('#9C7A48')
const BRONZE_DIM = C('#5E4A2E')
const GOLD = C('#E3C27A')
const IVORY = C('#EFE6D2')
const MUTED = C('#B7AC95')
const AMBER = C('#F0962E')
const CYAN = C('#56D8F0')
const JADE = C('#5FB894')
const EMBER = C('#E8542A')

const FORM_INFO: Record<Form, { name: string; ability: string; color: Color4 }> = {
  titan: { name: 'TITAN', ability: 'Smash · tear out terrain', color: AMBER },
  volt: { name: 'VOLT', ability: 'Reflect · hold to discharge', color: CYAN }
}

function fmt(t: number) {
  const s = Math.max(0, Math.ceil(t))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${r < 10 ? '0' : ''}${r}`
}

function panel(extra: object = {}) {
  return { borderRadius: 6, borderWidth: 1, borderColor: BRONZE_DIM, ...extra }
}

// ---------------------------------------------------------------- top centre

function BossBar() {
  const pct = Math.max(0, G.bossHp / CFG.bossMaxHp)
  const fill = G.phase === 1 ? AMBER : EMBER
  let status = ''
  let statusColor = MUTED
  if (G.pulseCountdown > 0) {
    status = 'EXTINCTION PULSE'
    statusColor = EMBER
  } else if (G.phase === 1 && !G.coreExposed) {
    status = `ARMOUR  ${G.armour} / 4`
    statusColor = GOLD
  } else if (G.coreExposed) {
    status = 'CORE EXPOSED'
    statusColor = AMBER
  }
  const W = 720
  const pips = []
  if (G.phase === 1 && !G.coreExposed) {
    for (let i = 0; i < 4; i++)
      pips.push(<UiEntity key={`a${i}`} uiTransform={{ width: 22, height: 8, margin: { left: 3, right: 3 }, borderRadius: 2 }} uiBackground={{ color: i < G.armour ? GOLD : BRONZE_DIM }} />)
  }
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 22, left: (1920 - W) / 2 }, width: W, height: 86, flexDirection: 'column', alignItems: 'center' }}>
      <Label value={G.bossLabel} fontSize={20} font="serif" color={GOLD} uiTransform={{ width: W, height: 26 }} textAlign="middle-center" />
      <UiEntity uiTransform={panel({ width: W, height: 14, borderColor: BRONZE })} uiBackground={{ color: CHARCOAL }}>
        <UiEntity uiTransform={{ width: `${pct * 100}%`, height: '100%', borderRadius: 5 }} uiBackground={{ color: fill }} />
        <UiEntity uiTransform={{ positionType: 'absolute', position: { left: W * (CFG.phase2At / CFG.bossMaxHp) - 1 }, width: 2, height: 14 }} uiBackground={{ color: IVORY }} />
        <UiEntity uiTransform={{ positionType: 'absolute', position: { left: W * (CFG.pulseAt / CFG.bossMaxHp) - 1 }, width: 2, height: 14 }} uiBackground={{ color: EMBER }} />
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row', height: 28, alignItems: 'center', margin: { top: 4 } }}>
        <Label value={status} fontSize={15} color={statusColor} uiTransform={{ height: 24, margin: { right: 10 } }} textAlign="middle-center" />
        {pips}
      </UiEntity>
    </UiEntity>
  )
}

// ---------------------------------------------------------------- top right

function Vitality() {
  const hearts = []
  for (let i = 0; i < CFG.maxHearts; i++) {
    hearts.push(
      <UiEntity
        key={`h${i}`}
        uiTransform={{ width: 16, height: 16, margin: { left: 4 }, borderRadius: 3, borderWidth: 1, borderColor: BRONZE }}
        uiBackground={{ color: i < G.hearts ? C('#D9543A') : C('#2A221A') }}
      />
    )
  }
  const remaining = FIGHT_LIMIT - G.time
  return (
    <UiEntity uiTransform={panel({ positionType: 'absolute', position: { top: 26, right: 36 }, width: 230, height: 64, flexDirection: 'column', padding: 8 })} uiBackground={{ color: CHARCOAL }}>
      <UiEntity uiTransform={{ flexDirection: 'row', width: 214, height: 22, alignItems: 'center', justifyContent: 'space-between' }}>
        <Label value="VITALITY" fontSize={12} color={MUTED} uiTransform={{ height: 20 }} textAlign="middle-left" />
        <Label value={fmt(remaining)} fontSize={18} font="serif" color={remaining < 30 ? EMBER : IVORY} uiTransform={{ height: 20 }} textAlign="middle-right" />
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row', width: 214, height: 22, alignItems: 'center' }}>{hearts}</UiEntity>
    </UiEntity>
  )
}

// ---------------------------------------------------------------- move guide card (right side)
// Slides in, stays a few seconds, fades out. Compact: never covers the fight.

function GuideCard() {
  const c = GUIDE.current
  if (!c) return null
  const age = c.dur - GUIDE.t
  const slide = Math.min(1, age / 0.35)
  const ease = 1 - Math.pow(1 - slide, 3)
  const fade = Math.min(1, GUIDE.t / 0.6)
  const accent = C(c.color, fade)
  const rows = c.lines.map(([key, text], i) => (
    <UiEntity key={`g${i}`} uiTransform={{ flexDirection: 'row', width: 330, height: 30, alignItems: 'center', margin: { top: 4 } }}>
      <UiEntity uiTransform={{ minWidth: 92, height: 24, margin: { right: 10 }, padding: { left: 6, right: 6 }, borderRadius: 4, borderWidth: 1, borderColor: accent, alignItems: 'center', justifyContent: 'center' }} uiBackground={{ color: C('#000000', 0.45 * fade) }}>
        <Label value={key} fontSize={13} color={C('#FFF3DA', fade)} uiTransform={{ height: 22 }} textAlign="middle-center" />
      </UiEntity>
      <Label value={text} fontSize={14} color={C('#E9DFC8', fade)} uiTransform={{ width: 226, height: 26 }} textAlign="middle-left" />
    </UiEntity>
  ))
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: 230, right: 36 - (1 - ease) * 380 }, width: 354, flexDirection: 'column', padding: 12, borderRadius: 8, borderWidth: 2, borderColor: accent }}
      uiBackground={{ color: C('#15110C', 0.88 * fade) }}
    >
      <Label value={c.title} fontSize={17} font="serif" color={accent} uiTransform={{ width: 330, height: 24 }} textAlign="middle-left" />
      <UiEntity uiTransform={{ width: 330, height: 2, margin: { top: 4, bottom: 2 } }} uiBackground={{ color: C(c.color, 0.35 * fade) }} />
      {rows}
    </UiEntity>
  )
}

// ---------------------------------------------------------------- Moki's life bar (above the forms)

function MokiBar() {
  const hit = G.invuln > 0 && Math.floor(G.now * 12) % 2 === 0
  const pct = Math.round((100 * G.hearts) / CFG.maxHearts)
  const low = pct <= 34
  const pulse = low ? 0.65 + 0.35 * Math.abs(Math.sin(G.now * 5)) : 1
  // the fill eases towards the real value so hits and heals read as movement
  shownPct += (pct - shownPct) * 0.18
  if (Math.abs(pct - shownPct) < 0.3) shownPct = pct
  const W = 396
  return (
    <UiEntity uiTransform={panel({ positionType: 'absolute', position: { bottom: 134, left: 560 }, width: 416, height: 58, flexDirection: 'column', padding: { left: 10, right: 10, top: 4, bottom: 6 } })} uiBackground={{ color: CHARCOAL }}>
      <UiEntity uiTransform={{ flexDirection: 'row', width: W, height: 22, alignItems: 'center', justifyContent: 'space-between' }}>
        <Label value="MOKI" fontSize={16} font="serif" color={GOLD} uiTransform={{ height: 20 }} textAlign="middle-left" />
        <Label value={`${pct}%`} fontSize={16} color={low ? EMBER : IVORY} uiTransform={{ height: 20 }} textAlign="middle-right" />
      </UiEntity>
      <UiEntity uiTransform={{ width: W, height: 16, borderRadius: 4, borderWidth: 1, borderColor: hit ? IVORY : BRONZE }} uiBackground={{ color: C('#2A221A') }}>
        <UiEntity uiTransform={{ width: Math.max(0, (W - 2) * (shownPct / 100)), height: 14, borderRadius: 3 }} uiBackground={{ color: C(low ? '#FF3A20' : '#D9543A', pulse) }} />
      </UiEntity>
    </UiEntity>
  )
}
let shownPct = 100

// ---------------------------------------------------------------- bottom left: forms

function Forms() {
  const forms: Form[] = ['titan', 'volt']
  const items = forms.map((f) => {
    const info = FORM_INFO[f]
    const on = G.form === f
    return (
      <UiEntity
        key={f}
        uiTransform={panel({ width: 200, height: on ? 58 : 48, margin: { right: 8 }, flexDirection: 'column', justifyContent: 'center', padding: { left: 12 }, borderColor: on ? info.color : BRONZE_DIM, borderWidth: on ? 2 : 1 })}
        uiBackground={{ color: on ? C('#1E1912', 0.92) : CHARCOAL_SOFT }}
      >
        <Label value={info.name} fontSize={on ? 20 : 16} font="serif" color={on ? info.color : MUTED} uiTransform={{ height: 24 }} textAlign="middle-left" />
        <Label value={info.ability} fontSize={12} color={on ? IVORY : C('#8E856F')} uiTransform={{ height: 16 }} textAlign="middle-left" />
      </UiEntity>
    )
  })
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: 34, left: 560 }, height: 90, flexDirection: 'column', justifyContent: 'flex-end' }}>
      <Label value="F  switch   ·   1 Titan   ·   2 Volt" fontSize={12} color={MUTED} uiTransform={{ height: 18, margin: { bottom: 4 } }} textAlign="middle-left" />
      <UiEntity uiTransform={{ flexDirection: 'row', alignItems: 'flex-end' }}>{items}</UiEntity>
    </UiEntity>
  )
}

// ---------------------------------------------------------------- bottom right: action / fragment / energy

function Action() {
  const energyPct = G.energy / CFG.maxEnergy
  const holding = !!G.carry
  const enhanced = holding && G.energy >= CFG.enhanceCost
  return (
    <UiEntity uiTransform={panel({ positionType: 'absolute', position: { bottom: 34, right: 36 }, width: 300, height: 92, flexDirection: 'column', padding: 10 })} uiBackground={{ color: CHARCOAL }}>
      <UiEntity uiTransform={{ flexDirection: 'row', width: 280, height: 26, alignItems: 'center' }}>
        <UiEntity uiTransform={{ width: 14, height: 14, margin: { right: 8 }, borderRadius: 3, borderWidth: 1, borderColor: BRONZE }} uiBackground={{ color: holding ? (enhanced ? GOLD : AMBER) : C('#2A221A') }} />
        <Label value={holding ? (enhanced ? 'FRAGMENT · EMPOWERED' : 'FRAGMENT READY') : 'NO FRAGMENT'} fontSize={14} color={holding ? IVORY : MUTED} uiTransform={{ height: 24 }} textAlign="middle-left" />
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row', width: 280, height: 20, alignItems: 'center', margin: { top: 4 } }}>
        <Label value="ENERGY" fontSize={12} color={MUTED} uiTransform={{ width: 60, height: 18 }} textAlign="middle-left" />
        <UiEntity uiTransform={panel({ width: 210, height: 10 })} uiBackground={{ color: C('#0B0A08', 0.9) }}>
          <UiEntity uiTransform={{ width: `${energyPct * 100}%`, height: '100%', borderRadius: 4 }} uiBackground={{ color: G.energy >= 30 ? CYAN : C('#2C7F8F') }} />
          <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 210 * 0.3 }, width: 1, height: 10 }} uiBackground={{ color: IVORY }} />
        </UiEntity>
      </UiEntity>
      <Label value={G.form === 'titan' ? 'LMB smash   ·   jump + LMB pound   ·   E grab · hold E charge' : 'LMB reflect   ·   hold LMB discharge   ·   E throw'} fontSize={12} color={MUTED} uiTransform={{ width: 280, height: 22, margin: { top: 4 } }} textAlign="middle-left" />
    </UiEntity>
  )
}

// ---------------------------------------------------------------- centre: reticle + contextual line

function Reticle() {
  const col = C('#E3C27A', 0.75)
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 540 - 9, left: 960 - 9 }, width: 18, height: 18, borderRadius: 9, borderWidth: 2, borderColor: col }}>
      <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 6, left: 6 }, width: 2, height: 2, borderRadius: 1 }} uiBackground={{ color: col }} />
    </UiEntity>
  )
}

function contextLine(): { text: string; color: Color4 } | null {
  if (G.pip.t > 0 && G.pip.text) return { text: G.pip.text, color: GOLD }
  if (G.pulseCountdown > 0) return { text: 'Switch to VOLT and reflect the sphere', color: CYAN }
  if (bossBallActive()) return { text: G.form === 'volt' ? 'Parry (LMB) as the ball reaches you' : 'Press F for VOLT — reflect the rolling ball', color: CYAN }
  if (playerOnCorruption()) return { text: 'Molten ground! Step off — or VOLT discharge to purify it', color: EMBER }
  if (!G.carry) return G.form === 'titan' ? { text: 'Smash the floor (LMB) to tear out a fragment', color: AMBER } : { text: 'Press F for TITAN to tear out a fragment', color: MUTED }
  return { text: G.coreExposed ? 'Aim at his glowing core: tap E to throw, hold E for a charged throw' : 'Aim at his chest armour: tap E to throw, hold E for a charged throw', color: IVORY }
}

function Context() {
  const c = contextLine()
  if (!c) return null
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: 150, left: 0 }, width: 1920, height: 40, justifyContent: 'center', alignItems: 'center' }}>
      <UiEntity uiTransform={panel({ height: 34, padding: { left: 16, right: 16 }, alignItems: 'center', justifyContent: 'center' })} uiBackground={{ color: CHARCOAL_SOFT }}>
        <Label value={c.text} fontSize={16} color={c.color} uiTransform={{ height: 30 }} textAlign="middle-center" />
      </UiEntity>
    </UiEntity>
  )
}

function Banner() {
  if (G.banner.t <= 0) return null
  const k = G.banner.t / G.banner.dur
  const alpha = Math.min(1, k * 4, (1 - k) * 8 + 0.2)
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 250, left: 0 }, width: 1920, height: 90, flexDirection: 'column', alignItems: 'center', opacity: alpha }}>
      <Label value={G.banner.title} fontSize={40} font="serif" color={GOLD} uiTransform={{ width: 1920, height: 52 }} textAlign="middle-center" />
      <Label value={G.banner.sub} fontSize={17} color={IVORY} uiTransform={{ width: 1920, height: 26 }} textAlign="middle-center" />
    </UiEntity>
  )
}

function Countdown() {
  if (G.pulseCountdown <= 0 || G.mode !== 'fight') return null
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 360, left: 860 }, width: 200, height: 120, alignItems: 'center', justifyContent: 'center' }}>
      <Label value={`${Math.ceil(G.pulseCountdown)}`} fontSize={84} font="serif" color={EMBER} uiTransform={{ width: 200, height: 120 }} textAlign="middle-center" />
    </UiEntity>
  )
}

function Overlays() {
  const out = []
  if (G.hurtFlash > 0) out.push(<UiEntity key="hurt" uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }} uiBackground={{ color: C('#B0200C', G.hurtFlash * 0.35) }} />)
  if (G.healFlash > 0) out.push(<UiEntity key="heal" uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }} uiBackground={{ color: C('#5FB894', G.healFlash * 0.18) }} />)
  if (G.flashWhite > 0) out.push(<UiEntity key="white" uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }} uiBackground={{ color: C('#FFF4DC', Math.min(0.8, G.flashWhite)) }} />)
  return out
}

// ---------------------------------------------------------------- full-screen panels

function centerPanel(children: ReactEcs.JSX.Element[], height: number, width = 760) {
  return (
    <UiEntity
      uiTransform={panel({ positionType: 'absolute', position: { top: (1080 - height) / 2 - 30, left: (1920 - width) / 2 }, width, height, flexDirection: 'column', alignItems: 'center', padding: 28, borderColor: BRONZE, borderWidth: 2, borderRadius: 10 })}
      uiBackground={{ color: C('#110E0A', 0.9) }}
    >
      {children}
    </UiEntity>
  )
}

function Line(props: { key?: string; text: string; size?: number; color?: Color4; h?: number; serif?: boolean }) {
  return <Label value={props.text} fontSize={props.size ?? 18} font={props.serif ? 'serif' : 'sans-serif'} color={props.color ?? MUTED} uiTransform={{ width: 700, height: props.h ?? 30 }} textAlign="middle-center" textWrap="wrap" />
}

function Divider(_props: { key?: string }) {
  return <UiEntity uiTransform={{ width: 420, height: 1, margin: { top: 8, bottom: 8 } }} uiBackground={{ color: BRONZE_DIM }} />
}

function Title() {
  return centerPanel(
    [
      <Line key="a" text="WORLDBREAKER" size={58} color={GOLD} h={76} serif />,
      <Line key="b" text="Break the world. Become its weapon." size={20} color={IVORY} h={30} />,
      <Divider key="dv" />,
      <Line key="c" text="Vorax, guardian of the Genesis Heart, has turned on the sanctuary he was made to protect. Tear the battlefield apart and turn his power against him." size={16} h={52} />,
      <Line key="d" text="TITAN   smash the floor, grab a fragment, throw it at his armour" size={16} color={AMBER} h={26} />,
      <Line key="e" text="VOLT   reflect his magma balls · hold and release to discharge and purify" size={16} color={CYAN} h={26} />,
      <Line key="g" text="LMB power   ·   jump + LMB ground pound   ·   E grab / throw (hold to charge)   ·   F or 1 / 2 form" size={15} color={IVORY} h={36} />,
      <Line key="h" text="Press  E  to begin" size={30} color={GOLD} h={52} serif />
    ],
    480
  )
}

function Defeat() {
  return centerPanel(
    [
      <Line key="a" text={G.defeatReason === 'time' ? 'THE SANCTUARY FALLS' : 'YOU HAVE FALLEN'} size={44} color={EMBER} h={64} serif />,
      <Line key="b" text={G.defeatReason === 'time' ? 'Vorax consumed the Genesis Heart before you could stop him.' : 'Vorax overwhelmed you — but the Heart still answers your call.'} size={17} h={44} color={IVORY} />,
      <Line key="c" text={`Vorax's health remaining   ${Math.ceil(G.bossHp)} / ${CFG.bossMaxHp}`} size={16} />,
      <Line key="d" text="Tip: VOLT reflects his rolling balls for huge damage — and jump the molten waves." size={15} h={40} />,
      <Line key="e" text={G.now > G.retryReadyAt ? 'Press  E  to try again' : ''} size={26} color={GOLD} h={48} serif />
    ],
    340
  )
}

function Results() {
  const r = G.result
  if (!r) return null
  const rows = r.breakdown.map(([k, n]) => (
    <UiEntity key={k} uiTransform={{ flexDirection: 'row', width: 420, height: 24, justifyContent: 'space-between' }}>
      <Label value={k} fontSize={15} color={MUTED} uiTransform={{ height: 22 }} textAlign="middle-left" />
      <Label value={`${n}`} fontSize={15} color={IVORY} uiTransform={{ height: 22 }} textAlign="middle-right" />
    </UiEntity>
  ))
  return centerPanel(
    [
      <Line key="a" text="VORAX IS DEFEATED" size={42} color={GOLD} h={60} serif />,
      <Line key="b" text="The Genesis Heart is free. The sanctuary breathes again." size={17} color={IVORY} />,
      <Divider key="d1" />,
      <Line key="c" text={`Time  ${fmt(r.time)}      Vitality  ${r.hearts} / ${CFG.maxHearts}      Perfect reflections  ${r.perfect}`} size={17} color={IVORY} h={30} />,
      <Line key="p" text={`Molten ground purified  ${r.purifiedPct}%`} size={15} h={26} />,
      ...rows,
      <Divider key="d2" />,
      <Line key="e" text={`${r.rank}  ·  ${r.title}`} size={36} color={r.rank === 'S' ? GOLD : JADE} h={52} serif />,
      <Line key="f" text={`${r.score} / 10000`} size={16} color={IVORY} h={24} />,
      <Line key="g" text={G.now > G.retryReadyAt ? 'Press  E  to play again' : ''} size={24} color={GOLD} h={44} serif />
    ],
    640
  )
}

const Hud = () => (
  <UiEntity uiTransform={{ width: '100%', height: '100%' }}>
    {Overlays()}
    {G.mode === 'fight' ? BossBar() : null}
    {G.mode === 'fight' ? Vitality() : null}
    {G.mode === 'fight' ? Forms() : null}
    {G.mode === 'fight' ? MokiBar() : null}
    {G.mode === 'fight' ? GuideCard() : null}
    {G.mode === 'fight' ? Action() : null}
    {G.mode === 'fight' ? Reticle() : null}
    {G.mode === 'fight' ? Context() : null}
    {Banner()}
    {Countdown()}
    {G.mode === 'title' ? Title() : null}
    {G.mode === 'defeat' ? Defeat() : null}
    {G.mode === 'victory' ? Results() : null}
  </UiEntity>
)

export function setupUi() {
  ReactEcsRenderer.setUiRenderer(Hud, { virtualWidth: 1920, virtualHeight: 1080 })
}
