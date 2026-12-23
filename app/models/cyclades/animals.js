import * as THREE from 'three'

// Donkey and cats. Each is one seamless mesh from scripts/blender/build_cyclades_animals.py;
// they breathe, look around and swish their tails by bending that mesh in the vertex shader.

// head = pivot xyz + falloff start, falloff end: weight 1 inside, 0 outside
const RIG = {
  Donkey: { head: [0, 1.16, 0.6], reach: [0.0, 0.0], donkey: true },
  CatSit: { head: [0, 0.303, 0.062], reach: [0.055, 0.1] },
  CatLoaf: { head: [0, 0.168, 0.142], reach: [0.055, 0.1] },
  CatWalk: { head: [0, 0.275, 0.205], reach: [0.055, 0.1], tail: true }
}

function furMaterial(rig, uTime, state) {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 })
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, { uTime, uLook: state.look, uLit: state.light, uPhase: state.phase })
    const [px, py, pz] = rig.head.map((v) => v.toFixed(3))
    const bend = /* glsl */ `
      vec3 bendPoint(vec3 p) {
        float t = uTime + uPhase;
        ${rig.donkey ? `
          float hw = smoothstep(0.40, 0.78, p.z + (p.y - 1.1) * 0.5) * smoothstep(0.05, 0.95, p.y);
          float ew = smoothstep(1.38, 1.60, p.y);
          p.x += ew * (sin(t * 0.7) * 0.02 + pow(max(sin(t * 0.53 + p.x * 8.0), 0.0), 24.0) * sin(t * 31.0) * 0.03);
          float tw = smoothstep(0.92, 0.30, p.y) * smoothstep(-0.60, -0.70, p.z);
          p.x += tw * (sin(t * 1.9 - p.y * 2.5) * 0.11 + sin(t * 0.6) * 0.06); p.z -= tw * abs(sin(t * 0.9)) * 0.03;
          p.x *= 1.0 + 0.016 * sin(t * 1.5) * smoothstep(0.45, 0.1, abs(p.z + 0.05)) * step(0.5, p.y);`
        : `
          float hw = 1.0 - smoothstep(${rig.reach[0]}, ${rig.reach[1]}, distance(p, vec3(${px}, ${py}, ${pz})));
          ${rig.tail ? 'float tw = smoothstep(0.26, 0.46, p.y) * smoothstep(-0.12, -0.20, p.z); p.x += tw * sin(t * 1.4 + p.y * 9.0) * 0.045; p.z += tw * cos(t * 1.1 + p.y * 6.0) * 0.02;' : ''}
          p.y *= 1.0 + 0.014 * sin(t * 1.9) * (1.0 - hw);`}
        vec3 q = p - vec3(${px}, ${py}, ${pz}); float a = uLook.x * hw, b = uLook.y * hw, c = cos(b), d = sin(b);
        q.yz = vec2(q.y * c - q.z * d, q.y * d + q.z * c); c = cos(a); d = sin(a); q.xz = vec2(q.x * c + q.z * d, -q.x * d + q.z * c);
        return q + vec3(${px}, ${py}, ${pz});
      }`
    s.vertexShader = s.vertexShader
      .replace('#include <common>', `#include <common>\nuniform float uTime, uPhase; uniform vec2 uLook; varying vec3 vObj; varying float vAo;\n${bend}`)
      .replace('#include <beginnormal_vertex>', `
        vec3 bp = bendPoint(position), tA = normalize(abs(normal.y) < 0.9 ? cross(normal, vec3(0.0, 1.0, 0.0)) : cross(normal, vec3(1.0, 0.0, 0.0))), tB = cross(normal, tA);
        vec3 objectNormal = normalize(cross(bendPoint(position + tA * 0.004) - bp, bendPoint(position + tB * 0.004) - bp)); if (dot(objectNormal, normal) < 0.0) objectNormal = -objectNormal;`)
      .replace('#include <begin_vertex>', 'vec3 transformed = bp; vObj = position; vAo = color.a;')
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uLit; varying vec3 vObj; varying float vAo;
        float fh(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
        float fn(vec3 x) { vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f); return mix(mix(mix(fh(i), fh(i + vec3(1,0,0)), f.x), mix(fh(i + vec3(0,1,0)), fh(i + vec3(1,1,0)), f.x), f.y), mix(mix(fh(i + vec3(0,0,1)), fh(i + vec3(1,0,1)), f.x), mix(fh(i + vec3(0,1,1)), fh(i + vec3(1,1,1)), f.x), f.y), f.z); }`)
      .replace('#include <color_fragment>', `
        diffuseColor.rgb *= vColor.rgb;
        vec3 hq = vObj * ${rig.donkey ? 'vec3(260.0, 90.0, 170.0)' : 'vec3(620.0, 260.0, 380.0)'}; float hair = fn(hq) * 0.65 + fn(hq * 2.3) * 0.35;
        float hfade = 1.0 - smoothstep(${rig.donkey ? '3.0, 9.0' : '1.5, 5.0'}, length(vViewPosition)); hair = mix(0.5, hair, hfade);
        diffuseColor.rgb *= 0.83 + hair * 0.34;`)
      .replace('#include <normal_fragment_maps>', `
        { vec3 dpx = dFdx(-vViewPosition), dpy = dFdy(-vViewPosition), r1 = cross(dpy, normal), r2 = cross(normal, dpx); float dt = dot(dpx, r1);
          vec3 g = sign(dt) * (dFdx(hair) * r1 + dFdy(hair) * r2) * ${rig.donkey ? '0.0035' : '0.0016'}; normal = normalize(abs(dt) * normal - g); }`)
      .replace('#include <lights_fragment_maps>', `
        vec3 upV = normalize((viewMatrix * vec4(0.1, 0.9, -0.4, 0.0)).xyz);
        irradiance += uLit * PI * (0.72 + 0.42 * dot(normal, upV)) * (0.35 + 0.65 * vAo);`)
      // soft halo of guard hairs, strongest against the sun
      .replace('#include <lights_fragment_end>', `#include <lights_fragment_end>
        float rim = pow(1.0 - clamp(dot(nonPerturbedNormal, geometryViewDir), 0.0, 1.0), 3.0);
        reflectedLight.indirectDiffuse += diffuseColor.rgb * uLit * rim * 0.7;
        #if NUM_DIR_LIGHTS > 0
          reflectedLight.directDiffuse += diffuseColor.rgb * directionalLights[0].color * RECIPROCAL_PI * rim * pow(clamp(dot(-geometryViewDir, directionalLights[0].direction), 0.0, 1.0), 2.0) * 0.6;
        #endif`)
  }
  m.customProgramCacheKey = () => 'cyc-fur-' + (rig.donkey ? 'd' : rig.tail ? 't' : 'c') + rig.head.join()
  return m
}

