import { defineSky, sunDirection } from '../kit/sky'

// Deep space around the terminus: a dim blue-black vault, the band of the home galaxy with dust
// lanes, and one bright emission nebula to the west. Sharp stars, planets and the spiral galaxy
// are drawn separately (see planets.js); this map also lights the Blender bake.

const air = /* glsl */ `
vec3 skyAir(vec3 d) { return vec3(0.0011, 0.0017, 0.0044) + vec3(0.0010, 0.0008, 0.0030) * (0.5 + 0.5 * d.y); }
`

const full = /* glsl */ `
float h31(vec3 p) { p = fract(p * vec3(0.1031, 0.1030, 0.0973)); p += dot(p, p.yzx + 33.33); return fract((p.x + p.y) * p.z); }
float vn3(vec3 p) {
  vec3 i = floor(p), f = fract(p); f = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
  return mix(mix(mix(h31(i), h31(i + vec3(1, 0, 0)), f.x), mix(h31(i + vec3(0, 1, 0)), h31(i + vec3(1, 1, 0)), f.x), f.y),
    mix(mix(h31(i + vec3(0, 0, 1)), h31(i + vec3(1, 0, 1)), f.x), mix(h31(i + vec3(0, 1, 1)), h31(i + vec3(1, 1, 1)), f.x), f.y), f.z);
}
float fb3(vec3 p) { float a = 0.5, s = 0.0; for (int i = 0; i < 6; i++) { s += a * vn3(p); p = p * 2.03 + vec3(7.1, 3.7, 5.3); a *= 0.5; } return s; }
// bright filaments where two noise fields cross
float veil(vec3 p) { float a = abs(fb3(p) - 0.5) * 2.0; return pow(max(1.0 - a, 0.0), 6.0); }
vec3 skyFull(vec3 d) {
  vec3 c = skyAir(d), q = d * 2.2 + 11.0, w = vec3(fb3(q + 3.1), fb3(q + 17.7), fb3(q + 29.3)) - 0.5;
  // galactic band
  vec3 pole = normalize(vec3(0.38, 0.72, 0.58)); float b = dot(d, pole) + (fb3(d * 1.6 + 5.0) - 0.5) * 0.34, band = exp(-b * b * 16.0);
  float dust = smoothstep(0.42, 0.66, fb3(d * 4.6 + w * 1.6 + 2.0)), cloud = fb3(d * 3.1 + w * 2.0 + 40.0);
  c += band * mix(vec3(0.012, 0.014, 0.032), vec3(0.090, 0.066, 0.056), cloud) * (0.10 + 1.35 * cloud * cloud) * (1.0 - dust * 0.85 * exp(-b * b * 60.0));
  // the great nebula fills the west and spills over the zenith
  vec3 heart = normalize(vec3(-0.93, 0.26, 0.20)); float r = acos(clamp(dot(d, heart), -1.0, 1.0)) + (fb3(d * 2.4 + 60.0) - 0.5) * 0.9, body = smoothstep(1.05, 0.10, r);
  float n = fb3(d * 3.4 + w * 2.6 + 80.0), f1 = veil(d * 2.6 + w * 1.9 + 90.0), f2 = veil(d * 5.2 + w * 2.4 + 120.0), dark = smoothstep(0.50, 0.70, fb3(d * 5.5 + w * 3.0 + 140.0));
  vec3 rose = vec3(0.62, 0.13, 0.20), gold = vec3(0.95, 0.52, 0.20), teal = vec3(0.07, 0.36, 0.42), violet = vec3(0.17, 0.10, 0.42);
  vec3 neb = mix(violet, rose, smoothstep(0.30, 0.62, n)) * (0.25 + n) + teal * smoothstep(0.55, 0.20, n) * 0.8 + gold * f1 * smoothstep(0.75, 0.1, r) * 0.9 + mix(teal, rose, n) * f2 * 0.55;
  c += neb * body * body * (1.0 - dark * 0.72) * 0.34;
  // a faint teal and violet haze toward the gate
  vec3 h2 = normalize(vec3(0.95, 0.20, -0.42)); float r2 = acos(clamp(dot(d, h2), -1.0, 1.0)) + (fb3(d * 2.0 + 200.0) - 0.5) * 1.1, body2 = smoothstep(0.95, 0.0, r2);
  c += mix(vec3(0.02, 0.10, 0.15), vec3(0.10, 0.045, 0.17), n) * (0.3 + veil(d * 3.0 + w * 2.0 + 220.0)) * body2 * 0.55;
  return c;
}
`

export const SKY = defineSky({ sunDir: sunDirection(122, 25), air, full })
export const readSkyEquirect = SKY.equirect
