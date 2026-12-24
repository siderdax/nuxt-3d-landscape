// Texture recipes used by more than one scene; see bakeSurfaces() in surfaces.js for the contract:
// void surf(vec2 uv, out vec3 col, out float h, out float rough)
export const RECIPES = {
  rock: { size: 1024, seed: 23, relief: 0.13, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 w = vec2(pf(uv, vec2(4.0)), pf(uv + 0.41, vec2(4.0))) - 0.5;
      float beds = pf(uv + w * 0.10, vec2(3.0, 16.0));
      float r = ridge(uv + w * 0.14, vec2(5.0));
      vec3 v = pv(uv + w * 0.12, vec2(7.0, 10.0), 1.0);
      float joint = 1.0 - smoothstep(0.0, 0.05, v.x);
      float fine = pf(uv, vec2(48.0));
      h = beds * 0.40 + r * 0.42 + v.y * 0.16 - joint * 0.16 + fine * 0.16;
      vec3 a = vec3(0.35, 0.285, 0.215), b = vec3(0.52, 0.42, 0.30), c = vec3(0.24, 0.205, 0.18);
      col = mix(a, b, smoothstep(0.35, 0.7, beds)); col = mix(col, c, smoothstep(0.45, 0.8, pf(uv + 0.7, vec2(6.0))) * 0.7);
      col = mix(col, vec3(0.56, 0.36, 0.22), smoothstep(0.62, 0.8, pf(uv + 0.17, vec2(5.0))) * 0.45);
      col *= 0.62 + r * 0.45 + fine * 0.18; col *= 1.0 - joint * 0.35;
      float lichen = smoothstep(0.64, 0.74, pf(uv + 0.37, vec2(18.0))) * 0.4; col = mix(col, vec3(0.50, 0.47, 0.36), lichen);
      rough = 0.93;
    }` },
  sand: { size: 1024, seed: 31, relief: 0.030, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 w = vec2(pf(uv, vec2(5.0)), pf(uv + 0.41, vec2(5.0))) - 0.5;
      float dune = pf(uv + w * 0.08, vec2(6.0));
      float rip = 0.5 + 0.5 * sin((uv.y * 16.0 + w.x * 3.2 + pf(uv, vec2(9.0)) * 1.1) * 6.2831853);
      float g = pn(uv, vec2(420.0)), g2 = pn(uv, vec2(230.0));
      vec3 v = pv(uv, vec2(26.0), 1.0); float peb = (1.0 - smoothstep(0.10, 0.17, v.z)) * step(0.80, v.y);
      h = dune * 0.7 + rip * 0.10 * smoothstep(0.4, 0.6, dune) + g * 0.05 + peb * 0.16;
      col = mix(vec3(0.60, 0.485, 0.335), vec3(0.72, 0.61, 0.45), dune) * (0.86 + g * 0.18 + g2 * 0.10);
      col *= 1.0 - step(0.955, g2) * 0.35;
      col = mix(col, mix(vec3(0.33, 0.29, 0.26), vec3(0.80, 0.74, 0.66), fract(v.y * 31.0)), peb * 0.9);
      rough = 0.95 - peb * 0.3;
    }` },
  // grain runs along v; multiplied by the per-vertex paint / timber tint
  wood: { size: 512, seed: 41, relief: 0.012, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      float w = pf(uv, vec2(4.0, 2.0)) - 0.5;
      float g = pf(uv + vec2(w * 0.05, 0.0), vec2(34.0, 2.0)), f = pf(uv + vec2(w * 0.03, 0.0), vec2(110.0, 5.0));
      float split = smoothstep(0.70, 0.80, pf(uv + 0.4, vec2(60.0, 2.0)));
      h = g * 0.5 + f * 0.35 - split * 0.5;
      float wear = smoothstep(0.55, 0.78, pf(uv + 0.23, vec2(9.0, 5.0)));
      col = vec3(0.74 + g * 0.26 + f * 0.16) * (1.0 - split * 0.45);
      col = mix(col, col * vec3(1.18, 1.10, 1.02), wear * 0.6);
      rough = 0.50 + f * 0.24 + wear * 0.16;
    }` },
  fibre: { size: 512, seed: 47, relief: 0.02, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      float a = pf(uv, vec2(90.0, 3.0)), b = pf(uv + 0.4, vec2(160.0, 6.0));
      h = a * 0.7 + b * 0.3; col = vec3(0.55 + a * 0.45 + b * 0.35); rough = 0.94;
    }` },
  weave: { size: 512, seed: 53, relief: 0.010, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 q = uv * 120.0; float a = abs(sin(q.x * 3.14159)), b = abs(sin(q.y * 3.14159)), s = step(0.5, fract((floor(q.x) + floor(q.y)) * 0.5));
      h = mix(a, b, s) * 0.6 + pf(uv, vec2(5.0)) * 0.8; col = vec3(0.90 + 0.12 * mix(a, b, s)) * (0.94 + 0.1 * pf(uv, vec2(7.0))); rough = 0.93;
    }` },
  clay: { size: 512, seed: 59, relief: 0.008, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      float a = pf(uv, vec2(3.0, 40.0)), b = pf(uv + 0.3, vec2(8.0)), g = pn(uv, vec2(250.0));
      h = a * 0.6 + b * 0.3 + g * 0.1; col = vec3(0.80 + b * 0.24 + a * 0.10 + g * 0.05);
      float salt = smoothstep(0.58, 0.8, pf(uv + 0.6, vec2(6.0))); col = mix(col, vec3(1.15, 1.18, 1.2), salt * 0.35); rough = 0.78 + b * 0.15;
    }` },
  // ridged tree bark, grain along v
  bark: { size: 512, seed: 61, relief: 0.06, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 w = vec2(pf(uv, vec2(4.0, 3.0)), pf(uv + 0.31, vec2(4.0, 3.0))) - 0.5;
      vec3 v = pv(uv + w * vec2(0.10, 0.16), vec2(9.0, 3.0), 1.0); float f = pf(uv + w * 0.05, vec2(40.0, 9.0));
      float plate = smoothstep(0.02, 0.30, v.x); h = plate * 0.7 + f * 0.35;
      col = mix(vec3(0.30, 0.25, 0.21), vec3(0.92, 0.86, 0.80), plate * (0.55 + v.y * 0.45)) * (0.72 + f * 0.5); rough = 0.95;
    }` },
  // forest floor: earth, needles, moss
  soil: { size: 1024, seed: 67, relief: 0.05, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 w = vec2(pf(uv, vec2(6.0)), pf(uv + 0.41, vec2(6.0))) - 0.5; float a = pf(uv + w * 0.1, vec2(9.0)), g = pf(uv, vec2(70.0));
      float n1 = ridge(uv + w * 0.05, vec2(60.0, 22.0)), n2 = ridge(uv.yx + w * 0.05 + 0.3, vec2(54.0, 26.0)); float lit = smoothstep(0.80, 0.95, max(n1, n2));
      vec3 v = pv(uv, vec2(34.0), 1.0); float peb = (1.0 - smoothstep(0.12, 0.20, v.z)) * step(0.86, v.y);
      h = a * 0.6 + g * 0.2 + lit * 0.2 + peb * 0.25;
      col = mix(vec3(0.17, 0.125, 0.085), vec3(0.31, 0.235, 0.16), a) * (0.75 + g * 0.5); col = mix(col, vec3(0.42, 0.30, 0.17), lit * 0.55); col = mix(col, vec3(0.42, 0.40, 0.37), peb * 0.8);
      rough = 0.96;
    }` },
  // short turf seen from above; blades run every way
  turf: { size: 1024, seed: 71, relief: 0.06, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      float a = pf(uv, vec2(7.0)), c = pf(uv + 0.37, vec2(19.0)); vec2 w = (vec2(pf(uv, vec2(30.0)), pf(uv + 0.5, vec2(30.0))) - 0.5) * 0.06;
      float b1 = pf(uv + w, vec2(170.0, 38.0)), b2 = pf(uv.yx - w + 0.2, vec2(160.0, 42.0)), b = max(b1, b2); h = a * 0.4 + smoothstep(0.4, 0.8, b) * 0.6;
      col = mix(vec3(0.085, 0.125, 0.035), vec3(0.24, 0.30, 0.085), smoothstep(0.38, 0.75, b)); col = mix(col, vec3(0.40, 0.36, 0.16), smoothstep(0.55, 0.8, c) * 0.45); col *= 0.75 + a * 0.5; rough = 0.95;
    }` },
  // wind-packed snow
  snow: { size: 1024, seed: 73, relief: 0.045, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 w = vec2(pf(uv, vec2(4.0)), pf(uv + 0.41, vec2(4.0))) - 0.5; float a = pf(uv + w * 0.12, vec2(5.0, 9.0)), r = ridge(uv + w * 0.2, vec2(4.0, 11.0)), g = pn(uv, vec2(360.0)), g2 = pn(uv, vec2(170.0));
      h = a * 0.55 + r * 0.30 + g * 0.035 + g2 * 0.05; col = vec3(0.86, 0.90, 0.95) * (0.90 + a * 0.10 + g * 0.03); rough = 0.78 - g * 0.12;
    }` },
  // glacier ice: cracks, trapped bubbles, clear and milky bands
  ice: { size: 1024, seed: 79, relief: 0.05, glsl: `
    void surf(vec2 uv, out vec3 col, out float h, out float rough) {
      vec2 w = vec2(pf(uv, vec2(4.0)), pf(uv + 0.41, vec2(4.0))) - 0.5; float a = pf(uv + w * 0.2, vec2(4.0, 8.0)), f = pf(uv + w * 0.1, vec2(24.0));
      vec3 c1 = pv(uv + w * 0.22, vec2(4.0), 1.0), c2 = pv(uv + w * 0.12 + 0.3, vec2(11.0), 1.0), b = pv(uv, vec2(60.0), 1.0);
      float crack = (1.0 - smoothstep(0.0, 0.018, c1.x)) + (1.0 - smoothstep(0.0, 0.014, c2.x)) * 0.5, bub = (1.0 - smoothstep(0.10, 0.2, b.z)) * step(0.7, b.y) * smoothstep(0.5, 0.7, a);
      h = a * 0.6 + f * 0.2 + c1.y * 0.12 - crack * 0.10; col = mix(vec3(0.16, 0.42, 0.56), vec3(0.72, 0.88, 0.94), smoothstep(0.35, 0.75, a)); col = mix(col, vec3(0.88, 0.96, 1.0), clamp(crack * 0.55 + bub * 0.6, 0.0, 1.0));
      rough = 0.22 + smoothstep(0.4, 0.8, a) * 0.3 + crack * 0.25;
    }` }
}

export const pick = (...names) => Object.fromEntries(names.map((n) => [n, RECIPES[n]]))
