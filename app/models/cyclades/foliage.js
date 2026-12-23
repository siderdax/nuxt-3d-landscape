import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Every plant in the village is built from folded leaf-cluster cards that share one painted atlas,
// so a whole neighbourhood of pots, vines and bougainvillea is a single instanced draw call.
// Cards take their ambient light from the Blender bake (sampled at the pot) and glow when the
// low sun is behind them.

function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
const TAU = Math.PI * 2

// ---------- atlas ----------
const CELL = 256, GRID = 4
const CELLS = { geraniumLeaf: 0, umbel: 1, bract: 2, bougLeaf: 3, olive: 4, lemonLeaf: 5, lemonFruit: 6, basil: 7, lavender: 8, greyLeaf: 9, vineLeaf: 10, grapes: 11, grass: 12, petals: 13 }

function paintAtlas() {
  const S = CELL * GRID
  const cv = document.createElement('canvas')
  cv.width = cv.height = S
  const g = cv.getContext('2d', { willReadFrequently: true })
  const r = rng(77)
  const hsl = (h, s, l) => `hsl(${h} ${s}% ${l}%)`
  const cell = (id, fn) => {
    g.save()
    g.beginPath()
    g.rect((id % GRID) * CELL + 2, Math.floor(id / GRID) * CELL + 2, CELL - 4, CELL - 4)
    g.clip()
    g.translate((id % GRID + 0.5) * CELL, (Math.floor(id / GRID) + 0.5) * CELL)
    fn()
    g.restore()
  }
  // one leaf along +x from the origin
  const leaf = (x, y, a, len, w, h, s, l, { vein = 0.18, tip = 1, fold = 0.12 } = {}) => {
    g.save()
    g.translate(x, y)
    g.rotate(a)
    const path = () => {
      g.beginPath()
      g.moveTo(0, 0)
      g.bezierCurveTo(len * 0.25, -w, len * (0.6 + 0.15 * tip), -w * 0.9, len, 0)
      g.bezierCurveTo(len * (0.6 + 0.15 * tip), w * 0.9, len * 0.25, w, 0, 0)
    }
    const gr = g.createLinearGradient(0, -w, 0, w)
    gr.addColorStop(0, hsl(h, s, l * (1 + fold)))
    gr.addColorStop(0.49, hsl(h, s, l * (1 + fold * 0.3)))
    gr.addColorStop(0.51, hsl(h, s, l * (1 - fold)))
    gr.addColorStop(1, hsl(h, s, l * (1 - fold * 1.6)))
    path()
    g.fillStyle = gr
    g.fill()
    g.clip()
    g.strokeStyle = `hsla(${h - 8} ${s * 0.7}% ${Math.min(90, l * 1.7)}% / ${vein * 2})`
    g.lineWidth = Math.max(1, w * 0.07)
    g.beginPath(); g.moveTo(0, 0); g.lineTo(len, 0); g.stroke()
    g.lineWidth = Math.max(0.6, w * 0.035)
    for (let i = 1; i < 6; i++) for (const q of [-1, 1]) { g.beginPath(); g.moveTo(len * i / 6.5, 0); g.quadraticCurveTo(len * (i / 6.5 + 0.08), q * w * 0.4, len * (i / 6.5 + 0.17), q * w); g.stroke() }
    g.restore()
  }
  const stem = (x0, y0, x1, y1, w, col) => { g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + (r() - 0.5) * 20, (y0 + y1) / 2, x1, y1); g.stroke() }

  cell(CELLS.geraniumLeaf, () => {
    for (let i = 0; i < 24; i++) {   // round scalloped leaves with the dark ring
      const k = i / 24, a = r() * TAU, d = (1 - k * 0.75) * 84, x = Math.cos(a) * d, y = Math.sin(a) * d, R = 24 + r() * 17, l = 19 + k * 17 + r() * 5, h = 92 + r() * 18
      stem(0, 40, x, y, 2, hsl(88, 35, 30))
      g.save(); g.translate(x, y); g.rotate(r() * TAU)
      const blob = (q) => { g.beginPath(); for (let j = 0; j <= 48; j++) { const t = j / 48 * TAU, rr = R * q * (0.9 + 0.1 * Math.abs(Math.sin(t * 4.5))) * (1 - 0.35 * Math.exp(-((t - Math.PI) ** 2) * 9)); g.lineTo(Math.cos(t) * rr, Math.sin(t) * rr) } g.closePath() }
      const gr = g.createRadialGradient(0, 0, 0, 0, 0, R)
      gr.addColorStop(0, hsl(h, 42, l * 1.25)); gr.addColorStop(0.45, hsl(h - 14, 40, l * 0.78)); gr.addColorStop(0.66, hsl(h, 44, l * 1.05)); gr.addColorStop(1, hsl(h, 46, l * 1.18))
      g.fillStyle = 'rgba(8,16,4,.35)'; g.save(); g.translate(2, 4); blob(1.03); g.fill(); g.restore()
      g.fillStyle = gr; blob(1); g.fill(); blob(1); g.clip()
      g.strokeStyle = `hsla(${h} 40% ${l * 1.9}% / .35)`; g.lineWidth = 1.2
      for (let j = 0; j < 7; j++) { const t = j / 7 * TAU * 0.86 - 2.6 + Math.PI; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(t) * R, Math.sin(t) * R); g.stroke() }
      g.restore()
    }
  })
  cell(CELLS.umbel, () => {  // white base, tinted per plant
    for (let i = 0; i < 46; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * 84 * (1 - i / 90), x = Math.cos(a) * d, y = Math.sin(a) * d * 0.86, R = 15 + r() * 6, l = 62 + (i / 46) * 34
      for (let j = 0; j < 5; j++) {
        const t = j / 5 * TAU + i, px = x + Math.cos(t) * R * 0.62, py = y + Math.sin(t) * R * 0.62
        const gr = g.createRadialGradient(x, y, 0, x, y, R * 1.4); gr.addColorStop(0, hsl(350, 30, l * 0.55)); gr.addColorStop(0.35, hsl(0, 0, l * 0.92)); gr.addColorStop(1, hsl(0, 0, l))
        g.fillStyle = gr; g.beginPath(); g.ellipse(px, py, R * 0.62, R * 0.47, t, 0, TAU); g.fill()
      }
      g.fillStyle = hsl(48, 60, 70); g.beginPath(); g.arc(x, y, 2, 0, TAU); g.fill()
    }
  })
  cell(CELLS.bract, () => {
    for (let i = 0; i < 38; i++) {
      const a = r() * TAU, d = Math.sqrt(r()) * 92 * (1 - i / 80), x = Math.cos(a) * d, y = Math.sin(a) * d, l = 56 + (i / 38) * 34 + r() * 6, R = 20 + r() * 9, t0 = r() * TAU
      for (let j = 0; j < 3; j++) leaf(x, y, t0 + j * TAU / 3 + (r() - 0.5) * 0.3, R, R * 0.48, 0, 0, l * (0.9 + r() * 0.14), { vein: 0.16, fold: 0.16 })
      g.fillStyle = 'hsl(50 60% 88%)'
      for (let j = 0; j < 3; j++) { const t = t0 + j * TAU / 3; g.beginPath(); g.arc(x + Math.cos(t) * 5, y + Math.sin(t) * 5, 2.1, 0, TAU); g.fill() }
    }
  })
  cell(CELLS.bougLeaf, () => {
    for (let i = 0; i < 6; i++) stem(0, 110, (r() - 0.5) * 190, -40 - r() * 70, 2.5, hsl(35, 30, 24))
    for (let i = 0; i < 44; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 90; leaf(Math.cos(a) * d, Math.sin(a) * d, r() * TAU, 30 + r() * 16, 11 + r() * 5, 90 + r() * 22, 40, 17 + (i / 44) * 17 + r() * 4) }
  })
  cell(CELLS.olive, () => {
    for (let i = 0; i < 7; i++) {
      const a = -Math.PI / 2 + (i - 3) * 0.34 + (r() - 0.5) * 0.2, L = 105 + r() * 18, x1 = Math.cos(a) * L, y1 = 100 + Math.sin(a) * L * 1.9
      stem(0, 112, x1, y1, 2.2, hsl(40, 16, 34))
      for (let j = 1; j < 11; j++) for (const q of [-1, 1]) { const t = j / 11, px = x1 * t, py = 112 + (y1 - 112) * t; leaf(px, py, Math.atan2(y1 - 112, x1) + q * (0.65 + r() * 0.4), 27 + r() * 11, 4.4 + r() * 1.4, 78 + r() * 18, r() < 0.32 ? 9 : 19, r() < 0.32 ? 60 : 27 + r() * 15, { vein: 0.22 }) }
    }
  })
  const broad = (n, h, s, l0, l1, len, w) => { for (let i = 0; i < n; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 78 * (1 - i / n * 0.35); leaf(Math.cos(a) * d, Math.sin(a) * d, a + (r() - 0.5) * 1.6, len * (0.8 + r() * 0.4), w * (0.85 + r() * 0.3), h + r() * 14 - 7, s, l0 + (l1 - l0) * i / n + r() * 4, { fold: 0.15 }) } }
  cell(CELLS.lemonLeaf, () => { for (let i = 0; i < 5; i++) stem(0, 100, (r() - 0.5) * 150, -50 * r() - 30, 3, hsl(70, 25, 26)); broad(34, 98, 46, 15, 33, 50, 14) })
  cell(CELLS.lemonFruit, () => {
    broad(12, 98, 46, 16, 30, 50, 14)
    for (const [x, y, q, t] of [[-34, 6, 34, 0.5], [30, -24, 31, -0.4], [26, 50, 30, 0.2]]) {
      g.save(); g.translate(x, y); g.rotate(t); const gr = g.createRadialGradient(-q * 0.3, -q * 0.4, q * 0.1, 0, 0, q * 1.35); gr.addColorStop(0, '#fff08a'); gr.addColorStop(0.35, '#f7cf2c'); gr.addColorStop(0.8, '#d99a12'); gr.addColorStop(1, '#8e6410')
      g.fillStyle = gr; g.beginPath(); g.ellipse(0, 0, q * 0.84, q, 0, 0, TAU); g.fill(); g.beginPath(); g.ellipse(0, q * 0.96, q * 0.2, q * 0.16, 0, 0, TAU); g.fill(); g.restore()
    }
    for (let i = 0; i < 5; i++) leaf((r() - 0.5) * 90, -40 - r() * 30, r() * TAU, 48, 13, 98, 46, 34)
  })
  cell(CELLS.basil, () => broad(70, 104, 50, 17, 40, 30, 11))
  cell(CELLS.lavender, () => {
    for (let i = 0; i < 17; i++) {
      const x0 = (r() - 0.5) * 60, x1 = x0 * 2.6 + (r() - 0.5) * 34, y1 = -108 + r() * 56; stem(x0, 124, x1, y1, 1.8, hsl(92, 18, 40))
      for (let j = 0; j < 9; j++) { const t = 1 - j * 0.042, px = x0 + (x1 - x0) * t, py = 124 + (y1 - 124) * t; for (const q of [-1, 0, 1]) { g.fillStyle = hsl(262 + r() * 16, 38, 40 + r() * 26); g.beginPath(); g.ellipse(px + q * 4.2, py, 3.9, 5, q * 0.5, 0, TAU); g.fill() } }
    }
  })
  cell(CELLS.greyLeaf, () => { for (let i = 0; i < 90; i++) { const x = (r() - 0.5) * 130, a = -Math.PI / 2 + x * 0.006 + (r() - 0.5) * 0.7; leaf(x, 116 - r() * 60, a, 70 + r() * 66, 3.4, 96 + r() * 16, 16, 30 + r() * 24, { vein: 0.1 }) } })
  const palmate = (x, y, R, rot, h, l) => {
    g.save(); g.translate(x, y); g.rotate(rot)
    const p = () => { g.beginPath(); for (let j = 0; j <= 80; j++) { const t = j / 80 * TAU; const lobe = 0.62 + 0.38 * Math.abs(Math.cos(t * 2.5)) ** 0.7 + 0.045 * Math.sin(t * 30); const notch = 1 - 0.6 * Math.exp(-((t - Math.PI) ** 2) * 14); g.lineTo(Math.cos(t) * R * lobe * notch, Math.sin(t) * R * lobe * notch) } g.closePath() }
    g.fillStyle = 'rgba(10,14,4,.3)'; g.save(); g.translate(2, 4); p(); g.fill(); g.restore()
    const gr = g.createRadialGradient(0, 0, 2, 0, 0, R); gr.addColorStop(0, hsl(h, 44, l * 1.2)); gr.addColorStop(0.7, hsl(h, 46, l)); gr.addColorStop(1, hsl(h - 14, 48, l * 1.12)); g.fillStyle = gr; p(); g.fill()
    g.strokeStyle = `hsla(${h - 10} 40% ${l * 1.9}% / .5)`; g.lineWidth = 1.5; for (let j = -2; j <= 2; j++) { g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.cos(j * TAU / 5) * R * 0.9, Math.sin(j * TAU / 5) * R * 0.9); g.stroke() }
    g.restore()
  }
  cell(CELLS.vineLeaf, () => { stem(-110, 20, 110, -10, 4, hsl(28, 28, 26)); for (let i = 0; i < 19; i++) { const a = r() * TAU, d = Math.sqrt(r()) * 82; palmate(Math.cos(a) * d, Math.sin(a) * d, 32 + r() * 14, r() * TAU, 82 + r() * 20 - (r() < 0.2 ? 30 : 0), 20 + i * 0.9 + r() * 5) } })
  cell(CELLS.grapes, () => { stem(0, -120, 0, -60, 4, hsl(60, 25, 32)); for (let i = 0; i < 52; i++) { const k = i / 52, y = 100 - k * 170 + (r() - 0.5) * 16, w = 18 + k * 44, x = (r() - 0.5) * 2 * w, q = 13; const gr = g.createRadialGradient(x - 4, y - 5, 1, x, y, q); gr.addColorStop(0, '#d8b4d8'); gr.addColorStop(0.3, '#6d3f78'); gr.addColorStop(1, '#26122e'); g.fillStyle = gr; g.beginPath(); g.arc(x, y, q, 0, TAU); g.fill() } })
  cell(CELLS.grass, () => { for (let i = 0; i < 46; i++) { const x = (r() - 0.5) * 70, a = -Math.PI / 2 + x * 0.013 + (r() - 0.5) * 0.7; leaf(x, 124, a, 110 + r() * 110, 3.6, 62 + r() * 24, 30, 36 + r() * 26, { vein: 0.1 }) } })
  cell(CELLS.petals, () => { for (let i = 0; i < 34; i++) leaf((r() - 0.5) * 220, (r() - 0.5) * 220, r() * TAU, 13 + r() * 8, 6 + r() * 3, 0, 0, 62 + r() * 32) })

  // unpremultiplied RGBA with colour bled outward, so mipmaps never pick up dark fringes
  const img = g.getImageData(0, 0, S, S), d = img.data
  const back = document.createElement('canvas')
  back.width = back.height = S
  const b = back.getContext('2d', { willReadFrequently: true })
  for (const q of [40, 18, 8, 3, 0]) { b.filter = q ? `blur(${q}px)` : 'none'; for (let k = 0; k < (q ? 5 : 1); k++) b.drawImage(cv, 0, 0) }
  const bd = b.getImageData(0, 0, S, S).data, out = new Uint8Array(S * S * 4)
  for (let i = 0; i < out.length; i += 4) { out[i] = bd[i]; out[i + 1] = bd[i + 1]; out[i + 2] = bd[i + 2]; out[i + 3] = d[i + 3] }
  const tex = new THREE.DataTexture(out, S, S, THREE.RGBAFormat)
  Object.assign(tex, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, needsUpdate: true })
  return tex
}

