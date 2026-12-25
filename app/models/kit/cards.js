import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'

// Plants built from bent leaf-cluster cards that share one painted atlas: a whole forest or garden
// is a handful of instanced draw calls. Cards take their ambient light from the Blender bake
// (sampled where they stand) and glow when the low sun is behind them.

export function rng(seed) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6D2B79F5) | 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}
export const TAU = Math.PI * 2
export const hsl = (h, s, l, a = 1) => `hsl(${h} ${s}% ${l}% / ${a})`

// ---------- atlas ----------
// cells: { name: { at: [col, row], span: [cols, rows], paint(pen, w, h) } }; the origin is the cell centre
function paintAtlas(cells, grid, cell, seed) {
  const S = cell * grid, cv = document.createElement('canvas')
  cv.width = cv.height = S
  const g = cv.getContext('2d', { willReadFrequently: true }), r = rng(seed)
  const pen = {
    g, r,
    // one leaf along +x from the origin
    leaf(x, y, a, len, w, h, s, l, { vein = 0.18, tip = 1, fold = 0.12, veins = 5 } = {}) {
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
      g.strokeStyle = hsl(h - 8, s * 0.7, Math.min(90, l * 1.7), vein * 2)
      g.lineWidth = Math.max(1, w * 0.07)
      g.beginPath(); g.moveTo(0, 0); g.lineTo(len, 0); g.stroke()
      g.lineWidth = Math.max(0.6, w * 0.035)
      for (let i = 1; i <= veins; i++) for (const q of [-1, 1]) { g.beginPath(); g.moveTo(len * i / 6.5, 0); g.quadraticCurveTo(len * (i / 6.5 + 0.08), q * w * 0.4, len * (i / 6.5 + 0.17), q * w); g.stroke() }
      g.restore()
    },
    stem(x0, y0, x1, y1, w, col, wob = 20) { g.strokeStyle = col; g.lineWidth = w; g.lineCap = 'round'; g.beginPath(); g.moveTo(x0, y0); g.quadraticCurveTo((x0 + x1) / 2 + (r() - 0.5) * wob, (y0 + y1) / 2, x1, y1); g.stroke() }
  }
  for (const { at, span = [1, 1], paint } of Object.values(cells)) {
    const w = cell * span[0], h = cell * span[1]
    g.save()
    g.beginPath()
    g.rect(at[0] * cell + 2, at[1] * cell + 2, w - 4, h - 4)
    g.clip()
    g.translate(at[0] * cell + w / 2, at[1] * cell + h / 2)
    paint(pen, w, h)
    g.restore()
  }
  // unpremultiplied RGBA with colour bled outward, so mipmaps never pick up dark fringes
  const d = g.getImageData(0, 0, S, S).data, back = document.createElement('canvas')
  back.width = back.height = S
  const b = back.getContext('2d', { willReadFrequently: true })
  for (const q of [40, 18, 8, 3, 0]) { b.filter = q ? `blur(${q}px)` : 'none'; for (let k = 0; k < (q ? 5 : 1); k++) b.drawImage(cv, 0, 0) }
  const out = new Uint8Array(b.getImageData(0, 0, S, S).data)
  for (let i = 3; i < out.length; i += 4) out[i] = d[i]
  const tex = new THREE.DataTexture(out, S, S, THREE.RGBAFormat)
  return Object.assign(tex, { colorSpace: THREE.SRGBColorSpace, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: 4, needsUpdate: true })
}

// ---------- material ----------
const WIND = /* glsl */ `
vec3 windAt(vec3 p, float t) {
  float gust = 0.55 + 0.45 * sin(t * 0.37 + p.x * 0.09 - p.z * 0.07);
  return vec3(sin(t * 1.7 + p.x * 0.8 + p.z * 0.6), 0.25 * sin(t * 2.9 + p.z * 1.9), cos(t * 1.3 + p.x * 0.5 - p.z * 0.9)) * gust;
}
`
// aCard = sway, translucency, droop, variation; aRect = atlas rectangle; aGrow = clump centre offset (rounds the shading)
const DROOP = 'transformed.z -= aCard.z * uv.y * uv.y; transformed.y -= aCard.z * aCard.z * uv.y * uv.y * uv.y * 0.35;'
const RECT = '#include <uv_vertex>\nvMapUv = aRect.xy + vec2(uv.x, 1.0 - uv.y) * aRect.zw;'

