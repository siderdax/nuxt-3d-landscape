import { defineSky, sunDirection } from '../kit/sky'

// Rain clouds over a big city: indigo above, lit from below in rose and amber by the streets, with
// one torn gap where the moon shows through. The haze colour is what distance fades into.

const air = /* glsl */ `
vec3 skyAir(vec3 d) {
  float y = clamp(d.y, 0.0, 1.0), low = exp(-y * 6.5), side = 0.5 + 0.5 * dot(normalize(vec3(d.x, 0.001, d.z)), normalize(vec3(-0.35, 0.0, -0.94)));
  return mix(vec3(0.0085, 0.0095, 0.0230), mix(vec3(0.034, 0.028, 0.062), vec3(0.088, 0.036, 0.058), side), low);
}
`

const full = /* glsl */ `
vec3 skyFull(vec3 d) {
  vec3 c = skyAir(d);
  if (d.y > 0.004) {
    vec2 p = d.xz / (d.y + 0.16); vec2 w = vec2(fbm(p * 0.9 + 3.0), fbm(p * 0.9 + 19.0)) - 0.5;
    float a = fbm(p * 1.1 + w * 1.6), b = fbm(p * 3.4 + w * 2.2 + 40.0), body = smoothstep(0.30, 0.62, a), belly = smoothstep(0.25, 0.75, a * 0.65 + b * 0.35), fade = smoothstep(0.004, 0.10, d.y);
    vec3 lit = mix(vec3(0.060, 0.040, 0.088), vec3(0.190, 0.074, 0.078), clamp(exp(-d.y * 2.6) * 1.15, 0.0, 1.0)); vec3 cloud = lit * 0.62 * (0.16 + 1.05 * belly * belly) * (0.7 + 0.6 * b);
    // moonlight through the gap
    float m = max(dot(d, SUN_D), 0.0), gap = smoothstep(0.56, 0.36, a + (1.0 - smoothstep(0.90, 0.995, m)) * 0.35), halo = pow(m, 26.0);
    vec3 night = vec3(0.0075, 0.0095, 0.0240) + vec3(0.10, 0.12, 0.17) * pow(m, 60.0) * 0.8;
    c = mix(c, mix(night, cloud, max(body, 1.0 - gap * 0.9)), fade); c += vec3(0.13, 0.145, 0.19) * halo * (0.25 + 1.3 * (1.0 - smoothstep(0.0, 0.28, abs(a - 0.46)))) * fade;
  }
  return c;
}
`

const GAP = sunDirection(24, 52)
export const SKY = defineSky({ sunDir: GAP, air, full })
export const readSkyEquirect = SKY.equirect
