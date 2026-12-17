# City Blender hero assets

These scripts build the Blender-authored GLB assets used by `app/composables/useCityScene.js`.

| Script | Output |
| --- | --- |
| `build_coupe.py` | `public/models/city/coupe.glb` — futuristic 4-wheel coupe, separate `wheel_*` objects |
| `build_taxi.py` | `public/models/city/taxi.glb` — tall taxi/van with roof sign |
| `build_monorail.py` | `public/models/city/monorail.glb` — single double-ended monorail car |
| `build_airship.py` | `public/models/city/airship.glb` — sky barge with fins, gondola, engine pods |

`city_common.py` holds the shared modelling helpers (materials, superellipse lofting, bevelled primitives, prism extrusions, wheel builder and GLB export).

## Conventions

- Blender units are metres, Z-up. X = width, -Y = vehicle nose, Z = up.
- The glTF exporter maps that to Three.js as X = width, Y = up, Z = forward (+Z).
- Material names matter to the runtime: `BodyPaint` is cloned and recoloured per car, and wheels are looked up by `wheel_FL`, `wheel_FR`, `wheel_RL`, `wheel_RR`.
- Emissive materials (`LightWhite`, `LightRed`, `NeonCyan`, `NeonPink`, `RoofSign`, `ThrusterGlow`, `GlassLit`) are exported with emissive strength > 1 so they bloom in the Three.js post-processing pipeline.

## Rebuilding

From the project root, run each script inside Blender (5.3+) through the Python console or the Blender MCP bridge:

```python
exec(open('/home/kyi/Projects/nuxt-3d-landscape/scripts/blender/build_coupe.py').read())
```

Each builder clears the current scene, constructs its asset, joins the static parts into a single multi-material mesh and exports the GLB. The dev server serves the GLBs from `/models/city/...`.
