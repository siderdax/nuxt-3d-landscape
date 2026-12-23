// Shrinks a GLB for the web: vertex-cache order plus meshopt compression, in place.
// Node names, material names, extras and custom attributes such as _LIGHT are kept.
//
//   npm i --no-save @gltf-transform/core @gltf-transform/extensions @gltf-transform/functions meshoptimizer
//   node scripts/blender/pack_glb.mjs public/models/cyclades/cyclades-village.glb [...]
import { statSync } from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS, EXTMeshoptCompression } from '@gltf-transform/extensions'
import { reorder } from '@gltf-transform/functions'
import { MeshoptDecoder, MeshoptEncoder } from 'meshoptimizer'

await Promise.all([MeshoptEncoder.ready, MeshoptDecoder.ready])
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder })

for (const file of process.argv.slice(2)) {
  const before = statSync(file).size, doc = await io.read(file)
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      // these three take their colour from textures alone
      if (['Paving', 'Rock', 'Sand'].includes(mesh.getName())) prim.setAttribute('COLOR_0', null)
      const uv = prim.getAttribute('TEXCOORD_0')
      if (uv?.getArray() instanceof Float32Array) uv.setArray(uv.getArray().map((v) => Math.round(v * 2048) / 2048)) // half a millimetre
    }
  }
  await doc.transform(reorder({ encoder: MeshoptEncoder, target: 'size' }))
  doc.createExtension(EXTMeshoptCompression).setRequired(true).setEncoderOptions({ method: EXTMeshoptCompression.EncoderMethod.QUANTIZE })
  await io.write(file, doc)
  console.log(file, (before / 1e6).toFixed(1), 'MB ->', (statSync(file).size / 1e6).toFixed(1), 'MB')
}