function cardMaterial(name, atlas, uTime, { round = 0.55, sky = [0.1, 0.9, -0.4], back = [1.05, 1.0, 0.55], through = 1, sheen = [0.4, 0.45, 0.55], alphaTest = 0.42, roughness = 0.62, tweak = '' }) {
  const m = new THREE.MeshStandardMaterial({ map: atlas, alphaTest, side: THREE.DoubleSide, roughness, envMapIntensity: 0.4 })
  m.alphaToCoverage = true
  m.onBeforeCompile = (s) => {
    s.uniforms.uTime = uTime
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nattribute vec3 aLight; attribute vec4 aCard, aRect; uniform float uTime; varying vec3 vLit; varying float vTip;\n${WIND}`)
      .replace('#include <uv_vertex>', RECT)
      // shade as a rounded bush, not as flat cards: normals lean away from the clump centre
      .replace('#include <beginnormal_vertex>', `#include <beginnormal_vertex>\nobjectNormal = normalize(mix(objectNormal + vec3(0.0, aCard.z * uv.y, 0.0), vec3(position.x * 1.3, position.y * 1.1, 0.55), ${round.toFixed(2)}));`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${DROOP}`)
      .replace('#include <project_vertex>', `
        vec4 mvPosition = instanceMatrix * vec4(transformed, 1.0);
        mvPosition.xyz += windAt(mvPosition.xyz, uTime) * aCard.x * (0.3 + uv.y);
        mvPosition = modelViewMatrix * mvPosition; gl_Position = projectionMatrix * mvPosition;`)
      .replace('#include <fog_vertex>', '#include <fog_vertex>\nvLit = aLight; vTip = aCard.y;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vLit; varying float vTip;')
      .replace('#include <color_fragment>', `#include <color_fragment>\n${tweak}`)
      .replace('#include <normal_fragment_begin>', '#include <normal_fragment_begin>\n#ifdef DOUBLE_SIDED\n normal *= faceDirection; nonPerturbedNormal = normal;\n#endif')
      .replace('#include <lights_fragment_maps>', `
        irradiance += vLit * PI * (0.72 + 0.38 * dot(normal, normalize((viewMatrix * vec4(${sky.map((v) => v.toFixed(2)).join(', ')}, 0.0)).xyz)));
        radiance += vLit * vec3(${sheen.map((v) => v.toFixed(2)).join(', ')});`) // waxy sheen, without sampling the sky for every overlapping leaf
      // light through the leaf: sun behind, viewer in front
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        #if NUM_DIR_LIGHTS > 0
        ${through > 0 ? /* glsl */ `{ vec3 L = directionalLights[0].direction; float through = clamp(-dot(normal, L), 0.0, 1.0) * 0.55 + pow(clamp(dot(-geometryViewDir, L), 0.0, 1.0), 5.0) * 0.7;
          float sh = 1.0;
          #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
            sh = receiveShadow ? getShadow(directionalShadowMap[0], directionalLightShadows[0].shadowMapSize, directionalLightShadows[0].shadowIntensity, directionalLightShadows[0].shadowBias, directionalLightShadows[0].shadowRadius, vDirectionalShadowCoord[0]) : 1.0;
          #endif
          reflectedLight.directDiffuse += directionalLights[0].color * sh * through * diffuseColor.rgb * vec3(${back.map((v) => v.toFixed(2)).join(', ')}) * vTip * ${through.toFixed(2)} * RECIPROCAL_PI; }` : ''}
        reflectedLight.directSpecular *= 0.35; // a card is not a mirror: real leaves scatter the glare
        #endif`)
  }
  m.customProgramCacheKey = () => 'card-' + name
  return m
}