// ---------- material ----------
const WIND = /* glsl */ `
vec3 windAt(vec3 p, float t) {
  float gust = 0.55 + 0.45 * sin(t * 0.37 + p.x * 0.09 - p.z * 0.07);
  return vec3(sin(t * 1.7 + p.x * 0.8 + p.z * 0.6), 0.25 * sin(t * 2.9 + p.z * 1.9), cos(t * 1.3 + p.x * 0.5 - p.z * 0.9)) * gust;
}
`

function cardMaterial(atlas, uTime) {
  const m = new THREE.MeshStandardMaterial({ map: atlas, alphaTest: 0.42, side: THREE.DoubleSide, roughness: 0.62, envMapIntensity: 0.4 })
  m.alphaToCoverage = true
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = uTime
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 aLight; attribute vec4 aCard; uniform float uTime; varying vec3 vLit; varying float vTip;\n${WIND}`)
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = (vec2(mod(aCard.x, ${GRID}.0), floor(aCard.x / ${GRID}.0)) + vec2(uv.x, 1.0 - uv.y)) / ${GRID}.0;`)
      // shade as a rounded bush, not as flat cards: normals lean away from the clump centre
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nobjectNormal = normalize(mix(objectNormal, vec3(position.x * 1.3, position.y * 1.1, 0.55), 0.55));`)
      .replace('#include <project_vertex>', `
        vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
        mvPosition.xyz += windAt(mvPosition.xyz, uTime) * aCard.y * (0.3 + uv.y);
        mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;`)
      .replace('#include <fog_vertex>', `#include <fog_vertex>\nvLit = aLight; vTip = aCard.z;`)
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLit; varying float vTip;')
      .replace('#include <normal_fragment_begin>', `#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n normal *= faceDirection; nonPerturbedNormal = normal;\n#endif`)
      .replace('#include <lights_fragment_maps>', `
        irradiance += vLit * PI * (0.72 + 0.38 * dot(normal, normalize((viewMatrix * vec4(0.1, 0.9, -0.4, 0.0)).xyz)));
        radiance += vLit * vec3(0.4, 0.45, 0.55);`) // waxy sheen, without sampling the sky for every overlapping leaf
      // light through the leaf: sun behind, viewer in front
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        { vec3 L = directionalLights[0].direction; float through = clamp(-dot(normal, L), 0.0, 1.0) * 0.55 + pow(clamp(dot(-geometryViewDir, L), 0.0, 1.0), 5.0) * 0.7;
          float sh = 1.0;
          #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
            sh = receiveShadow ? getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowIntensity, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]) : 1.0;
          #endif
          reflectedLight.directDiffuse += directionalLights[0].color * sh * through * diffuseColor.rgb * vec3(1.05, 1.0, 0.55) * vTip * RECIPROCAL_PI; }
        #endif`)
  }
  m.customProgramCacheKey = () => 'cyc-card'
  return m
}

