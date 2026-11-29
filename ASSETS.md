# WORLDBREAKER: asset integration report

## Supplied files and what they are

Identified by inspecting the geometry, textures and rendered previews of each file:

| Supplied file | Asset | Raw size (m) | Raw triangles | Animation | Used as |
| --- | --- | --- | --- | --- | --- |
| `tex_mesh_11.glb` | Vorax (amber molten cracks) | 4.5 × 3.2 × 4.5 | 274,682 | none, unrigged | `assets/models/vorax.glb`, phase I |
| `tex_mesh_13.glb` | Vorax variant (redder, more corrupted) | 4.5 × 3.1 × 4.5 | 269,086 | none, unrigged | `assets/models/vorax_phase2.glb`, phase II |
| `tex_mesh_12.glb` | Genesis Sanctuary battlefield | 80 × 42 × 70 | 487,168 | none | `assets/models/battlefield.glb` |
| `tex_mesh_9.glb` | Titan gauntlet | 0.45 | 260,124 | none | `assets/models/gauntlet_titan.glb` |
| `tex_mesh_8.glb` | Volt gauntlet | 0.45 | 260,418 | none | `assets/models/gauntlet_volt.glb` |
| `tex_mesh_7.glb` | Rolling magma energy ball | 0.3 | 255,112 | none | `assets/models/energy_ball.glb` |
| `tex_mesh_6.glb` | Molten wall segment | 0.6 × 0.26 × 0.15 | 274,044 | none | `molten_wall.glb`, plus a 570-triangle `rock_chunk.glb` |
| `tex_mesh_5.glb` | Molten corruption pool | 2.5 × 0.19 × 2.1 | 276,000 | none | `assets/models/molten_pool.glb` |
| `tex_mesh_14.glb` | Jade floor texture (on a thin tile) | 0.3 × 0.3 | 281,158 | none | `assets/textures/jade_floor.jpg` (cropped, mirror-tiled) |
| `tex_mesh_10.glb` | Moki | 0.32 tall | 263,208 | none, unrigged | optimized into `art/moki.glb`, **not used in-game** (see below) |

None of the GLBs had real emissive materials: the glow was only painted into the base colour. The pipeline creates an **emissive map** from the bright molten or cyan pixels, so lava, cracks and gauntlet energy actually glow in Decentraland.

**No throwable fragment model was supplied.** Fragments, armour plates, eruption shards and floating debris use `rock_chunk.glb`, a low-poly basalt chunk made from the molten wall model.

## Optimized results

The originals are untouched. The optimized copies were made by decimating with MeshLab's texture-preserving quadric decimation, resizing textures to 1024/512/256 px JPEG, dropping the unused metallic-roughness maps and adding emissive maps. Every file passes glTF validation with 0 errors.

| File | Triangles | Size | Textures |
| --- | --- | --- | --- |
| vorax.glb | 24,000 | 1.22 MB | 1024 colour + 1024 emissive |
| vorax_phase2.glb | 24,000 | 1.06 MB | 1024 + 1024 |
| battlefield.glb | 24,000 (hidden underground foundation removed) | 0.92 MB | 1024 |
| gauntlet_titan.glb / gauntlet_volt.glb | 2,504 / 4,700 | 0.30 / 0.32 MB | 512 + 512 |
| energy_ball.glb | 5,780 | 0.45 MB | 512 + 512 |
| molten_wall.glb | 2,500 | 0.31 MB | 512 + 512 |
| molten_pool.glb | 700 | 0.20 MB | 512 + 512 |
| rock_chunk.glb | 570 | 0.10 MB | 256 + 256 |
| **Total download** | | **≈ 5 MB** models + 0.8 MB audio | |

**Scene budget:** a 6 × 6-parcel scene allows about 360k triangles.

- **Always on screen:** about 55k triangles (Vorax 24k, battlefield 24k, gauntlets about 7k).
- **Worst case:** about 180k triangles, with 2 rolling balls, about 16 wall segments, about 70 pools and about 60 rock chunks all at once.

To regenerate the optimized models, put the original files in `art/originals/` and run `python3 tools/optimize_models.py`. It needs `trimesh`, `pymeshlab` and `pygltflib`.

## How each model is fitted (see `src/assets.ts`)

- **Battlefield:** the raw floor is **tilted 1.64° / 0.48°** and has **holes**, as AI-generated meshes often do. The model is levelled by its slot rotation and sunk 0.28 m. A flat floor plane with the supplied **jade texture** sits on top, and that plane is the surface you actually walk on. The open floor is 60 × 42 m, and invisible walls follow the fence line.
- **Vorax:** the model hangs off the rig's hip pivot (`VORAX_MODEL_SCALE = 1.37`). The game scales him ×1.6 in phase I (≈ 7 m tall) and ×1.85 in phase II (≈ 8 m). The **core and two armour plates were placed by measuring the model's chest**. The plates are basalt slabs, and the core is a glowing molten-gold sphere.
- **Hazards:** each hazard model is fitted to a 1 m unit, so walls, pools and balls can be stretched to any size.

## Adding or replacing a model

1. Put the `.glb` in `assets/models/`.
2. Set `src` for its slot in `src/assets.ts`, and adjust `scale`, `offset` and `rotation`. `scale` can be `[x, y, z]`.
3. Vorax animation clips, if a rigged version is made later, go in `clips: { idle, walk, slam, charge, roar, hit, death }`. The game already calls them at the right moments.
