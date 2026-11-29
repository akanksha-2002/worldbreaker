// Screen-space HUD: boss bar, hearts, timer, forms, energy, Pip, banners and result screens.
import ReactEcs, { ReactEcsRenderer, UiEntity, Label } from '@dcl/sdk/react-ecs'
import { Color4 } from '@dcl/sdk/math'
import { G, CFG, Form } from './state'
import { FIGHT_LIMIT } from './encounter'

const C = (h: string, a = 1) => {
  const c = Color4.fromHexString(h)
  return Color4.create(c.r, c.g, c.b, a)
}
const PANEL = C('#1A1030', 0.78)
const GOLD = C('#FFC94A')
const WHITE = C('#FFFFFF')
const SOFT = C('#E8DDF8')

const FORM_INFO: Record<Form, { name: string; ability: string; color: Color4 }> = {
  titan: { name: 'TITAN', ability: 'Smash', color: C('#FF8A2B') },
  volt: { name: 'VOLT', ability: 'Parry / Reflect', color: C('#3FA9FF') },
  bloom: { name: 'BLOOM', ability: 'Purify', color: C('#2ED47A') }
}

function fmt(t: number) {
  const s = Math.max(0, Math.ceil(t))
  const m = Math.floor(s / 60)
  const r = s % 60
  return `${m}:${r < 10 ? '0' : ''}${r}`
}

function BossBar() {
  const pct = Math.max(0, G.bossHp / CFG.bossMaxHp)
  const fill = G.phase === 1 ? C('#B388FF') : G.phase === 2 ? C('#D060FF') : C('#FF4FD8')
  let status = ''
  let statusColor = SOFT
  if (G.mode === 'fight') {
    if (G.pulseCountdown > 0) {
      status = 'EXTINCTION PULSE INCOMING'
      statusColor = C('#FF6060')
    } else if (G.phase === 1 && !G.coreExposed) {
      status = `ARMOUR  ${'■ '.repeat(G.armour)}${'□ '.repeat(Math.max(0, 4 - G.armour))}`
      statusColor = GOLD
    } else if (G.shieldUp) {
      status = `SHIELD  ${2 - G.shieldHits} hit${2 - G.shieldHits === 1 ? '' : 's'} left`
      statusColor = C('#D9A0FF')
    } else if (G.coreExposed) {
      status = 'CORE EXPOSED'
      statusColor = C('#FFE066')
    }
  }
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 26, left: 510 }, width: 900, height: 110, flexDirection: 'column', alignItems: 'center' }}>
      <Label value={G.bossLabel} fontSize={26} color={WHITE} uiTransform={{ width: 900, height: 34 }} textAlign="middle-center" />
      <UiEntity uiTransform={{ width: 900, height: 26, borderRadius: 13 }} uiBackground={{ color: C('#000000', 0.6) }}>
        <UiEntity uiTransform={{ width: `${pct * 100}%`, height: '100%', borderRadius: 13 }} uiBackground={{ color: fill }} />
        <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 900 * 0.3 - 2 }, width: 4, height: 26 }} uiBackground={{ color: WHITE }} />
        <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 900 * 0.7 - 2 }, width: 4, height: 26 }} uiBackground={{ color: WHITE }} />
        <UiEntity uiTransform={{ positionType: 'absolute', position: { left: 900 * 0.9 - 1 }, width: 2, height: 26 }} uiBackground={{ color: C('#FF6060') }} />
      </UiEntity>
      <Label value={status} fontSize={20} color={statusColor} uiTransform={{ width: 900, height: 30 }} textAlign="middle-center" />
    </UiEntity>
  )
}

function Hearts() {
  const hearts = []
  for (let i = 0; i < CFG.maxHearts; i++) {
    const full = i < G.hearts
    hearts.push(
      <UiEntity
        key={`h${i}`}
        uiTransform={{ width: 34, height: 34, margin: { right: 8 }, borderRadius: 17 }}
        uiBackground={{ color: full ? C('#FF4F7A') : C('#3A2A44', 0.8) }}
      />
    )
  }
  const remaining = FIGHT_LIMIT - G.time
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 24, left: 30 }, width: 330, height: 120, flexDirection: 'column', padding: 12, borderRadius: 14 }} uiBackground={{ color: PANEL }}>
      <Label value={`TIME  ${fmt(remaining)}`} fontSize={28} color={remaining < 30 ? C('#FF6060') : WHITE} uiTransform={{ width: 300, height: 40 }} textAlign="middle-left" />
      <UiEntity uiTransform={{ flexDirection: 'row', width: 300, height: 44, alignItems: 'center' }}>{hearts}</UiEntity>
    </UiEntity>
  )
}

