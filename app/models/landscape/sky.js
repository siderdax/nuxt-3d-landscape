import { defineSky, sunDirection } from '../kit/sky'

// Late golden hour over a mountain lake: a warm low sun in the north-north-east, clear blue
// overhead, rows of small gilded clouds.
export const SKY = defineSky({
  sunDir: sunDirection(20, 13),
  air: /* glsl */ `
vec3 skyAir(vec3 d) {
  float h = max(d.y, 0.0), mu = max(dot(d, SUN_D), 0.0);
  float side = clamp(dot(normalize(d.xz + 1e-5), normalize(SUN_D.xz)) * 0.5 + 0.5, 0.0, 1.0);
  vec3 horizon = mix(vec3(0.50, 0.50, 0.58), vec3(1.80, 0.92, 0.36), pow(side, 2.6));
  vec3 middle  = mix(vec3(0.34, 0.46, 0.68), vec3(1.10, 0.68, 0.42), pow(side, 2.2));
  vec3 zenith  = vec3(0.060, 0.190, 0.54);
  vec3 c = mix(horizon, middle, 1.0 - exp(-h * 6.5));
  c = mix(c, zenith, 1.0 - exp(-pow(h, 1.05) * 2.5));
  c += vec3(1.0, 0.52, 0.17) * pow(mu, 7.0) * 0.42;
  c += vec3(1.0, 0.66, 0.28) * pow(mu, 60.0) * 0.9;
  c += vec3(1.0, 0.86, 0.62) * pow(mu, 700.0) * 3.0;
  return c;
}`,
  full: /* glsl */ `
vec3 skyFull(vec3 d) {
  vec3 air = skyAir(d);
  if (d.y <= 0.0) return mix(skyAir(normalize(vec3(d.x, 0.0, d.z))) * 0.42, vec3(0.085, 0.10, 0.045), smoothstep(0.0, 0.35, -d.y)); // meadow-coloured bounce
  float mu = max(dot(d, SUN_D), 0.0); vec3 c = air;
  // high cirrus, combed by the wind
  vec2 q = d.xz / (d.y + 0.16); q = mat2(0.88, 0.47, -0.47, 0.88) * q;
  float ci = fbm(vec2(q.x * 0.42, q.y * 2.6) + fbm(q * 0.8) * 1.6); ci = smoothstep(0.48, 0.96, ci) * smoothstep(0.05, 0.30, d.y);
  c = mix(c, mix(vec3(0.86, 0.80, 0.86), vec3(2.0, 1.35, 0.80), pow(mu, 1.8)), ci * 0.30);
  // rows of small cumulus: flat grey-violet bellies, gilded edges toward the sun
  vec2 toSun = normalize(SUN_D.xz);
  for (int i = 0; i < 2; i++) {
    float k = float(i), H = 0.10 + k * 0.07; vec2 p = d.xz / (d.y + H) * (1.05 + k * 0.7) + vec2(3.7, 9.1) * (k + 1.0);
    float rows = fbm(p * vec2(0.55, 1.05) + 11.0 * k), puff = fbm(p * 2.4 + rows * 1.3), dens = smoothstep(0.565, 0.70, rows * 0.62 + puff * 0.46 - 0.015 + 0.02 * k - 0.05 * pow(mu, 12.0));
    dens *= smoothstep(0.045, 0.14, d.y) * (1.0 - smoothstep(0.55, 0.95, d.y) * 0.6); if (dens <= 0.002) continue;
    vec2 ps = p + toSun * 0.16; float ahead = fbm(ps * vec2(0.55, 1.05) + 11.0 * k) * 0.62 + fbm(ps * 2.4 + rows * 1.3) * 0.46, lit = clamp(0.52 + (rows * 0.62 + puff * 0.46 - ahead) * 4.2, 0.0, 1.0);
    vec3 belly = mix(vec3(0.34, 0.36, 0.50), vec3(0.86, 0.40, 0.27), pow(mu, 2.2)), gold = mix(vec3(1.30, 0.92, 0.70), vec3(3.6, 1.62, 0.52), pow(mu, 2.6));
    float rim = (1.0 - smoothstep(0.0, 0.85, dens)) * pow(mu, 3.0); vec3 cc = mix(belly, gold, clamp(lit * 0.9 + rim, 0.0, 1.0)); c = mix(c, mix(air, cc, 0.90), dens * 0.92);
  }
  return mix(c, air, exp(-d.y * 26.0));
}`
})
export const readSkyEquirect = SKY.equirect
