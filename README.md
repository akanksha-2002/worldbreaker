# WORLDBREAKER

**Break the world. Become its weapon.**

A five-minute final boss fight built for the [Game Over 2026](https://itch.io/jam/game-over-2026) jam, running in the Decentraland World **`rgl45dcl.eth`**.

Vorax, the ancient guardian of the Genesis Heart, has started devouring the kingdom of Auralis. You don't carry a weapon. You smash the battlefield into fragments and throw them, reflect his own attacks back at him, and turn the corruption he spreads into ammunition. Everything Vorax destroys gives you a new way to fight back.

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

## The three forms

| Form | Power (left click) | Use it for |
| --- | --- | --- |
| **Titan** (orange) | **Smash** a rock, crystal, pillar, ruined wall or energy container next to you. Smashing creates throwable fragments and sometimes energy or Heartfruit. Also punches his exposed core. | Making ammunition and breaking armour |
| **Volt** (blue) | **Energy field** for 0.8 s. It absorbs small crystals (+8 energy). A big projectile caught in the *perfect window* (the field flashes white) is **reflected** for 30 damage. Hold and release with ≥30 energy to fire a **discharge** (25 damage). | Countering his cannon and the final attack |
| **Bloom** (green) | **Purification pulse** (4.5 m). Clears corruption, makes safe ground and gives +5 energy per patch. Every 3 purified patches grows a **Seed Bomb** (20 damage). | Surviving his corruption and turning it into weapons |

With ≥30 energy, your next thrown rock or crystal is **enhanced**: it does 30 damage and breaks a whole armour plate.

## The fight (about 2–4 minutes)

1. **Phase I: The Guardian.** Vorax wears two armour plates over his core. Each plate takes 2 fragment hits. Dodge his Titan Slam (get out of the red, or jump the shockwave), Predator Charge and Tail Cyclone. With the plates gone, deal 60 damage to his core.
2. **Phase II: The Consumption.** He eats part of the landscape, grows his horns and raises an energy shield. Break it with one perfect Volt reflection of his cannon, or two thrown fragments or Seed Bombs. New attacks: Crystal Barrage, Devourer's Cannon and Corruption Breath.
3. **Phase III: The Worldbreaker.** He absorbs every corrupted patch and grows into a bigger final form. Attacks come faster and corruption spreads quicker.
4. **Extinction Pulse.** At 20 HP he charges a colossal sphere for 4 seconds. **Reflect it with Volt**, or dodge it. A missed sphere leaves him exhausted with his heart exposed for 6 seconds, and one hit finishes him.
5. **Victory.** The kingdom is restored, and you get a rank screen (C to S) with your time, hearts, perfect reflections and how much of the world you purified.

You have 6 hearts. Losing them all or running out of time lets you **retry instantly with E**, and the intro is skipped. Pip, your companion spirit, gives tips as you play. If you're struggling, his warnings get slightly longer.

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
  boss.ts           Vorax: rig, animation, all 8 attacks, armour, shield, phases
  player.ts         Moki's three forms, input, gauntlets, Pip the companion
  combat.ts         fragments, throwing with aim assist, boss projectiles, Volt reflection
  corruption.ts     spreading corruption grid and Bloom purification
  destructibles.ts  breakable rocks, crystals, pillars, shortcut walls, containers, pickups
  world.ts          the Crystal Grove, Forgotten Ruins and Verdant Highlands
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
- **Art:** all 3D content is built from Decentraland primitive shapes in code. There are no third-party models or textures.
- **Audio:** all music and sound effects are original, synthesized from scratch by `tools/make_audio.py`. There are no samples or third-party audio.
- Built with the [Decentraland SDK7](https://docs.decentraland.org).

## License

[MIT](LICENSE)
