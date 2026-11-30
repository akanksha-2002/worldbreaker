# WORLDBREAKER

**Break the world. Become its weapon.**

A five-minute final boss fight in the Genesis Sanctuary, built for the [Game Over 2026](https://itch.io/jam/game-over-2026) jam, running in the Decentraland World **`rgl45dcl.eth`**.

Vorax, the ancient guardian of the Genesis Heart, has started devouring the kingdom of Auralis. You don't carry a weapon. You smash the valley into fragments and throw them, reflect his own magic back at him, and burn away his corruption. Everything Vorax destroys gives you a new way to fight back.

▶ **Play:** https://decentraland.org/jump?realm=rgl45dcl.eth

## Controls

| Input | Action |
| --- | --- |
| **WASD** / mouse | Move / aim the camera |
| **Left click** | Current form's power |
| **E** | Pick up a fragment / throw it at Vorax (aim assist helps) |
| **F** | Cycle form: Titan → Volt → Bloom |
| **Space** | Jump (jump over his shockwaves) |

The HUD always shows your current form, energy, what you're holding, your hearts and the time left.

## The two forms

| Form | Power (left click) | Use it for |
| --- | --- | --- |
| **Titan** (orange) | **Smash** the ground to tear out a throwable chunk, or smash a rock, crystal, pillar, ruined wall or energy container next to you. Smashing creates throwable fragments and sometimes energy or Heartfruit. It also punches his exposed core up close. | Making ammunition, breaking armour and opening shortcuts |
| **Volt** (blue) | **Energy field** for 0.8 s. Catch his cannon in the *perfect window* (the field flashes white) to **reflect** it for 30 damage. Too early and you absorb it for +10 energy instead. **Hold and release** with ≥30 energy to fire a **discharge** (25 damage) that also **purifies** the corruption around you. | Turning his magic against him, and surviving corruption |

You keep your carried fragment when you switch forms. With ≥30 energy, your next thrown fragment is **enhanced**: it does 30 damage and breaks a whole armour plate.

## The fight (about 3–4 minutes)

The battlefield is one flat jade arena that never changes. Instead, Vorax keeps changing the conditions of the fight. He has **five attacks**, each with its own wind-up and telegraph:

| Attack | Tell | What it does to the battlefield | Counter |
| --- | --- | --- | --- |
| **Earthshatter** | Rears up, red circle and spreading cracks | Shockwave; in phase II a **molten wave** (two in a row). **Crystal spikes erupt** around the crater and shatter into throwable crystals. | Leave the circle, **jump** the wave, collect the crystals |
| **Rampage** | Paws the ground, red lane with racing arrows | Smashes through; in phase II **molten walls rise along both sides** of his path for 5 s. There are always gaps, and walls never rise on top of you. | Step out of the lane, slip through a gap |
| **Devourer's Cannon** *(phase II)* | Jaw opens, energy gathers | Drops a big **energy ball that rolls after you**, scorching the floor (two balls below half health) | **Volt** parry as it reaches you to reflect it |
| **Corruption Breath** *(phase II)* | Inhales | **Molten corruption pools** spread across the floor | Step off them, or purify with a Volt discharge |
| **Extinction Pulse** *(finale)* | Rears up, every crystal flares, 4 s countdown | Two **molten waves** roll out across the arena, then a colossal sphere | Jump the waves, then **reflect** the sphere, or dodge it and hit his exposed heart |

1. **Phase I: The World Devourer.** Two armour plates cover his core (2 fragment hits each). Once they're gone, deal 60 damage to the core.
2. **Phase II: The Worldbreaker.** He collapses, devours part of the land and rises bigger and burning. The sky darkens and the river turns violet. His core stays open, and corruption starts spreading.
3. **Extinction Pulse.** At 20 HP. Reflect it to end the fight. If you dodge it instead, he's left exhausted for 6 s and one hit finishes him.
4. **Victory.** The kingdom is restored, and you get a rank screen (C to S).

You have 6 hearts, and the phase change restores one. If you lose, press **E** to retry instantly; the intro is skipped. Pip, your companion spirit, gives tips as you play, and Vorax's wind-ups get slightly longer if you're struggling.

## Art

The game uses the team's original GLB models: Vorax (two forms), the Genesis Sanctuary battlefield, the Titan and Volt gauntlets, the rolling magma ball, the molten wall, the molten pool and the jade floor texture. [ASSETS.md](ASSETS.md) covers which supplied file is which, how each was optimized (about 270k triangles each before, 24k for Vorax after) and how each is fitted.

**About Moki:** Decentraland can't replace a player's avatar with a custom animated character. The supplied Moki model is also unrigged, so it would slide around without walking. Instead, players keep their own avatar and **wear the Titan and Volt gauntlets** on both hands, which swap when you change form. Moki's optimized model is kept in `art/moki.glb`.

## Running it locally

Requires Node.js 18+ (or the Decentraland **Creator Hub**).

```bash
npm install
npm run start      # opens a local preview
npm run build      # type-check + bundle
```

## Deploying

The scene is configured for the World `rgl45dcl.eth` (`scene.json` → `worldConfiguration`). Follow the Game Jam's RGL World deployment instructions, or from the command line:

```bash
npx @dcl/sdk-commands build --production
npx @dcl/sdk-commands deploy --target-content https://worlds-content-server.decentraland.org
```

⚠️ The jam locks submissions on **30 Nov 2026, 23:59 UTC**. Any deployment to the World after that is an automatic disqualification.

## Project structure

```
src/
  index.ts          entry point and main game loop
  state.ts          shared encounter state and tuning values
  encounter.ts      title → fight → victory/defeat → retry, scoring, sky
  boss.ts           Vorax: rig, animation, 5 attacks, armour, 2 phases, Extinction Pulse
  assets.ts         replaceable GLB model slots
  player.ts         Titan & Volt forms, input, gauntlets, Pip the companion
  combat.ts         fragments, throwing with aim assist, boss projectiles, Volt reflection
  corruption.ts     spreading corruption grid and Volt purification
  destructibles.ts  breakable rocks, crystals, pillars, shortcut walls, containers, pickups
  world.ts          the 96 x 96 m open arena (floor left empty for the redesign)
  effects.ts        debris, shockwaves, flashes, floating text
  audio.ts          sound effects and dynamic music
  ui.tsx            HUD and result screens
tools/
  make_audio.py     synthesizes every sound effect and music track
  make_cover.py     draws the thumbnail and cover image
```

## Credits

- **Design:** WORLDBREAKER team: *add every creator's name here before submitting*
- **Code:** written for this jam with AI-assisted development (allowed by the jam rules)
- **3D art:** original models created by the WORLDBREAKER team with AI-assisted generation (*name the tools used, e.g. Meshy / Aholo*), then optimized for Decentraland. Effects and HUD are built in code.
- **Music** (from [Pixabay](https://pixabay.com/music/), Pixabay Content License; trimmed and loudness-matched):
  - Phase I: *Final Battle (Epic Orchestral Action Background Music)* by **mumarmds** (Pixabay #361154)
  - Phase II: *Intense* by **nastelbom** (Pixabay #453507)
  - Victory: *Award / Awards Fanfare Music* by **ikoliks_aj** (Pixabay #468194)
- **Moki's voice** (from Pixabay, Pixabay Content License): *Female Fighter Voice* grunts by **phatphrogstudio** (Pixabay #582534, #582532, #582541)
- **Everything else in audio** (title and Extinction Pulse music, Vorax's roars, all other sound effects) is original, synthesized from scratch by `tools/make_audio.py`.
- Built with the [Decentraland SDK7](https://docs.decentraland.org).

## License

[MIT](LICENSE) for the code and original assets. The Pixabay music and voice files listed above remain under the [Pixabay Content License](https://pixabay.com/service/license-summary/) and are not relicensed under MIT.
