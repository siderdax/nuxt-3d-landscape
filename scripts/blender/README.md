# Blender assets

## Shared kit

| File | What it does |
| --- | --- |
| `kit_mesh.py` | mesh primitives (boxes, lathes, tubes, sheets) in Three.js coordinates, colour and noise helpers |
| `kit_bake.py` | `Bake`: collects surfaces, props, moving parts and lamps, lights them with Cycles, writes the GLB and the lightmaps |
| `kit_props.py` | props for any scene: boulders, timber, lashings, barrels, crates, lanterns, string lights, campfire, thatched roofs, umbrellas, boats, sign boards, the floor-height map |
| `kit_hard.py` | hard-surface builders: sweeps, turned rings, lofted hulls, plates |
| `kit_sdf.py` | `Body`: animals as signed distance fields, polygonised, coloured and given eyes |
| `export_sky.mjs <scene>` | the runtime sky as a float map for the bake (`.cache/<scene>-sky.f32`) |
| `pack_glb.mjs <file>` | meshopt compression in place |

The runtime counterparts live in `app/models/kit/`: engine (`stage`, `walker`, `useWalkScene`), baked-light materials (`surfaces`, `recipes`, `terrain`, `probe`), loading a baked world (`world`, `ground`), `sky`, `water`, `mirror`, `atmosphere` (islands, fire, drifting petals and dust), `night` (stars, moon, aurora), `particles` (splashes, smoke and breath, smoke trails, snowfall), leaf `cards` and `plants`, and animals (`creature`, `school`, `gulls`, `fliers`), and `clock` faces that show the real time.

These scripts build the Blender-authored GLB assets used by the scenes in `app/composables/`.

## City

| Script | Output |
| --- | --- |
| `build_coupe.py` | `public/models/city/coupe.glb` — futuristic 4-wheel coupe, separate `wheel_*` objects |
| `build_taxi.py` | `public/models/city/taxi.glb` — tall taxi/van with roof sign |
| `build_monorail.py` | `public/models/city/monorail.glb` — single double-ended monorail car |
| `build_airship.py` | `public/models/city/airship.glb` — sky barge with fins, gondola, engine pods |

## Landscape

| Script | Output |
| --- | --- |
| `build_landscape_world.py` | `public/models/landscape/landscape-world.glb` + `landscape-light.webp` — the whole lake shore: terrain, boathouse, pier with canoes, rose pavilion, creek with footbridge and waterfall, lookout hill, trees, far hills and peaks, with sky, lantern and bounce light baked by Cycles; the steam launch (`Launch`, `Flag`), `Vane` and `Swing` stay separate nodes |
| `build_landscape_animals.py` | `public/models/landscape/landscape-animals.glb` — stag, doe, fawn, rabbit, squirrel, drake, duck, duckling, swan, heron |

Built and packed exactly like the Ocean scene; export the sky first with `node scripts/blender/export_sky.mjs landscape`. Leaves, grass, flowers and reeds are not in the GLB: `scene.extras.anchors` (trees, roses) and `layout.sow` (undergrowth, a compact base64 list) tell `app/models/landscape/foliage.js` where to grow them.

## Ocean

| Script | Output |
| --- | --- |
| `build_ocean_world.py` | `public/models/ocean/ocean-world.glb` + `ocean-light.webp` — the whole island: terrain and reef, lighthouse, pier, beach bar, campfire, tide pools, sea arch, sloop, with sky, lantern and bounce light baked by Cycles |
| `build_ocean_animals.py` | `public/models/ocean/ocean-animals.glb` — turtle, dolphin, manta, five kinds of reef fish, crab, pelican, macaw |

```bash
B="blender -b --factory-startup -P scripts/blender/build_ocean_world.py --"
$B --views all --out /tmp/ --spp 14            # look at every viewpoint, no bake
$B --fast 8                                    # rough bake, about 90 seconds
$B                                             # full bake, about 10 minutes on 4 cores
node scripts/blender/pack_glb.mjs public/models/ocean/ocean-world.glb
```

The GLB's extras carry what the runtime needs: `anchors` (plants, fires, beam), `ground` (walkable heights) and `layout` (decks, obstacles). Material names pick the runtime material: shared ones in `app/models/kit/world.js`, the island's own in `app/models/ocean/surfaces.js`.

## Arctic

| Script | Output |
| --- | --- |
| `build_arctic_world.py` | `public/models/arctic/arctic-world.glb` + `arctic-light.webp` — a fjord in the polar night: glacier with a walkable ice cave, floes and icebergs, log cabin, glass dome, igloo, glowing tent, campfire, sledge, spruce trunks and distant peaks, lit by the moon, the aurora and lamps |
| `build_arctic_animals.py` | `public/models/arctic/arctic-animals.glb` — reindeer, arctic fox, ringed seal and pup, orca, huskies (standing and sitting), snowy owl |