// The same look for scenes with tens of thousands of cards: light and shadow are worked out per
// vertex (cards are small and have no normal map), so overlapping leaves cost one texture read each.
// The shadow map must be read with texture(): Direct3D has no textureLod() for it in a vertex shader.
function lightCardMaterial(name, atlas, uTime, { round = 0.55, sky = [0.1, 0.9, -0.4], back = [1.05, 1.0, 0.55], through = 1, sheen = [0.4, 0.45, 0.55], alphaTest = 0.42 }) {
  const v3 = (a) => `vec3(${a.map((v) => v.toFixed(3)).join(', ')})`
  const m = new THREE.ShaderMaterial({
    name: 'card-' + name, side: THREE.DoubleSide, lights: true, alphaToCoverage: true,
    uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.lights), tAtlas: { value: atlas }, uTime },
    vertexShader: /* glsl */ `
      attribute vec3 aLight; attribute vec4 aCard, aRect; uniform float uTime; varying vec2 vAt; varying vec3 vShade;
      ${WIND}
      #if NUM_DIR_LIGHTS > 0
        struct DirectionalLight { vec3 direction; vec3 color; }; uniform DirectionalLight directionalLights[NUM_DIR_LIGHTS];
      #endif
      #if defined(USE_SHADOWMAP) && NUM_DIR_LIGHT_SHADOWS > 0
        uniform mat4 directionalShadowMatrix[NUM_DIR_LIGHT_SHADOWS]; uniform highp sampler2DShadow directionalShadowMap[NUM_DIR_LIGHT_SHADOWS];
        float sunAt(vec3 p) { vec3 c = (directionalShadowMatrix[0] * vec4(p, 1.0)).xyz; if (min(c.x, c.y) < 0.0 || max(c.x, max(c.y, c.z)) > 1.0) return 1.0; c.z -= 0.0006;
          return (texture(directionalShadowMap[0], c) + texture(directionalShadowMap[0], c + vec3(0.0005, 0.0007, 0.0)) + texture(directionalShadowMap[0], c - vec3(0.0004, -0.0006, 0.0))) / 3.0; }
      #else
        float sunAt(vec3 p) { return 1.0; }
      #endif
      void main() {
        vAt = aRect.xy + vec2(uv.x, 1.0 - uv.y) * aRect.zw;
        vec3 n = normalize(mix(normal + vec3(0.0, aCard.z * uv.y, 0.0), vec3(position.x * 1.3, position.y * 1.1, 0.55), ${round.toFixed(2)})), transformed = position;
        ${DROOP}
        mat3 im = mat3(instanceMatrix); n /= vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2])); vec3 N = normalize(mat3(modelMatrix) * im * n), F = mat3(modelMatrix) * im[2];
        vec4 w = instanceMatrix * vec4(transformed, 1.0); w.xyz += windAt(w.xyz, uTime) * aCard.x * (0.3 + uv.y); w = modelMatrix * w; gl_Position = projectionMatrix * viewMatrix * w;
        vec3 V = normalize(cameraPosition - w.xyz); if (dot(F, cameraPosition - (modelMatrix * instanceMatrix * vec4(0.0, 0.5, 0.0, 1.0)).xyz) < 0.0) N = -N;
        vec3 c = aLight * (0.72 + 0.38 * dot(N, normalize(${v3(sky)}))) + aLight * ${v3(sheen)} * 0.05;
        #if NUM_DIR_LIGHTS > 0
          vec3 L = normalize((vec4(directionalLights[0].direction, 0.0) * viewMatrix).xyz); float sh = sunAt(w.xyz + L * 0.06), t = clamp(-dot(N, L), 0.0, 1.0) * 0.55 + pow(clamp(dot(-V, L), 0.0, 1.0), 5.0) * 0.7;
          c += directionalLights[0].color * sh * RECIPROCAL_PI * (max(dot(N, L), 0.0) + ${v3(back)} * t * aCard.y * ${through.toFixed(2)});
        #endif
        #ifdef USE_INSTANCING_COLOR
          c *= instanceColor.rgb;
        #endif
        vShade = c;
      }`,
    fragmentShader: /* glsl */ `uniform sampler2D tAtlas; varying vec2 vAt; varying vec3 vShade;
      void main() { vec4 c = texture2D(tAtlas, vAt); float a = c.a;
        #ifdef ALPHA_TO_COVERAGE
          a = smoothstep(${alphaTest.toFixed(3)}, ${alphaTest.toFixed(3)} + max(fwidth(a), 1e-3), a);
        #else
          a = step(${alphaTest.toFixed(3)}, a);
        #endif
        if (a <= 0.0) discard; gl_FragColor = vec4(c.rgb * vShade, a); }`
  })
  m.defines = { RECIPROCAL_PI: '0.3183098861837907' }
  return m
}

