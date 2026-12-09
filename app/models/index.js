import { createGull, createGullMaterials, createPerchedGull, updateGull, updatePerchedGull } from './gull'

// Each model module exposes a factory returning:
//   { group, update?(elapsed, { pose, paused }), focus?: { y, distance } }
// Add new models here; the lab picks them up automatically.
export const MODELS = [
  {
    id: 'gull',
    label: 'Herring Gull',
    create() {
      const materials = createGullMaterials()
      const gull = createGull(materials)
      return {
        group: gull.group,
        focus: { y: 0.08, distance: 2.0 },
        update(elapsed, { pose }) {
          updateGull(gull, elapsed, pose)
        }
      }
    }
  },
  {
    id: 'gull-perched',
    label: 'Herring Gull (perched)',
    create() {
      const materials = createGullMaterials()
      const gull = createPerchedGull(materials)
      gull.group.position.y = 0.215
      return {
        group: gull.group,
        focus: { y: 0.2, distance: 1.7 },
        update(elapsed) {
          updatePerchedGull(gull, elapsed)
        }
      }
    }
  }
]
