import { auroraGLSL } from '../kit/night'
import { defineSky, sunDirection } from '../kit/sky'

// Polar night: a full moon in the north-north-west, the Milky Way, a last teal trace of twilight
// and thin moonlit cloud. Stars, moon disc and the moving aurora are drawn live (kit/night.js);
// a frozen aurora is part of the baked sky (BAKED) so that it lights the snow.

export const MOON = sunDirection(-17, 22)
export const MILKY_WAY = [0.72, 0.42, -0.55]

const air = /* glsl */ `
vec3 skyAir(vec3 d) {
  float h = max(d.y, 0.0), mu = max(dot(d, SUN_D), 0.0), west = clamp(-d.x * 0.5 + 0.5, 0.0, 1.0);
  vec3 horizon = mix(vec3(0.015, 0.040, 0.064), vec3(0.036, 0.074, 0.092), west * west);
  vec3 c = mix(horizon, vec3(0.0038, 0.0088, 0.0265), 1.0 - exp(-pow(h, 0.85) * 3.6));
  c += vec3(0.010, 0.055, 0.040) * exp(-h * 8.0) * clamp(0.5 - d.z * 0.6, 0.0, 1.0);          // auroral glow low in the north
  c += vec3(0.15, 0.20, 0.28) * (pow(mu, 20.0) * 0.20 + pow(mu, 160.0) * 0.42 + pow(mu, 1200.0) * 0.9);
  return c;
}`
const night = /* glsl */ `
vec3 night(vec3 d) {
  if (d.y <= 0.0) return mix(skyAir(normalize(vec3(d.x, 0.0, d.z))) * 0.75, vec3(0.022, 0.042, 0.058), smoothstep(0.0, 0.4, -d.y)); // snow-coloured bounce
  vec3 c = skyAir(d); float up = smoothstep(0.0, 0.20, d.y), mu = max(dot(d, SUN_D), 0.0);
  // Milky Way: a tilted band with dust lanes
  vec3 pole = normalize(vec3(${MILKY_WAY.map((v) => v.toFixed(3)).join(', ')})); float b = dot(d, pole); vec3 u = normalize(cross(pole, vec3(0.0, 1.0, 0.0))), v = cross(u, pole); float l = atan(dot(d, u), dot(d, v)); // the wrap is below the horizon
  float band = exp(-b * b * 17.0), dust = fbm(vec2(l * 2.6 + 4.0, b * 7.0) + fbm(vec2(l * 3.0, b * 9.0)) * 0.9), lane = smoothstep(0.42, 0.62, dust) * exp(-b * b * 80.0);
  float milk = band * (0.25 + 1.0 * smoothstep(0.34, 0.74, fbm(vec2(l * 3.9, b * 6.0 + 9.0)))) * (1.0 - lane * 0.8);
  c += mix(vec3(0.026, 0.032, 0.054), vec3(0.060, 0.048, 0.046), smoothstep(0.4, 0.8, dust)) * milk * 1.05 * up;
  c += vec3(0.10, 0.14, 0.19) * exp(-pow((acos(clamp(dot(d, SUN_D), -1.0, 1.0)) - 0.384) / 0.022, 2.0)) * 0.09 * up; // 22 degree halo in the ice haze
  // thin cloud, silver around the moon
  vec2 w = d.xz / (d.y + 0.16); float ci = fbm(vec2(w.x * 0.7 + w.y * 0.5, w.y * 2.6 - w.x * 0.8) + fbm(w * 0.9) * 1.2); ci = smoothstep(0.54, 0.92, ci) * smoothstep(0.02, 0.18, d.y);
  return mix(c, mix(vec3(0.018, 0.032, 0.044), vec3(0.36, 0.44, 0.54), pow(mu, 9.0)), ci * 0.40);
}`

export const SKY = defineSky({ sunDir: MOON, air, full: night + 'vec3 skyFull(vec3 d) { return night(d); }' })
const BAKED = defineSky({ sunDir: MOON, air, full: night + auroraGLSL(48, 9) + 'vec3 skyFull(vec3 d) { return night(d) + aurora(d, 40.0) * 0.8; }' })

// environment map with the aurora in it: ice and wet fur pick up its green
export const bakeEnvironment = (renderer) => BAKED.bake(renderer, 256)
export const readSkyEquirect = BAKED.equirect
