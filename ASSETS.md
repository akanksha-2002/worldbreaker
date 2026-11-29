# WORLDBREAKER: 3D asset spec

Use this when generating models (Meshy, Aholo, Blender…). Every model plugs into a slot in `src/assets.ts`. Until a model is added, the built-in shapes are used, so you can add models one at a time.

## Rules for every model

| Rule | Value |
| --- | --- |
| Format | `.glb` (binary glTF), saved in `assets/models/` |
| Units | 1 unit = 1 metre. The player avatar is about **1.8 m** tall. |
| Up / forward | **Y up**, model faces **+Z** |
| Origin (pivot) | **On the ground, centred under the model**. Exception: Vorax (see below). |
| Textures | **1024 px max** (512 px for small props), PNG or JPG, baked colour. Avoid separate normal/roughness maps unless you need them. |
| Materials | 1–2 per model. Bright, saturated, stylized colours. Emissive for glowing crystals and cores. |
| Collision | **None.** The game adds its own invisible colliders. |
| File size | Under 5 MB each (Vorax under 10 MB) |

The whole scene can hold about **360k triangles**. Raw Meshy/Aholo exports are often 50k–300k triangles each, so **decimate in Blender** before exporting (Decimate modifier → ratio until you reach the budget below).

## The models you're supplying first

The game already uses these five. Each is authored at **1 m**, and the game scales it to the size needed.

| Slot | What | Author it as | Triangles | Notes |
| --- | --- | --- | --- | --- |
| `battlefield` | The whole jade-tiled arena floor, with its fence and monumental pillars | **84 × 84 m** play floor; the fence on its edge; pillars just outside. Origin at the **centre of the floor**, floor at y = 0. | ≤ 120k | Must stay flat. The game keeps its own invisible floor and boundary walls. Everything must fit inside **96 × 96 m**. |
| `moltenWall` | A molten wall segment rising from the floor | **1 × 1 × 1 m** block (length along **X**, height **Y**), origin at the **bottom centre** | ≤ 1.5k | Stretched to about 4.5 m long and 2.8 m tall. Bright emissive lava with a darker crust. |
| `moltenPuddle` | A pool of molten corruption | **1 m diameter** flat disc, origin at the centre, on the floor | ≤ 800 | Scaled to about 5–6 m. Make the edges irregular, since pools overlap each other. |
| `crystalSpike` | A crystal spike erupting from the floor | **1 m tall**, about 0.5 m wide, origin at the **base** | ≤ 800 | Scaled to about 2–3 m. Cyan/pink emissive. |
| `energyBall` | Vorax's rolling energy ball | **1 m diameter** sphere, origin at the centre | ≤ 1.5k | Scaled to about 2.8 m and **rolls**, so give it a visible surface pattern. |

## Other model slots

### Characters

| Slot | What | Real size | Triangles | Animations (optional) |
| --- | --- | --- | --- | --- |
| `vorax` | **Vorax, phase I.** A quadruped "living mountain" beast: rock armour, curved crystal horns, glowing violet chest core, long segmented tail. | ~6 m tall at the shoulders, ~11 m long without the tail. The game scales him ×1.2. | ≤ 30k | `idle`, `walk`, `slam`, `charge`, `roar`, `hit`, `death` |
| `voraxPhase2` | Vorax, phase II (optional). The same beast but corrupted: darker, with glowing magenta cracks and bigger horns. | Same as above. The game scales him ×1.5. | ≤ 30k | Same clip names |
| `pip` | Pip: a tiny floating golden spirit with big eyes and a glowing tail. | 0.25 m | ≤ 2k | `idle` |
| `gauntlet` | Moki's magic gauntlet, worn on the player's hand: chunky stone fist with a glowing crystal. | 0.25 m | ≤ 2k | none |

**Vorax specifics:**
- **Pivot:** put his origin on the ground between his **back feet**, with him facing +Z. The slot's default offset `[0, -4.2, 2.2]` already lines that up with his gameplay points.
- **Leave a gap for the core:** leave the chest open, or make it a separate glowing part. The game draws the **core** and the **two chest armour plates** on top of the model, so they stay readable and hittable.
- **Animations:** export the clips with exactly these names. Without them, the game moves the whole model to rear up, lunge and stagger, which still works but looks stiffer.

### Breakable props (visual only; the game handles breaking)

| Slot | What | Real size | Triangles |
| --- | --- | --- | --- |
| `rock` | Mossy boulder | 2 × 1.5 × 1.7 m | ≤ 1.5k |
| `crystal` | Cluster of 3–4 cyan/pink crystals on a stone base | 1.8 m wide, 2.4 m tall | ≤ 1.5k |
| `pillar` | Broken ancient temple pillar with gold inlay | 1.5 m wide, 5.5 m tall | ≤ 2k |
| `wall` | Cracked ruin wall section | 3.2 × 3 × 1 m | ≤ 2k |
| `container` | Golden energy chest / urn with a glowing centre | 1.2 m cube | ≤ 1.5k |

### Arena scenery (placed around the edges)

| Slot | What | Real size | Triangles |
| --- | --- | --- | --- |
| `tree` | Stylized fantasy tree, pink or teal canopy | 5–7 m tall | ≤ 4k |
| `arch` | Ancient stone arch | 6 m wide, 6 m tall | ≤ 3k |
| `temple` | Ruined Genesis temple facade (back of the arena) | 28 × 14 × 5 m | ≤ 15k |
| `bridge` | Small stone bridge | 3 × 9 m | ≤ 2k |

Arena floor, cliffs and mountains: describe the look you want and I'll restyle the built-in versions, or add slots for them.

## Adding a model

1. Drop `vorax.glb` into `assets/models/`.
2. In `src/assets.ts` set `vorax: { src: 'assets/models/vorax.glb', ... }`.
3. Run the preview. If it's the wrong size or position, adjust `scale`, `offset` (metres) or `rotation` (degrees).
4. If it has animations, list the clip names: `clips: { idle: 'Idle', walk: 'Walk', slam: 'Attack1' }`.

In the README, credit the tool (e.g. "3D models generated with Meshy") and any third-party sources.