function depthMaterial(atlas) {
  const m = new THREE.MeshDepthMaterial({ map: atlas, alphaTest: 0.5, side: THREE.DoubleSide })
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aCard, aRect;').replace('#include <uv_vertex>', RECT).replace('#include <begin_vertex>', `#include <begin_vertex>\n${DROOP}`)
  }
  return m
}

// a card bent across its width and drooping at the tip; origin at the bottom centre
function cardGeometry([sx, sy], bend = 0.36, curl = 0.16) {
  const g = new THREE.PlaneGeometry(1, 1, sx, sy), p = g.attributes.position
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i) + 0.5
    p.setXYZ(i, x, y, -bend * x * x - curl * y * y)
  }
  g.computeVertexNormals()
  return g
}

const _up = new THREE.Vector3(0, 1, 0)

// chunk(p) names the draw call a card belongs to, so whole areas can be culled
export function createCards({ name, cells, grid = 4, cell = 256, seed = 77, uTime, lightScale = 2, segments = [2, 2], bend, curl, look = {}, chunk = () => 'all' }) {
  const atlas = Object.assign(paintAtlas(cells, grid, cell, seed), look.fast ? { anisotropy: 1 } : null), mat = (look.fast ? lightCardMaterial : cardMaterial)(name, atlas, uTime, look), depth = depthMaterial(atlas), geo = cardGeometry(segments, bend, curl)
  const r = rng(seed * 31 + 7), chunks = new Map(), bark = new Map(), o = new THREE.Object3D(), v = new THREE.Vector3(), col = new THREE.Color()
  const rect = Object.fromEntries(Object.entries(cells).map(([k, { at, span = [1, 1] }]) => [k, [(at[0] + 0.01) / grid, (at[1] + 0.01) / grid, (span[0] - 0.02) / grid, (span[1] - 0.02) / grid]]))

  // p: base of the card; dir: where it faces; up: the way it grows (defaults to a random roll when round)
  function card(p, dir, size, kind, light, { tint = '#ffffff', sway = 0.02, tip = 1, roll = r() * TAU, droop = 0, up = _up, vary = 0.28, centre = true, thin = 0 } = {}) {
    const key = chunk(p)
    if (!chunks.has(key)) chunks.set(key, [])
    const [w, h] = Array.isArray(size) ? size : [size, size]
    o.position.copy(p)
    o.up.copy(up)
    o.lookAt(v.copy(p).add(dir))
    o.rotateZ(roll)
    o.scale.set(w, h, Math.sqrt(w * h))
    if (centre) o.translateY(-h / 2)
    o.updateMatrix()
    chunks.get(key).push({ m: o.matrix.clone(), c: col.set(tint).multiplyScalar(1 - vary / 2 + r() * vary).clone(), l: [light.r, light.g, light.b], a: [sway, tip, droop, r()], q: rect[kind], thin: thin && thin * (0.02 + 0.98 * r()) })
  }
  const dirIn = (y0 = -1, y1 = 1) => { const a = r() * TAU, y = y0 + (y1 - y0) * r(), q = Math.sqrt(Math.max(0, 1 - y * y)); return new THREE.Vector3(Math.cos(a) * q, y, Math.sin(a) * q) }

  // leaves over the shell of an ellipsoid, darker toward the middle
  // L: light, or a function of height that returns it
  function clump(c, rx, ry, n, size, kind, L, { sway = 0.012, tip = 1, y0 = -0.35, tint, inner = 0.45 } = {}) {
    for (let i = 0; i < n; i++) {
      const d = dirIn(y0, 1), k = 0.45 + 0.6 * Math.sqrt(r()), d0 = d.y
      card(new THREE.Vector3(c.x + d.x * rx * k, c.y + d.y * ry * k, c.z + d.z * rx * k), d.setY(d.y * 0.8 + 0.25).normalize(), size * (0.75 + r() * 0.5), kind, (typeof L === 'function' ? L(c.y + d0 * ry * k) : L.clone()).multiplyScalar(inner + (1.07 - inner) * k), { tint, sway: sway * (0.4 + k), tip })
    }
  }

  // tapering branch; gnarl twists ridges around it, texture grain follows its length
  function stem(points, r0, r1, light, tint, { seg = 6, gnarl = 0, steps, flare = 0 } = {}) {
    const curve = new THREE.CatmullRomCurve3(points), n = steps || Math.max(4, points.length * (gnarl ? 7 : 4)), g = new THREE.TubeGeometry(curve, n, 1, seg, false), len = curve.getLength()
    const pos = g.attributes.position, uv = g.attributes.uv, cnt = pos.count, L = new Uint8Array(cnt * 4), C = new Float32Array(cnt * 3)
    const c = new THREE.Color(tint), e = [light.r, light.g, light.b].map((x) => Math.round(Math.sqrt(Math.min(1, x / lightScale)) * 255)), ph = r() * 6
    for (let i = 0; i <= n; i++) {
      const t = i / n, q = curve.getPointAt(t), rad = (r0 + (r1 - r0) * t ** 0.8) * (1 + flare * Math.exp(-t * len / Math.max(r0, 1e-3) * 0.5))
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
    if (gnarl || flare) g.computeVertexNormals()
    g.setAttribute('_light', new THREE.BufferAttribute(L, 4, true))
    g.setAttribute('color', new THREE.BufferAttribute(C, 3))
    const key = chunk(points[0])
    if (!bark.has(key)) bark.set(key, [])
    bark.get(key).push(g)
  }

  // everything queued so far -> meshes
  function build(woodMaterial, { shadows = true, layer = 1, cullPad = 0.6 } = {}) {
    const group = new THREE.Group()
    let cards = 0
    for (const [key, list] of chunks) {
      list.sort((a, b) => a.thin - b.thin) // cards that may be left out far away come last
      const m = new THREE.InstancedMesh(geo.clone(), mat, list.length), n = list.length
      const L = new Float32Array(n * 3), A = new Float32Array(n * 4), Q = new Float32Array(n * 4)
      list.forEach((e, i) => { m.setMatrixAt(i, e.m); m.setColorAt(i, e.c); L.set(e.l, i * 3); A.set(e.a, i * 4); Q.set(e.q, i * 4) })
      m.geometry.setAttribute('aLight', new THREE.InstancedBufferAttribute(L, 3))
      m.geometry.setAttribute('aCard', new THREE.InstancedBufferAttribute(A, 4))
      m.geometry.setAttribute('aRect', new THREE.InstancedBufferAttribute(Q, 4))
      m.customDepthMaterial = depth
      m.castShadow = shadows === true || !!shadows?.[key]
      m.receiveShadow = true
      m.name = `${name}-${key}`
      m.computeBoundingSphere()
      m.boundingSphere.radius += cullPad
      m.userData.keep = list.findIndex((e) => e.thin > 0)
      m.userData.all = n
      group.add(m)
      cards += n
    }
    for (const [key, list] of bark) {
      const m = new THREE.Mesh(mergeGeometries(list), woodMaterial)
      list.forEach((q) => q.dispose())
      m.castShadow = m.receiveShadow = true
      m.name = `${name}-wood-${key}`
      group.add(m)
    }
    chunks.clear()
    bark.clear()
    group.traverse((q) => q.layers.set(layer))
    // small plants thin out with distance: all of them up to `near`, the share `least` from `far` on
    const thin = (camera, near = 12, far = 46, least = 0.3) => {
      for (const m of group.children) {
        const { keep, all } = m.userData
        if (!all || keep < 0) continue
        const d = camera.position.distanceTo(m.boundingSphere.center) - m.boundingSphere.radius * 0.7
        m.count = keep + Math.round((all - keep) * THREE.MathUtils.lerp(1, least, THREE.MathUtils.smoothstep(d, near, far)))
      }
    }
    return Object.assign(group, { cards, thin })
  }
  return { atlas, r, card, clump, stem, dirIn, build, material: mat, dispose() { atlas.dispose(); depth.dispose(); mat.dispose(); geo.dispose() } }
}