function Forms() {
  const forms: Form[] = ['titan', 'volt', 'bloom']
  const items = forms.map((f) => {
    const info = FORM_INFO[f]
    const on = G.form === f
    return (
      <UiEntity
        key={f}
        uiTransform={{ width: 170, height: on ? 74 : 62, margin: { left: 6, right: 6 }, flexDirection: 'column', alignItems: 'center', justifyContent: 'center', borderRadius: 12 }}
        uiBackground={{ color: on ? info.color : C('#2A1E40', 0.85) }}
      >
        <Label value={info.name} fontSize={on ? 26 : 20} color={on ? C('#1A1030') : SOFT} uiTransform={{ width: 170, height: 30 }} textAlign="middle-center" />
        <Label value={info.ability} fontSize={15} color={on ? C('#1A1030') : C('#B8A8D0')} uiTransform={{ width: 170, height: 20 }} textAlign="middle-center" />
      </UiEntity>
    )
  })
  const energyPct = G.energy / CFG.maxEnergy
  const carry = G.carry ? (G.carry.kind === 'seed' ? 'SEED BOMB' : G.carry.kind === 'crystal' ? 'CRYSTAL' : 'ROCK') : 'empty'
  const enhanced = G.carry && G.carry.kind !== 'seed' && G.energy >= CFG.enhanceCost
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { bottom: 26, left: 560 }, width: 800, height: 190, flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end' }}>
      <UiEntity uiTransform={{ flexDirection: 'row', width: 800, height: 34, justifyContent: 'center', alignItems: 'center', margin: { bottom: 6 } }}>
        <Label value={`HOLDING: ${carry}${enhanced ? '  (ENHANCED!)' : ''}`} fontSize={18} color={G.carry ? GOLD : C('#B8A8D0')} uiTransform={{ width: 360, height: 30 }} textAlign="middle-center" />
        <Label value={`ENERGY ${Math.floor(G.energy)}/100`} fontSize={18} color={C('#9FE8FF')} uiTransform={{ width: 170, height: 30 }} textAlign="middle-right" />
        <UiEntity uiTransform={{ width: 220, height: 16, margin: { left: 10 }, borderRadius: 8 }} uiBackground={{ color: C('#000000', 0.6) }}>
          <UiEntity uiTransform={{ width: `${energyPct * 100}%`, height: '100%', borderRadius: 8 }} uiBackground={{ color: G.energy >= 30 ? C('#FFD55A') : C('#5FC8FF') }} />
        </UiEntity>
      </UiEntity>
      <UiEntity uiTransform={{ flexDirection: 'row', width: 800, height: 78, justifyContent: 'center', alignItems: 'flex-end' }}>{items}</UiEntity>
      <Label
        value="LMB  Power    ·    E  Grab / Throw    ·    F  Transform    ·    Space  Jump"
        fontSize={17}
        color={SOFT}
        uiTransform={{ width: 800, height: 30, margin: { top: 6 } }}
        textAlign="middle-center"
      />
    </UiEntity>
  )
}

function Pip() {
  if (G.pip.t <= 0 || !G.pip.text) return null
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { bottom: 232, left: 560 }, width: 800, height: 64, flexDirection: 'row', alignItems: 'center', padding: { left: 16, right: 16 }, borderRadius: 16 }}
      uiBackground={{ color: C('#FFD54A', 0.92) }}
    >
      <Label value="PIP:" fontSize={22} color={C('#5A2A00')} uiTransform={{ width: 60, height: 50 }} textAlign="middle-left" />
      <Label value={G.pip.text} fontSize={19} color={C('#2A1400')} uiTransform={{ width: 700, height: 56 }} textAlign="middle-left" textWrap="wrap" />
    </UiEntity>
  )
}

function Banner() {
  if (G.banner.t <= 0) return null
  const k = G.banner.t / G.banner.dur
  const alpha = Math.min(1, k * 4, (1 - k) * 8 + 0.2)
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 230, left: 0 }, width: 1920, height: 140, flexDirection: 'column', alignItems: 'center', opacity: alpha }}>
      <Label value={G.banner.title} fontSize={56} color={GOLD} uiTransform={{ width: 1920, height: 76 }} textAlign="middle-center" />
      <Label value={G.banner.sub} fontSize={26} color={WHITE} uiTransform={{ width: 1920, height: 40 }} textAlign="middle-center" />
    </UiEntity>
  )
}

function Countdown() {
  if (G.pulseCountdown <= 0 || G.mode !== 'fight') return null
  return (
    <UiEntity uiTransform={{ positionType: 'absolute', position: { top: 380, left: 860 }, width: 200, height: 160, alignItems: 'center', justifyContent: 'center' }}>
      <Label value={`${Math.ceil(G.pulseCountdown)}`} fontSize={120} color={C('#FF5FD8')} uiTransform={{ width: 200, height: 160 }} textAlign="middle-center" />
    </UiEntity>
  )
}