// spots: [{ name, x, y, z, ry, scale }]
export function createAnimals(gltf, spots, { sampleLight, uTime, camera }) {
  const group = new THREE.Group(), list = []
  for (const s of spots) {
    const src = gltf.scene.getObjectByName(s.name), rig = RIG[s.name], phase = s.x * 3.1 + s.z * 1.7
    const L = sampleLight(s.x, s.y + 0.3, s.z, 1.4)
    const state = { look: { value: new THREE.Vector2() }, light: { value: L }, phase: { value: phase } }
    const fur = furMaterial(rig, uTime, state), eye = furMaterial(rig, uTime, state)
    eye.roughness = 0.08
    const node = src.clone()
    node.position.set(s.x, s.y, s.z)
    node.rotation.set(0, s.ry, 0)
    node.scale.setScalar(s.scale || 1)
    node.traverse((o) => { if (o.isMesh) { o.material = o.material.name === 'Wet' ? eye : fur; o.castShadow = o.receiveShadow = true; o.layers.set(1) } })
    node.layers.set(1)
    group.add(node)
    list.push({ node, state, phase, donkey: !!rig.donkey, headY: s.y + rig.head[1], yaw: 0, pitch: 0 })
  }
  const v = new THREE.Vector3()
  return {
    group,
    update(t, dt) {
      for (const a of list) {
        // idle glances, and genuine interest when the visitor comes close
        const d = v.set(camera.position.x - a.node.position.x, camera.position.y - a.headY, camera.position.z - a.node.position.z).length()
        let yaw = Math.sin(t * 0.31 + a.phase) * 0.35 + Math.sin(t * 0.83 + a.phase * 2) * 0.12, pitch = Math.sin(t * 0.47 + a.phase) * 0.07
        const near = 1 - THREE.MathUtils.smoothstep(d, 2.5, 5.5)
        if (near > 0) {
          let rel = Math.atan2(v.x, v.z) - a.node.rotation.y
          rel = Math.atan2(Math.sin(rel), Math.cos(rel))
          if (Math.abs(rel) < 2.0) {
            const m = a.donkey ? 0.55 : 0.85
            yaw += (THREE.MathUtils.clamp(rel, -m, m) - yaw) * near
            pitch += (THREE.MathUtils.clamp(-v.y / Math.max(d, 0.6), a.donkey ? -0.12 : -0.45, 0.2) - pitch) * near
          }
        }
        const k = 1 - Math.exp(-2.6 * dt)
        a.yaw += (yaw - a.yaw) * k
        a.pitch += (pitch - a.pitch) * k
        a.state.look.value.set(a.yaw, a.pitch)
      }
    }
  }
}