Built and packed exactly like the Ocean scene; export the sky first with `node scripts/blender/export_sky.mjs arctic`.

## Space

| Script | Output |
| --- | --- |
| `build_space_world.py` | `public/models/space/space-world.glb` + `space-light.webp` (floors) + `space-light-w.webp` (hangar and tunnel walls) + `space-env.webp` (panorama of the concourse for reflections) — glass-domed concourse over the reactor well, observatory, jump-gate promenade, hangar with a docked star skiff, greenhouse with a koi pond, deep-field window, habitat ring and solar wings; the gate rings, ships, robots and crane stay separate nodes |

Built and packed exactly like the Ocean scene; export the sky first with `node scripts/blender/export_sky.mjs space`. Planets, nebula, the hologram, water and plants are drawn at run time by `app/models/space/`; the station cats come from the Cyclades scene.

## Cyclades

| Script | Output |
| --- | --- |
| `build_cyclades_village.py` | `public/models/cyclades/cyclades-village.glb` + `cyclades-village-light.webp` — the whole static village (houses, church, bell tower, stairs, joinery, taverna, pots, cliffs, cove, windmill) with sky, lantern and bounce light baked by Cycles |
| `build_cyclades_animals.py` | `public/models/cyclades/cyclades-animals.glb` — pack donkey and three cats (`Donkey`, `CatSit`, `CatLoaf`, `CatWalk`), each one seamless mesh polygonised from a signed distance field |
| `build_cyclades_caique.py` | `public/models/cyclades/cyclades-caique.glb` — traditional Greek kaiki fishing boat with blue hull, cream/coral strakes, wheelhouse, mast/boom, furled sail, lanterns and fishing gear |

The village build is split in three files: `kit_mesh.py` (mesh primitives, in Three.js coordinates), `build_cyclades_village.py` (layout and modelling) and `cyclades_bake.py` (booleans, lightmap UVs, baking and the quantised GLB writer). It runs headless:

```bash
B="blender -b --factory-startup -P scripts/blender/build_cyclades_village.py --"
$B --nobake --render --out /tmp/ --views street,plaza   # quick look at the geometry, about a minute
$B --samples 72 --lm 3072                               # full bake and export, about 20 minutes on 4 cores
node scripts/blender/pack_glb.mjs public/models/cyclades/cyclades-village.glb   # meshopt, about 60% smaller
```

It needs `scripts/blender/.cache/cyclades-sky.f32`, the runtime sky as a float map; `node scripts/blender/export_sky.mjs cyclades` writes it. `pack_glb.mjs` also applies to `cyclades-animals.glb`; the scene's loader has the meshopt decoder. Things the two sides must agree on:

- `beach_h()` in the village script and `beachHeight()` in `app/models/cyclades/water.js` are the same function.
- The sun's direction, colour and strength (5.0) match `SUN_DIR` in `sky.js` and `addSun()` in `useCycladesScene.js`. The sun's direct light is not baked; the shadow map adds it.
- Material names pick the runtime material in `app/models/cyclades/surfaces.js`. `Plaster`, `Paving`, `Rock` and `Sand` use the lightmap (`TEXCOORD_1`), everything else the `_LIGHT` vertex attribute (square root of light / `lightScale`).
- `scene.extras.anchors` lists where the runtime plants pots, vines and laundry. New furniture on a walkable floor also needs an entry in `BLOCK_RECTS` / `BLOCK_CIRCLES`.

`city_common.py` holds the shared modelling helpers (materials, superellipse lofting, bevelled primitives, prism extrusions, wheel builder and GLB export).

## Conventions

- Blender units are metres, Z-up. X = width, -Y = vehicle nose, Z = up.
- The glTF exporter maps that to Three.js as X = width, Y = up, Z = forward (+Z).
- Material names matter to the runtime: `BodyPaint` is cloned and recoloured per car, and wheels are looked up by `wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR`.
- Emissive materials (`LightWhite`, `LightRed`, `NeonCyan`, `NeonPink`, `RoofSign`, `ThrusterGlow`, `GlassLit`) are exported with emissive strength > 1 so they bloom in the Three.js post-processing pipeline.
- The caique and the animals face `-Y` in Blender (`+Z` in Three.js). The windmill's `Sails` node pivots on the hub and spins around its local Z axis; heads, ears and tails of the animals are bent in the vertex shader (`app/models/cyclades/animals.js`), so they need no separate nodes. `FurledCanvas` and `LanternGlow` on the caique are emissive and feed the bloom pass.

## Rebuilding

From the project root, run each script inside Blender (5.3+) through the Python console or the Blender MCP bridge:

```python
exec(open('/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/build_coupe.py').read())
```

Each builder clears the current scene, constructs its asset, joins the static parts into a single multi-material mesh and exports the GLB. The dev server serves the GLBs from `/models/city/...`.