function cardDepthMaterial(atlas) {
  const m = new THREE.MeshDepthMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide })
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCard;')
      .replace('#include <uv_vertex>', `#include <uv_vertex>\nvMapUv = (vec2(mod(aCard.x, ${GRID}.0), floor(aCard.x / ${GRID}.0)) + vec2(uv.x, 1.0 - uv.y)) / ${GRID}.0;`)
  }
  return m
}

// a card bent across its width and drooping at the tip; origin at the bottom centre
function cardGeometry() {
  const g = new THREE.PlaneGeometry(1, 1, 2, 2)
  const p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) + 0.5
    p.setXYZ(i, x, y - 0.5, -0.36 * x * x - 0.16 * y * y)
  }
  g.computeVertexNormals()
  return g
}

// ---------- planting ----------
export function createFoliage({ anchors, sampleLight, woodMaterial, stoneMaterial, uTime, lightScale }) {
  const atlas = paintAtlas()
  const mat = cardMaterial(atlas, uTime), depth = cardDepthMaterial(atlas)
  const geo = cardGeometry()
  const r = rng(4242)
  const chunks = new Map(), bark = [], fleshy = []
  const o = new THREE.Object3D(), v = new THREE.Vector3(), up = new THREE.Vector3(0, 1, 0), col = new THREE.Color()

  // pos, outward direction, size, atlas cell, tint, light, sway, translucency
  const card = (p, dir, size, cell, tint, light, sway = 0.02, tip = 1, roll = r() * TAU) => {
    const key = p.z < -21 ? 'cove' : p.x > 6 ? 'terrace' : p.x < -6.9 ? 'alley' : p.z < 2 ? 'plaza' : 'street'
    if (!chunks.has(key)) chunks.set(key, [])
    o.position.copy(p)
    o.up.copy(up)
    o.lookAt(v.copy(p).add(dir))
    o.rotateZ(roll)
    o.scale.setScalar(size)
    o.updateMatrix()
    chunks.get(key).push({ m: o.matrix.clone(), c: col.set(tint).multiplyScalar(0.86 + r() * 0.28).clone(), l: light.clone(), a: [cell, sway, tip] })
  }
  const dirIn = (y0 = -1, y1 = 1) => { const a = r() * TAU, y = y0 + (y1 - y0) * r(), q = Math.sqrt(Math.max(0, 1 - y * y)); return new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q) }
  const P = (x, y, z) => new THREE.Vector3(x, y, z)
  const occl = (L, k) => L.clone().multiplyScalar(k)

  // tapering branch; gnarl twists ridges around it, texture grain follows its length
  function stemGeo(points, r0, r1, light, tint, list = bark, seg = 6, gnarl = 0) {
    const curve = new THREE.CatmullRomCurve3(points), n = Math.max(4, points.length * (gnarl ? 7 : 4)), g = new THREE.TubeGeometry(curve, n, 1, seg, false), len = curve.getLength()
    const pos = g.attributes.position, uv = g.attributes.uv, cnt = pos.count, L = new Uint8Array(cnt * 4), C = new Float32Array(cnt * 3)
    const c = new THREE.Color(tint), e = [light.r, light.g, light.b].map((x) => Math.round(Math.sqrt(Math.min(1, x / lightScale)) * 255)), ph = r() * 6
    for (let i = 0; i <= n; i++) {
      const t = i / n, q = curve.getPointAt(t), rad = r0 + (r1 - r0) * t ** 0.8
      for (let j = 0; j <= seg; j++) {
        const k = i * (seg + 1) + j, a = j / seg * TAU
        const bump = 1 + gnarl * (0.5 * Math.sin(a * 3 + t * 5 + ph) + 0.35 * Math.sin(a * 5 - t * 9 + ph * 2) + 0.4 * Math.sin(t * 17 + ph + a)), shade = 0.8 + 0.25 * bump
        v.fromBufferAttribute(pos, k).sub(q).multiplyScalar(rad * bump).add(q)
        pos.setXYZ(k, v.x, v.y, v.z)
        uv.setXY(k, j / seg * Math.max(0.12, TAU * r0), t * len)
        L.set([...e, 255], k * 4)
        C.set([c.r * shade, c.g * shade, c.b * shade], k * 3)
      }
    }
    if (gnarl) g.computeVertexNormals()
    g.setAttribute('_light', new THREE.BufferAttribute(L, 4, true))
    g.setAttribute('color', new THREE.BufferAttribute(C, 3))
    list.push(g)
  }

  // leaves over the shell of an ellipsoid, darker toward the middle
  function clump(c, rx, ry, n, size, cell, tint, L, { sway = 0.012, tip = 1, y0 = -0.35 } = {}) {
    for (let i = 0; i < n; i++) {
      const d = dirIn(y0, 1), k = 0.45 + 0.6 * Math.sqrt(r())
      card(P(c.x + d.x * rx * k, c.y + d.y * ry * k, c.z + d.z * rx * k), d.setY(d.y * 0.8 + 0.25).normalize(), size * (0.75 + r() * 0.5), cell, tint, occl(L, 0.45 + 0.62 * k), sway * (0.4 + k), tip)
    }
  }

  const REDS = ['#e0182a', '#d9224a', '#f04a3a', '#f07a9a', '#f4e4e6']
  const plant = {
    geranium(p, s, L) {
      clump(P(p.x, p.y + 0.14 * s, p.z), 0.27 * s, 0.24 * s, 24, 0.24 * s, CELLS.geraniumLeaf, '#ffffff', L)
      const tint = REDS[Math.floor(r() * REDS.length * 0.999)]
      for (let i = 0; i < 12; i++) { const d = dirIn(0.15, 1); card(P(p.x + d.x * 0.29 * s, p.y + 0.2 * s + d.y * 0.27 * s, p.z + d.z * 0.29 * s), d, (0.11 + r() * 0.06) * s, CELLS.umbel, tint, occl(L, 1.1), 0.02, 0.8) }
    },
    basil(p, s, L) { clump(P(p.x, p.y + 0.15 * s, p.z), 0.23 * s, 0.22 * s, 34, 0.17 * s, CELLS.basil, '#ffffff', L, { sway: 0.006 }) },
    lavender(p, s, L) {
      for (let i = 0; i < 13; i++) { const a = r() * TAU, q = r() * 0.13 * s; const d = P(Math.cos(a), 0.12, Math.sin(a)); card(P(p.x + d.x * q, p.y + 0.15 * s, p.z + d.z * q), d, 0.36 * s, CELLS.greyLeaf, '#ffffff', L, 0.012, 0.8, 0) }
      for (let i = 0; i < 12; i++) { const a = r() * TAU, q = r() * 0.12 * s; const d = P(Math.cos(a), 0.05, Math.sin(a)); card(P(p.x + d.x * q, p.y + 0.29 * s, p.z + d.z * q), d, (0.48 + r() * 0.12) * s, CELLS.lavender, '#ffffff', occl(L, 1.1), 0.035, 0.8, (r() - 0.5) * 0.3) }
    },
    lemon(p, s, L) {
      const h = 0.62 * s, top = P(p.x + (r() - 0.5) * 0.08, p.y + h, p.z + (r() - 0.5) * 0.08)
      stemGeo([p.clone(), P(p.x + 0.03, p.y + h * 0.5, p.z - 0.02), top, P(top.x, top.y + 0.3 * s, top.z)], 0.026 * s, 0.012 * s, L, '#8a7a60')
      for (let i = 0; i < 5; i++) { const d = dirIn(0.1, 0.8); stemGeo([top.clone(), top.clone().addScaledVector(d, 0.18 * s), top.clone().addScaledVector(d, 0.36 * s).add(P(0, 0.08 * s, 0))], 0.012 * s, 0.005 * s, L, '#7c7a50') }
      const c = P(top.x, top.y + 0.24 * s, top.z)
      clump(c, 0.4 * s, 0.38 * s, 64, 0.27 * s, CELLS.lemonLeaf, '#ffffff', L, { y0: -0.8, sway: 0.015 })
      for (let i = 0; i < 9; i++) { const d = dirIn(-0.6, 0.5); card(P(c.x + d.x * 0.4 * s, c.y + d.y * 0.36 * s, c.z + d.z * 0.4 * s), d, 0.25 * s, CELLS.lemonFruit, '#ffffff', L, 0.012, 0.5, (r() - 0.5) * 0.5) }
    },
    agave(p, s, L) {
      const N = 26
      for (let i = 0; i < N; i++) fleshy.push(agaveLeaf(p, i * 2.39996, 0.16 + 1.16 * Math.sqrt(i / N), (0.62 - 0.22 * (1 - i / N)) * s, L, r))
    },
    olive(p, s, L) {
      const fork = P(p.x + 0.14, p.y + 0.92, p.z - 0.06), dark = '#6b6152', D = occl(L, 0.8)
      stemGeo([P(p.x - 0.1, p.y - 0.14, p.z + 0.02), P(p.x - 0.02, p.y + 0.12, p.z + 0.02), P(p.x + 0.13, p.y + 0.5, p.z + 0.06), fork, P(fork.x + 0.02, fork.y + 0.12, fork.z)], 0.27, 0.15, D, dark, bark, 22, 0.2)
      stemGeo([P(p.x + 0.16, p.y - 0.14, p.z + 0.1), P(p.x + 0.05, p.y + 0.22, p.z + 0.09), P(p.x - 0.02, p.y + 0.55, p.z - 0.03), fork.clone().add(P(-0.1, 0.05, 0.05))], 0.17, 0.1, D, '#5f564a', bark, 16, 0.22)
      for (let i = 0; i < 9; i++) {
        const a = i / 9 * TAU + r() * 0.5, reach = 0.7 + r() * 0.55, tip = P(fork.x + Math.cos(a) * reach, fork.y + 0.7 + r() * 0.7, fork.z + Math.sin(a) * reach), mid = fork.clone().lerp(tip, 0.5).add(P((r() - 0.5) * 0.3, 0.06 + r() * 0.16, (r() - 0.5) * 0.3))
        stemGeo([fork.clone().add(P(0, -0.06, 0)), fork.clone().lerp(mid, 0.5).add(P((r() - 0.5) * 0.12, 0.04, (r() - 0.5) * 0.12)), mid, tip], 0.075, 0.014, D, dark, bark, 9, 0.12)
        for (let j = 0; j < 6; j++) { const d = dirIn(-0.1, 0.9), q = mid.clone().lerp(tip, r()); stemGeo([q, q.clone().addScaledVector(d, 0.28 + r() * 0.2)], 0.013, 0.004, L, '#7d7462', bark, 4) }
        clump(tip, 0.56, 0.42, 64, 0.34, CELLS.olive, '#ffffff', L, { y0: -0.8, sway: 0.026 })
        clump(mid.clone().add(P(0, 0.3, 0)), 0.46, 0.32, 22, 0.32, CELLS.olive, '#ffffff', occl(L, 0.7), { y0: -0.4, sway: 0.02 })
      }
      for (let i = 0; i < 9; i++) { const a = i / 9 * TAU + r() * 0.4, q = P(p.x + Math.cos(a) * 0.52, p.y + 0.02, p.z + Math.sin(a) * 0.52); if (i % 3) plant.lavender(q, 0.55 + r() * 0.2, L); else plant.geranium(q, 0.62, L) }
    },
    vine(p, s, L) { canopy(p.x - 0.7, p.y + 0.02, p.z, 1.3, 1.9, 130, L, 0); trail([P(-2.72, 3.2, 18.6), P(-2.85, 4.4, 18.65), P(-2.95, 5.4, 18.5), P(-3.2, 5.45, 17)], L, 50) },
    pergola(p, s, L) {
      canopy(p.x + 0.9, p.y + 0.06, p.z - 0.2, 1.9, 1.5, 230, L, 13)
      trail([P(13.0, 0.05, 2.25), P(12.98, 1.2, 2.2), P(12.9, 2.4, 2.1), P(12.4, 2.75, 1.5), P(11.2, 2.78, 0.9)], L, 60, 0.035)
    }
  }
  function canopy(cx, cy, cz, rx, rz, n, L, grapes) {
    for (let i = 0; i < n; i++) {
      const a = r() * TAU, q = Math.sqrt(r()), x = cx + Math.cos(a) * rx * q, z = cz + Math.sin(a) * rz * q, d = dirIn(0.25, 1)
      card(P(x, cy + (r() - 0.35) * 0.16, z), d, 0.34 + r() * 0.16, CELLS.vineLeaf, '#ffffff', occl(L, 0.9 + d.y * 0.5), 0.014, 1.25)
      if (r() < 0.3) card(P(x, cy - 0.12 - r() * 0.22, z), dirIn(-0.4, 0.1), 0.26 + r() * 0.1, CELLS.vineLeaf, '#ffffff', L, 0.03, 1.25)
    }
    for (let i = 0; i < grapes; i++) card(P(cx + (r() - 0.5) * rx * 1.6, cy - 0.2, cz + (r() - 0.5) * rz * 1.5), dirIn(-0.05, 0.05), 0.24, CELLS.grapes, '#ffffff', L, 0.008, 0.5, 0)
  }
  function trail(points, L, n, rad = 0.028) {
    stemGeo(points, rad, rad * 0.45, L, '#5f4a34', bark, 6)
    const c = new THREE.CatmullRomCurve3(points)
    for (let i = 0; i < n; i++) { const q = c.getPointAt(0.12 + 0.88 * r()), d = dirIn(-0.2, 0.8); card(q.addScaledVector(d, 0.1 + r() * 0.12), d, 0.26 + r() * 0.12, CELLS.vineLeaf, '#ffffff', L, 0.02, 1.2) }
  }

  // bougainvillea: a woody trunk fanning over a wall. n = wall normal, path in wall space
  function bougainvillea({ foot, spine, normal, tint, density = 1, spread = 0.75 }) {
    const L0 = sampleLight(foot.x + normal.x * 0.2, foot.y + 1.2, foot.z + normal.z * 0.2, 1.2)
    const side = new THREE.Vector3().crossVectors(up, normal), path = [foot, ...spine]
    // three or four thin stems plaited up the wall
    for (let k = 0; k < 4; k++) {
      const ph = r() * 6, pts = []
      const c = new THREE.CatmullRomCurve3(path)
      for (let i = 0; i <= 9; i++) { const t = i / 9, w = 0.03 + t * (0.05 + k * 0.045); pts.push(c.getPointAt(t).addScaledVector(side, Math.sin(t * 11 + ph) * (w + 0.02) + (k - 1.5) * 0.022 * (1 + t * 3)).addScaledVector(normal, 0.045 + 0.02 * Math.sin(t * 7 + ph * 2))) }
      stemGeo(pts, 0.032 - k * 0.005, 0.007, L0, k % 2 ? '#4f4437' : '#61523f', bark, 9, 0.16)
    }
    const curve = new THREE.CatmullRomCurve3(path), len = curve.getLength()
    const n = Math.round(len * 78 * density), patch = r() * 40
    for (let i = 0; i < n; i++) {
      // one continuous cascade: thin at the bottom, billowing at the top, hanging away from the wall
      const t = 0.26 + 0.74 * Math.pow(r(), 0.72), grow = Math.sin(Math.min(1, (t - 0.2) * 1.45) * Math.PI * 0.6), w = spread * grow
      const q = curve.getPointAt(Math.min(1, t)), a = (r() + r() - 1) * w, h = (r() + r() - 1) * w * 0.7 - r() * r() * w * 0.5, depth = Math.sqrt(r()), out = 0.05 + depth * 0.42 * grow * (1 - Math.abs(a) / (w + 0.01) * 0.6)
      const c = q.addScaledVector(side, a).add(P(0, h, 0)).addScaledVector(normal, out)
      const blob = Math.sin(c.y * 3.1 + patch) * 0.5 + Math.sin((c.x + c.z) * 4.3 + c.y * 1.7 + patch * 2) * 0.5
      const bloom = depth > 0.45 && r() < 0.55 + blob * 0.42
      const d = dirIn(-0.45, 0.8).addScaledVector(normal, 0.9).normalize(), L = sampleLight(c.x + normal.x * 0.2, c.y, c.z + normal.z * 0.2, 1.4)
      card(c, d, bloom ? 0.2 + r() * 0.1 : 0.24 + r() * 0.12, bloom ? CELLS.bract : CELLS.bougLeaf, bloom ? tint : '#ffffff', occl(L, 0.45 + 0.65 * depth), 0.012 + 0.02 * depth, bloom ? 1.4 : 1)
    }
    // long whips that escape the mass and nod in the wind
    for (let i = 0; i < 7 * density; i++) {
      const q = curve.getPointAt(0.55 + 0.45 * r()).addScaledVector(side, (r() - 0.5) * spread * 1.5).addScaledVector(normal, 0.25), drop = 0.35 + r() * 0.5, L = sampleLight(q.x, q.y, q.z, 1.4), lean = (r() - 0.5) * 0.5
      stemGeo([q, q.clone().add(P(side.x * lean * 0.4, 0.12, side.z * lean * 0.4)).addScaledVector(normal, 0.16), q.clone().add(P(side.x * lean, -drop, side.z * lean)).addScaledVector(normal, 0.3)], 0.007, 0.003, L, '#5d6b3a', bark, 4)
      for (let j = 0; j < 5; j++) { const t = j / 4; card(q.clone().add(P(side.x * lean * t, 0.1 - (drop + 0.1) * t * t, side.z * lean * t)).addScaledVector(normal, 0.1 + 0.2 * t), dirIn(-0.3, 0.3).addScaledVector(normal, 0.8).normalize(), 0.2 - j * 0.012, j > 1 ? CELLS.bract : CELLS.bougLeaf, j > 1 ? tint : '#ffffff', L, 0.03 + j * 0.008, 1.4) }
    }
    // fallen petals under the plant
    for (let i = 0; i < 9 * density; i++) card(P(foot.x + normal.x * (0.25 + r() * 1.3) + side.x * (r() - 0.5) * 2.4, foot.y + 0.022 + r() * 0.006, foot.z + normal.z * (0.25 + r() * 1.3) + side.z * (r() - 0.5) * 2.4), P(0, 1, 0.001), 0.5 + r() * 0.35, CELLS.petals, tint, L0, 0, 0.2)
  }

  for (const [kind, p, s] of anchors) if (plant[kind]) plant[kind](P(...p), s, sampleLight(p[0], p[1] - 0.12, p[2], 0.55))

  const E = P(1, 0, 0), W = P(-1, 0, 0), N = P(0, 0, -1), MAG = '#e0207e', PUR = '#b52ec4', COR = '#f0543c', WHI = '#f6eef0'
  bougainvillea({ foot: P(-2.66, 0, 24.75), spine: [P(-2.68, 1.6, 24.85), P(-2.68, 3.0, 24.7), P(-2.68, 4.4, 24.3), P(-2.68, 5.4, 23.2)], normal: E, tint: MAG, density: 1.25 })
  bougainvillea({ foot: P(2.66, 0, 12.25), spine: [P(2.68, 1.7, 12.2), P(2.68, 3.1, 12.3), P(2.6, 4.1, 12.6), P(2.68, 4.7, 14.0)], normal: W, tint: COR, density: 1.1, spread: 0.65 })
  bougainvillea({ foot: P(-2.66, 0, 4.4), spine: [P(-2.68, 1.6, 4.3), P(-2.68, 3.0, 4.0), P(-2.4, 4.4, 4.05), P(-0.9, 5.05, 4.05)], normal: P(0.7, 0, 0.7), tint: MAG, density: 1.35 })
  bougainvillea({ foot: P(-6.45, 0, 0.75), spine: [P(-6.46, 1.6, 0.7), P(-6.46, 2.9, 0.62), P(-6.46, 4.3, 0.4), P(-6.46, 5.6, -0.6)], normal: E, tint: PUR, density: 1.15, spread: 0.62 })
  bougainvillea({ foot: P(7.45, 0, -0.45), spine: [P(7.46, 1.5, -0.3), P(7.46, 2.8, 0.1), P(7.46, 3.9, 0.2), P(7.46, 4.9, 1.2)], normal: E, tint: MAG, density: 1.1, spread: 0.6 })
  bougainvillea({ foot: P(-11.15, 0, -12.6), spine: [P(-11.16, 1.5, -12.5), P(-11.16, 2.7, -13.1), P(-11.16, 3.7, -14.2), P(-11.16, 4.6, -15.6)], normal: E, tint: MAG, density: 1.1 })
  bougainvillea({ foot: P(-2.62, 0, 33.85), spine: [P(-2.64, 1.8, 33.8), P(-2.64, 3.4, 33.4), P(-2.64, 4.6, 32.4)], normal: E, tint: WHI, density: 1.0, spread: 0.6 })
  bougainvillea({ foot: P(2.66, 0, -8.75), spine: [P(2.68, 1.6, -8.7), P(2.68, 3.2, -8.8), P(2.68, 4.6, -9.6)], normal: W, tint: PUR, density: 1.0, spread: 0.6 })

  // salt grass at the foot of the cliff and between the boulders
  const tuft = (x, y, z, s) => { const L = sampleLight(x, y, z, 2.5); for (let i = 0; i < 6; i++) { const a = r() * TAU; card(P(x + Math.cos(a) * 0.1 * s, y + 0.22 * s, z + Math.sin(a) * 0.1 * s), P(Math.cos(a), 0.15, Math.sin(a)), (0.5 + r() * 0.2) * s, CELLS.grass, '#e9dfb4', L, 0.03, 0.9, (r() - 0.5) * 0.3) } }
  for (let i = 0; i < 26; i++) { const west = r() < 0.6, x = west ? -26 + r() * 13 : -5.5 + r() * 7; tuft(x, -7.26, -22.6 - r() * 1.6, 0.7 + r() * 0.7) }
  for (let i = 0; i < 8; i++) tuft(-25.5 + r() * 2.5, -7.3, -25 - r() * 8, 0.6 + r() * 0.6)

  // ---------- assemble ----------
  const group = new THREE.Group()
  for (const [key, list] of chunks) {
    const m = new THREE.InstancedMesh(geo.clone(), mat, list.length)
    const L = new Float32Array(list.length * 3), A = new Float32Array(list.length * 4)
    list.forEach((e, i) => { m.setMatrixAt(i, e.m); m.setColorAt(i, e.c); L.set([e.l.r, e.l.g, e.l.b], i * 3); A.set([...e.a, 0], i * 4) })
    m.geometry.setAttribute('aLight', new THREE.InstancedBufferAttribute(L, 3))
    m.geometry.setAttribute('aCard', new THREE.InstancedBufferAttribute(A, 4))
    m.customDepthMaterial = depth
    m.castShadow = m.receiveShadow = true
    m.name = `foliage-${key}`
    m.computeBoundingSphere()
    m.boundingSphere.radius += 0.6
    group.add(m)
  }
  const solid = (list, material) => {
    if (!list.length) return
    const g = mergeGeometries(list)
    list.forEach((q) => q.dispose())
    const m = new THREE.Mesh(g, material)
    m.castShadow = m.receiveShadow = true
    group.add(m)
  }
  solid(bark, woodMaterial)
  solid(fleshy, stoneMaterial)
  return { group, cards: [...chunks.values()].reduce((n, l) => n + l.length, 0), dispose() { atlas.dispose(); depth.dispose(); geo.dispose() } }

  // thick channelled leaf with a pale margin and a dark spine
  function agaveLeaf(p, yaw, lift, len, L, rand) {
    const nu = 9, nv = 6, pos = [], c = [], uv = [], idx = [], l = [], q = new THREE.Vector3()
    const enc = [L.r, L.g, L.b].map((x) => Math.round(Math.sqrt(Math.min(1, x / lightScale)) * 255)), blue = rand() * 0.05
    for (let i = 0; i <= nu; i++) {
      const t = i / nu, w = 0.062 * len / 0.5 * (0.55 + 1.5 * t * (1 - t) * 1.7) * (1 - t ** 6), bend = lift + 0.22 * t * t * (1.4 - lift)
      const y = Math.sin(bend) * len * t, x = Math.cos(bend) * len * t
      for (let j = 0; j <= nv; j++) {
        const a = j / nv * TAU, cx = Math.cos(a) * w, cy = Math.sin(a) * w * 0.26 + (Math.abs(cx) / w || 0) ** 2 * w * 0.5
        q.set(x - Math.sin(bend) * cy, y + Math.cos(bend) * cy + 0.02, cx).applyAxisAngle(up, yaw).add(p)
        pos.push(q.x, q.y, q.z)
        const edge = Math.abs(Math.cos(a)) > 0.92 ? 1 : 0, base = 0.55 + 0.45 * t
        const rgb = t > 0.985 ? [0.05, 0.03, 0.02] : edge ? [0.42, 0.42, 0.2] : [0.10 * base + blue * 0.3, 0.19 * base, 0.145 * base + blue]
        c.push(...rgb); uv.push(j / nv * 0.2, t * 0.5); l.push(...enc.map((e) => Math.round(e * (0.6 + 0.4 * t))), 255)
      }
    }
    for (let i = 0; i < nu; i++) for (let j = 0; j < nv; j++) { const a = i * (nv + 1) + j, b = a + nv + 1; idx.push(a, a + 1, b, b, a + 1, b + 1) }
    const g = new THREE.BufferGeometry()
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
    g.setAttribute('_light', new THREE.BufferAttribute(new Uint8Array(l), 4, true)); g.setIndex(idx); g.computeVertexNormals()
    return g
  }
}

