import { defineSky, sunDirection } from '../kit/sky'

// Tropical sunset: magenta and gold around a low sun, tall cumulus stacked along the horizon.
export const SKY = defineSky({
  sunDir: sunDirection(34, 9.5),
  air: /* glsl */ `
vec3 skyAir(vec3 d) {
  float h = max(d.y, 0.0), mu = max(dot(d, SUN_D), 0.0);
  float side = clamp(dot(normalize(d.xz + 1e-5), normalize(SUN_D.xz)) * 0.5 + 0.5, 0.0, 1.0);
  vec3 horizon = mix(vec3(0.42, 0.34, 0.52), vec3(1.42, 0.60, 0.24), pow(side, 2.4));
  vec3 middle  = mix(vec3(0.34, 0.32, 0.58), vec3(0.92, 0.42, 0.46), pow(side, 1.6));
  vec3 zenith  = vec3(0.075, 0.13, 0.38);
  vec3 c = mix(horizon, middle, 1.0 - exp(-h * 6.0));
  c = mix(c, zenith, 1.0 - exp(-pow(h, 1.10) * 2.3));
  c += vec3(1.0, 0.44, 0.18) * pow(mu, 8.0) * 0.34;
  c += vec3(1.0, 0.62, 0.30) * pow(mu, 70.0) * 1.0;
  c += vec3(1.0, 0.78, 0.52) * pow(mu, 800.0) * 2.8;
  return c;
}`,
  full: /* glsl */ `
// cumulus as a cut-out around the horizon: azimuth across, elevation up, flat bases, cauliflower tops
float heap1(vec2 p, float seed) {
  float tower = fbm(vec2(p.x * 1.5 + seed, 1.7)) * 1.9 - 0.62;
  float puff = 0.0, a = 0.5; vec2 q = p * vec2(5.0, 6.5) + seed;
  for (int i = 0; i < 5; i++) { vec2 g = floor(q), f = fract(q) - 0.5; float m = 0.0; for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)); vec2 r = o + (vec2(h21(g + o), h21(g + o + 9.7)) - 0.5) * 0.8 - f; m = max(m, 1.0 - dot(r, r) * 1.5); } puff += a * m; a *= 0.52; q = q * 2.03 + 3.1; }
  return tower + puff * 0.70 - p.y * 1.25;
}
// azimuth wraps due south: cross-fade the two ends so no seam shows
float heap(vec2 p, float seed, float s) {
  float turn = 6.2831853 * 1.35 * s, k = 0.5 * smoothstep(0.36, 0.5, abs(p.x) / turn), a = heap1(p, seed);
  return k > 0.0 ? mix(a, heap1(p - vec2(sign(p.x) * turn, 0.0), seed), k) : a;
}
vec3 skyFull(vec3 d) {
  vec3 air = skyAir(d);
  if (d.y <= 0.0) return mix(skyAir(normalize(vec3(d.x, 0.0, d.z))) * 0.5, vec3(0.06, 0.13, 0.17), 1.0 - smoothstep(-0.35, 0.0, d.y)); // sea-coloured bounce
  float mu = max(dot(d, SUN_D), 0.0); vec3 c = air;
  // combed cirrus
  vec2 q = d.xz / (d.y + 0.14); q = mat2(0.77, 0.64, -0.64, 0.77) * q;
  float ci = fbm(vec2(q.x * 0.5, q.y * 2.9) + fbm(q * 0.7) * 1.5); ci = smoothstep(0.46, 0.95, ci) * smoothstep(0.03, 0.25, d.y);
  c = mix(c, mix(vec3(0.80, 0.46, 0.60), vec3(1.95, 0.92, 0.55), pow(mu, 1.6)), ci * 0.42);
  // mackerel patches high up
  vec2 m = d.xz / (d.y + 0.10); float cells = fbm(m * 3.4 + fbm(m * 1.1) * 0.8), patch_ = smoothstep(0.45, 0.72, fbm(m * 0.55 + 4.2));
  float mk = smoothstep(0.42, 0.72, cells) * patch_ * smoothstep(0.12, 0.35, d.y);
  c = mix(c, mix(vec3(0.62, 0.38, 0.58), vec3(1.7, 0.80, 0.52), pow(mu, 1.4)), mk * 0.5);
  // two rows of cumulus
  float az = atan(d.x, -d.z), el = asin(clamp(d.y, 0.0, 1.0)); vec2 toSun = normalize(vec2(sin(atan(SUN_D.x, -SUN_D.z) - az), 0.25 + asin(SUN_D.y) - el) + 1e-4); // fades to 'up' opposite the sun
  for (int i = 0; i < 2; i++) {
    float k = float(i), s = 1.0 + k * 0.45; vec2 p = vec2(az * 1.35 * s, (el - 0.035 + k * 0.012) * 3.0 * s); float seed = 3.0 + k * 11.3;
    float w = heap(p, seed, s) - 0.55 * exp(-pow(abs(az - atan(SUN_D.x, -SUN_D.z)) * 3.2, 2.0)), dens = smoothstep(0.02, 0.10 + 0.05 * k, w) * smoothstep(-0.02, 0.06, p.y);
    if (dens <= 0.001) continue;
    float lit = clamp(0.45 + (w - heap(p + toSun * 0.09, seed, s)) * 2.4, 0.0, 1.0), up = clamp(p.y * 1.4, 0.0, 1.0);
    vec3 shade = mix(vec3(0.24, 0.20, 0.40), vec3(0.50, 0.26, 0.34), pow(mu, 3.0)), glow = mix(vec3(1.30, 0.70, 0.66), vec3(3.0, 1.30, 0.52), pow(mu, 2.6));
    vec3 cc = mix(shade, glow, lit * (0.35 + 0.65 * up)); cc = mix(air, cc, mix(0.72, 0.94, k));
    c = mix(c, cc, dens * (0.75 + 0.2 * k));
  }
  return mix(c, air, exp(-d.y * 34.0));
}`
})
export const readSkyEquirect = SKY.equirect
