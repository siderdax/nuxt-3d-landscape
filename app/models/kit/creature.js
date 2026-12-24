import * as THREE from 'three'

// Animals from the signed-distance builds (scripts/blender/kit_sdf.py): one seamless mesh each,
// bent in the vertex shader, so no skeletons are needed. A species supplies the GLSL body of
// `vec3 bendPoint(vec3 p)`; uTime, uPhase, uLook (yaw, pitch) and uGait (0 idle .. 1 moving) are at hand.

const HEAD = /* glsl */ `
vec3 turnAbout(vec3 p, vec3 c, float yaw, float pitch) { vec3 q = p - c; float s = sin(pitch), k = cos(pitch); q.yz = vec2(q.y * k - q.z * s, q.y * s + q.z * k); s = sin(yaw); k = cos(yaw); q.xz = vec2(q.x * k + q.z * s, -q.x * s + q.z * k); return q + c; }
vec3 swingX(vec3 p, vec3 c, float a) { vec3 q = p - c; float s = sin(a), k = cos(a); q.yz = vec2(q.y * k - q.z * s, q.y * s + q.z * k); return q + c; }
`
export function createCreatureState(light, phase = 0) {
  return { look: { value: new THREE.Vector2() }, light: { value: light }, phase: { value: phase }, gait: { value: 0 }, extra: { value: new THREE.Vector4() } }
}

// hair: spatial frequency of the coat (0 = bare skin); wet: glossy skin that mirrors the sky;
// shade (GLSL after the albedo) may use uniforms declared in head
export function creatureMaterial({ name, bend, uTime, state, hair = [260, 90, 170], hairDepth = 0.0035, hairFar = 9, roughness = 0.82, rim = 0.7, sky = [0.1, 0.9, -0.4], eps = 0.004, wet = false, shade = '', head = '' }) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness }), furry = hair && hair[0] > 0, f = (v) => v.toFixed(5)
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime, uLook: state.look, uLit: state.light, uPhase: state.phase, uGait: state.gait, uExtra: state.extra })
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime, uPhase, uGait; uniform vec2 uLook; uniform vec4 uExtra; varying vec3 vObj; varying float vAo;\n${HEAD}\nvec3 bendPoint(vec3 p) { float t = uTime + uPhase; ${bend} return p; }`)
      .replace('#include <beginnormal_vertex>', `
        vec3 bp = bendPoint(position), tA = normalize(abs(normal.y) < 0.9 ? cross(normal, vec3(0.0, 1.0, 0.0)) : cross(normal, vec3(1.0, 0.0, 0.0))), tB = cross(normal, tA);
        vec3 objectNormal = normalize(cross(bendPoint(position + tA * ${f(eps)}) - bp, bendPoint(position + tB * ${f(eps)}) - bp)); if (dot(objectNormal, normal) < 0.0) objectNormal = -objectNormal;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = bp; vObj = position; vAo = color.a;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uLit; uniform float uTime; varying vec3 vObj; varying float vAo; ${head}
        float fh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float fn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(fh(i), fh(i + vec3(1,0,0)), f.x), mix(fh(i + vec3(0,1,0)), fh(i + vec3(1,1,0)), f.x), f.y), mix(mix(fh(i + vec3(0,0,1)), fh(i + vec3(1,0,1)), f.x), mix(fh(i + vec3(0,1,1)), fh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `
        diffuseColor.rgb *= vColor.rgb; float hair = 0.5;
        ${furry ? `vec3 hq = vObj * vec3(${hair.map(f).join(', ')}); hair = fn(hq) * 0.65 + fn(hq * 2.3) * 0.35;
        hair = mix(0.5, hair, 1.0 - smoothstep(${f(hairFar / 3)}, ${f(hairFar)}, length(vViewPosition))); diffuseColor.rgb *= 0.83 + hair * 0.34;` : ''}
        ${shade}`)
      .replace('#include <normal_fragment_maps>', furry ? `
        { vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition), r1 = cross(dpy, normal), r2 = cross(normal, dpx); float dt = dot(dpx, r1);
          vec3 g = sign(dt) * (dFdx(hair) * r1 + dFdy(hair) * r2) * ${f(hairDepth)}; normal = normalize(abs(dt) * normal - g + vec3(0.0, 0.0, 1e-9)); }` : '')
      .replace('#include <lights_fragment_maps>', `
        vec3 upV = normalize((viewMatrix * vec4(${sky.map(f).join(', ')}, 0.0)).xyz);
        irradiance += uLit * PI * (0.72 + 0.42 * dot(normal, upV)) * (0.35 + 0.65 * vAo);
        ${wet ? '#ifdef USE_ENVMAP\n radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * (0.3 + 0.7 * vAo);\n #endif' : ''}`)
      // soft halo of guard hairs, strongest against the sun
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float rim = pow(1.0 - clamp(dot(nonPerturbedNormal, geometryViewDir), 0.0, 1.0), 3.0) * ${f(rim)};
        reflectedLight.indirectDiffuse += diffuseColor.rgb * uLit * rim;
        #if NUM_DIR_LIGHTS > 0
          reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * RECIPROCAL_PI * rim * pow(clamp(dot(-geometryViewDir, directionalLights[0].direction), 0.0, 1.0), 2.0) * 0.86;
        #endif`)
  }
  m.customProgramCacheKey = () => 'creature-' + name
  return m
}

// species: { bend, material options } ; returns { node, state }
export function spawnCreature(gltf, name, species, { uTime, light, phase = 0, scale = 1, layer = 1 }) {
  const state = createCreatureState(light, phase), fur = creatureMaterial({ name, ...species, uTime, state }), eye = creatureMaterial({ name: name + '-eye', ...species, hair: null, roughness: 0.08, wet: true, shade: '', uTime, state })
  const node = gltf.scene.getObjectByName(name).clone()
  node.position.set(0, 0, 0)
  node.scale.setScalar(scale)
  node.traverse((o) => { o.layers.set(layer); if (o.isMesh) { o.material = o.material.name === 'Wet' ? eye : fur; o.castShadow = o.receiveShadow = true } })
  return { node, state, phase }
}

// idle glances, and genuine interest when the visitor comes close
const _v = new THREE.Vector3()
export function glance(a, camera, t, dt, { headY = 1, near = [2.5, 5.5], yawMax = 0.7, pitch = [-0.3, 0.2] } = {}) {
  const d = _v.set(camera.position.x - a.node.position.x, camera.position.y - a.node.position.y - headY, camera.position.z - a.node.position.z).length()
  let yaw = Math.sin(t * 0.31 + a.phase) * 0.35 + Math.sin(t * 0.83 + a.phase * 2) * 0.12, tilt = Math.sin(t * 0.47 + a.phase) * 0.07
  const w = 1 - THREE.MathUtils.smoothstep(d, ...near)
  if (w > 0) {
    let rel = Math.atan2(_v.x, _v.z) - a.node.rotation.y
    rel = Math.atan2(Math.sin(rel), Math.cos(rel))
    if (Math.abs(rel) < 2.2) {
      yaw += (THREE.MathUtils.clamp(rel, -yawMax, yawMax) - yaw) * w
      tilt += (THREE.MathUtils.clamp(-_v.y / Math.max(d, 0.6), ...pitch) - tilt) * w
    }
  }
  const k = 1 - Math.exp(-2.6 * dt), L = a.state.look.value
  L.set(L.x + (yaw - L.x) * k, L.y + (tilt - L.y) * k)
}