// ---------- laundry ----------
export function createLaundry({ anchors, sampleLight, weave, uTime }) {
  const S = 512, cv = document.createElement('canvas')
  cv.width = S * 2; cv.height = S
  const g = cv.getContext('2d')
  // four garments side by side: sheet, striped towel, shirt, embroidered cloth
  const cell = (i, fn) => { g.save(); g.translate(i * S / 2, 0); fn(S / 2, S); g.restore() }
  cell(0, (w, h) => { g.fillStyle = '#f4f0e6'; g.fillRect(6, 0, w - 12, h - 6); g.fillStyle = 'rgba(120,140,170,.35)'; g.fillRect(6, h - 40, w - 12, 6); g.fillRect(6, h - 28, w - 12, 2) })
  cell(1, (w, h) => { g.fillStyle = '#efe9da'; g.fillRect(10, 0, w - 20, h - 26); g.fillStyle = '#2c69a6'; for (const y of [40, 58, 66, 380, 398, 406]) g.fillRect(10, y, w - 20, y % 4 ? 5 : 13); g.fillStyle = '#e6dcc6'; for (let x = 12; x < w - 12; x += 7) g.fillRect(x, h - 28, 4, 22) })
  cell(2, (w, h) => {
    g.fillStyle = '#7fa9cf'; g.beginPath(); g.moveTo(w * 0.24, h - 40); g.lineTo(w * 0.76, h - 40); g.lineTo(w * 0.77, 160); g.lineTo(w * 0.93, 262); g.lineTo(w * 0.995, 226); g.lineTo(w * 0.8, 40); g.lineTo(w * 0.62, 4); g.quadraticCurveTo(w / 2, 30, w * 0.38, 4); g.lineTo(w * 0.2, 40); g.lineTo(w * 0.005, 226); g.lineTo(w * 0.07, 262); g.lineTo(w * 0.23, 160); g.closePath(); g.fill()
    g.strokeStyle = 'rgba(30,60,100,.45)'; g.lineWidth = 2; g.beginPath(); g.moveTo(w / 2, 24); g.lineTo(w / 2, h - 42); g.stroke(); g.fillStyle = '#f4f0e6'; for (let y = 60; y < h - 60; y += 56) { g.beginPath(); g.arc(w / 2 + 5, y, 3.4, 0, 7); g.fill() }
  })
  cell(3, (w, h) => { g.fillStyle = '#f1e2d0'; g.fillRect(8, 0, w - 16, h - 60); g.strokeStyle = '#b8413a'; g.lineWidth = 3; for (let y = h - 130; y < h - 74; y += 14) { g.beginPath(); for (let x = 8; x < w - 8; x += 10) g.lineTo(x, y + ((x / 10 | 0) % 2 ? 7 : 0)); g.stroke() } })
  const map = new THREE.CanvasTexture(cv)
  map.colorSpace = THREE.SRGBColorSpace
  map.anisotropy = 8
  const pos = [], uv = [], hang = [], lit = [], idx = [], rand = rng(9)
  const line = (x, y) => y + 0.12 - 0.18 * (1 - (x / 2.75) ** 2)
  for (const [kind, p] of anchors) {
    if (kind !== 'laundry') continue
    const L = sampleLight(p[0] + 2.4, p[1], p[2], 2.2)
    let x = -2.05 + rand() * 0.2
    while (x < 2.0) {
      const k = Math.floor(rand() * 4), w = [1.0, 0.56, 0.74, 0.62][k], h = [1.0, 0.9, 0.78, 0.6][k]
      if (x + w > 2.25) break
      const nx = 10, ny = 10, b = pos.length / 3, phase = rand() * 6
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) {
        const u = i / nx, t = j / ny
        pos.push(x + u * w, line(x + u * w, p[1]) - t * h, p[2] + Math.sin(u * Math.PI * 3 + phase) * 0.028 * (0.25 + t))
        uv.push((k + u) / 4, 1 - t); hang.push(t * h, phase, u); lit.push(L.r, L.g, L.b)
        if (i < nx && j < ny) { const a = b + j * (nx + 1) + i; idx.push(a, a + nx + 1, a + 1, a + 1, a + nx + 1, a + nx + 2) }
      }
      x += w + 0.08 + rand() * 0.16
    }
  }
  const geo = new THREE.BufferGeometry()
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  geo.setAttribute('aHang', new THREE.Float32BufferAttribute(hang, 3)); geo.setAttribute('aLight', new THREE.Float32BufferAttribute(lit, 3)); geo.setIndex(idx); geo.computeVertexNormals()
  const mat = new THREE.MeshStandardMaterial({ map, normalMap: weave, normalScale: new THREE.Vector2(0.4, 0.4), alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.95 })
  mat.onBeforeCompile = (s) => {
    s.uniforms.uTime = uTime
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 aHang, aLight; uniform float uTime; varying vec3 vLit;')
      .replace('#include <uv_vertex>', '#include <uv_vertex>\nvNormalMapUv = uv * vec2(8.0, 4.0); vLit = aLight;')
      .replace('#include <beginnormal_vertex>', `
        float sw = aHang.x, ph = aHang.y, gust = 0.6 + 0.4 * sin(uTime * 0.41 + ph);
        float w1 = uTime * 2.1 - sw * 3.4 + ph + aHang.z * 2.2, w2 = uTime * 3.7 - sw * 6.0 + aHang.z * 5.0 + ph * 2.0;
        float push = (sin(uTime * 0.9 + ph * 0.3) * 0.16 + 0.10) * sw * gust + (sin(w1) * 0.055 + sin(w2) * 0.018) * sw * gust;
        float dy = (cos(w1) * -3.4 * 0.055 + cos(w2) * -6.0 * 0.018) * sw * gust, dx = (cos(w1) * 2.2 * 0.055 + cos(w2) * 5.0 * 0.018) * sw * gust * 1.4;
        vec3 objectNormal = normalize(normal + vec3(-dx, dy, 0.0) * sign(normal.z));`)
      .replace('#include <begin_vertex>', 'vec3 transformed = position; transformed.z += push; transformed.y += push * push * 0.45;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLit;')
      .replace('#include <lights_fragment_maps>', 'irradiance += vLit * PI * (0.85 + 0.3 * normal.y);')
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
          reflectedLight.directDiffuse += directionalLights[0].color * clamp(-dot(normal, directionalLights[0].direction), 0.0, 1.0) * diffuseColor.rgb * RECIPROCAL_PI * 0.26;
        #endif`)
  }
  const mesh = new THREE.Mesh(geo, mat)
  mesh.frustumCulled = false
  mesh.castShadow = mesh.receiveShadow = true
  return { mesh, dispose() { map.dispose() } }
}