function Overlays() {
  const out = []
  if (G.hurtFlash > 0) out.push(<UiEntity key="hurt" uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }} uiBackground={{ color: C('#FF0030', G.hurtFlash * 0.5) }} />)
  if (G.healFlash > 0) out.push(<UiEntity key="heal" uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }} uiBackground={{ color: C('#40FF90', G.healFlash * 0.25) }} />)
  if (G.flashWhite > 0) out.push(<UiEntity key="white" uiTransform={{ positionType: 'absolute', position: { top: 0, left: 0 }, width: '100%', height: '100%' }} uiBackground={{ color: C('#FFFFFF', Math.min(0.85, G.flashWhite)) }} />)
  return out
}

function centerPanel(children: ReactEcs.JSX.Element[], height: number) {
  return (
    <UiEntity
      uiTransform={{ positionType: 'absolute', position: { top: (1080 - height) / 2 - 40, left: 560 }, width: 800, height, flexDirection: 'column', alignItems: 'center', padding: 24, borderRadius: 24 }}
      uiBackground={{ color: C('#140A26', 0.88) }}
    >
      {children}
    </UiEntity>
  )
}

function Line(props: { key?: string; text: string; size?: number; color?: Color4; h?: number }) {
  return <Label value={props.text} fontSize={props.size ?? 22} color={props.color ?? SOFT} uiTransform={{ width: 740, height: props.h ?? 34 }} textAlign="middle-center" textWrap="wrap" />
}

function Title() {
  return centerPanel(
    [
      <Line key="a" text="WORLDBREAKER" size={72} color={GOLD} h={90} />,
      <Line key="b" text="Break the world. Become its weapon." size={28} color={WHITE} h={40} />,
      <Line key="c" text="Vorax, the ancient guardian of the Genesis Heart, is devouring the kingdom of Auralis. You are Moki — the one creature who can wield its energy." size={20} h={64} />,
      <Line key="d" text="TITAN · smash rocks & crystals into fragments, then throw them" size={21} color={C('#FFB060')} />,
      <Line key="e" text="VOLT · parry his energy spheres — perfect timing sends them back" size={21} color={C('#7FD0FF')} />,
      <Line key="f" text="BLOOM · purify corruption to earn energy and Seed Bombs" size={21} color={C('#7DFFB0')} />,
      <Line key="g" text="LMB Power  ·  E Grab / Throw  ·  F Transform  ·  Space Jump" size={20} color={WHITE} h={44} />,
      <Line key="h" text={`Press  E  to begin`} size={40} color={GOLD} h={64} />
    ],
    560
  )
}

function Defeat() {
  return centerPanel(
    [
      <Line key="a" text={G.defeatReason === 'time' ? 'THE KINGDOM WAS CONSUMED' : 'MOKI HAS FALLEN'} size={52} color={C('#FF6F9A')} h={80} />,
      <Line key="b" text={G.defeatReason === 'time' ? 'Vorax finished his feast before you could stop him.' : 'Vorax overwhelmed you — but Auralis still believes in you.'} size={24} h={50} />,
      <Line key="c" text={`Vorax health remaining: ${Math.ceil(G.bossHp)} / ${CFG.bossMaxHp}`} size={22} color={WHITE} />,
      <Line key="d" text="Tip: use Volt on his big orange sphere, and Bloom on violet ground." size={20} h={44} />,
      <Line key="e" text={G.now > G.retryReadyAt ? 'Press  E  to try again' : '...'} size={38} color={GOLD} h={64} />
    ],
    380
  )
}

function Results() {
  const r = G.result
  if (!r) return null
  const rows = r.breakdown.map(([k, n]) => <Line key={k} text={`${k}   ${n}`} size={19} h={26} />)
  return centerPanel(
    [
      <Line key="a" text="THE WORLD HAS BEEN SAVED" size={44} color={GOLD} h={64} />,
      <Line key="b" text="From destruction, life returns." size={22} color={WHITE} />,
      <Line key="c" text={`Completion time  ${fmt(r.time)}     ·     Hearts  ${r.hearts} / ${CFG.maxHearts}`} size={24} color={WHITE} h={40} />,
      <Line key="d" text={`World purified  ${r.purifiedPct}%     ·     Perfect reflections  ${r.perfect}`} size={24} color={WHITE} h={40} />,
      ...rows,
      <Line key="e" text={`${r.rank} RANK  —  ${r.title}`} size={46} color={r.rank === 'S' ? C('#FFE066') : C('#7DFFB0')} h={70} />,
      <Line key="f" text={`SCORE  ${r.score} / 10000`} size={24} color={WHITE} />,
      <Line key="g" text={G.now > G.retryReadyAt ? 'Press  E  to play again' : ''} size={32} color={GOLD} h={54} />
    ],
    700
  )
}

const Hud = () => (
  <UiEntity uiTransform={{ width: '100%', height: '100%' }}>
    {Overlays()}
    {G.mode === 'fight' ? BossBar() : null}
    {G.mode === 'fight' ? Hearts() : null}
    {G.mode === 'fight' || G.mode === 'title' ? Forms() : null}
    {Pip()}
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
