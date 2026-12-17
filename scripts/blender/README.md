# Blender hero assets

These scripts build the Blender-authored GLB assets used by `app/composables/useCityScene.js` and `app/composables/useScene.js` (landscape).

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
| `build_lake_boathouse.py` | `public/models/lake/lake-boathouse.glb` — timber boathouse on stilts with deck, cabin, roof/cupola/weathervane, warm windows and lanterns |
| `build_lake_gazebo.py` | `public/models/lake/lake-gazebo.glb` — octagonal shoreline gazebo with stone base, timber posts, benches, ribbed roof and lanterns |
| `build_lake_canoe.py` | `public/models/lake/lake-canoe.glb` — lofted cedar canoe with gunwales, ribs, thwarts, yoke and stowed paddles |
| `build_lake_launch.py` | `public/models/lake/lake-launch.glb` — classic steam launch with red hull, canopy cabin, smokestack, bowsprit and stern flag |

## Ocean

| Script | Output |
| --- | --- |
| `build_ocean_dock.py` | `public/models/ocean/ocean-dock.glb` — weathered timber pier on pilings with lantern posts, railings, crates, barrels and lobster pots |
| `build_ocean_hut.py` | `public/models/ocean/ocean-hut.glb` — beach harbor hut on a stone foundation with corrugated coral roof, striped awning, glowing serving hatch, weathervane fish and stone steps |
| `build_ocean_sloop.py` | `public/models/ocean/ocean-sloop.glb` — cedar-strip sailing sloop (teal hull, coral-striped sails, mast, boom, bowsprit, cockpit helm and lanterns) |
| `build_ocean_buoy.py` | `public/models/ocean/ocean-buoy.glb` — red harbor buoy with brass cage, bell and emissive beacon lamp |
| `build_ocean_arch.py` | `public/models/ocean/ocean-arch.glb` — low-poly sea-stack rock arch and jagged spire for the horizon silhouette |

## Cyclades

| Script | Output |
| --- | --- |
| `build_cyclades_windmill.py` | `public/models/cyclades/cyclades-windmill.glb` — whitewashed Cycladic windmill with conical thatch roof, blue door/shutters, glowing window, and separate rotating `WindmillSails` node |
| `build_cyclades_caique.py` | `public/models/cyclades/cyclades-caique.glb` — traditional Greek kaiki fishing boat with blue hull, cream/coral strakes, wheelhouse, mast/boom, furled sail, lanterns and fishing gear |
| `build_cyclades_donkey.py` | `public/models/cyclades/cyclades-donkey.glb` — island donkey with saddle blanket, flower/orange panniers and halter, with separate animated `DonkeyHead` and `DonkeyTail` nodes |

`city_common.py` holds the shared modelling helpers (materials, superellipse lofting, bevelled primitives, prism extrusions, wheel builder and GLB export).

## Conventions

- Blender units are metres, Z-up. X = width, -Y = vehicle nose, Z = up.
- The glTF exporter maps that to Three.js as X = width, Y = up, Z = forward (+Z).
- Material names matter to the runtime: `BodyPaint` is cloned and recoloured per car, and wheels are looked up by `wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR`.
- Emissive materials (`LightWhite`, `LightRed`, `NeonCyan`, `NeonPink`, `RoofSign`, `ThrusterGlow`, `GlassLit`) are exported with emissive strength > 1 so they bloom in the Three.js post-processing pipeline.
- Lake buildings front toward `-Y` in Blender (`+Z` in Three.js), and the launch/canoe bow points toward `-Y`. Lake emissive materials (`GlassWarm`, `Bulb`, `Lantern`) bloom via the landscape composer; smoke and wake sprites are added procedurally at runtime.
- Ocean assets follow the same Z-up, forward-toward-`-Y` convention (dock steps at `+Y` shore end, dock extends toward `-Y`; hut front faces `-Y`; sloop/buoy origin at the waterline). Ocean emissive materials (`LanternGlow`, `GlassWarm`) feed the bloom composer; dock/hut/sloop/buoy point lights, chimney smoke and perched gulls are attached at runtime.
- Cyclades assets face `-Y` in Blender (`+Z` in Three.js). `WindmillSails` is a separate node whose pivot is the hub so it can spin around its local Z axis; `DonkeyHead` and `DonkeyTail` use pivot origins at the neck/tail base so the runtime can nod and swish them. Emissive `CycGlassWarm`/`LanternGlow` materials and the runtime-tinted `CycSailCanvas`/`FurledCanvas` feed the dusk bloom pass.

## Rebuilding

From the project root, run each script inside Blender (5.3+) through the Python console or the Blender MCP bridge:

```python
exec(open('/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/build_coupe.py').read())
```

Each builder clears the current scene, constructs its asset, joins the static parts into a single multi-material mesh and exports the GLB. The dev server serves the GLBs from `/models/city/...` and `/models/lake/...`.
