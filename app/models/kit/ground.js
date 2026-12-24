// Floor heights exported by the Blender build (scene extras), so both sides always agree.
// ground: { x0, x1, z0, z1, nx, nz, y0, y1, data: base64 of little-endian uint16, row by row in z }
export function createGround() {
  let g = null, H = null
  return {
    get ready() { return !!H },
    load(ground) {
      const s = atob(ground.data), b = new Uint8Array(s.length)
      for (let i = 0; i < b.length; i++) b[i] = s.charCodeAt(i)
      const raw = new Uint16Array(b.buffer)
      H = Float32Array.from(raw, (v) => ground.y0 + v / 65535 * (ground.y1 - ground.y0))
      g = ground
    },
    height(x, z) {
      if (!H) return 0
      const u = Math.min(g.nx - 1.001, Math.max(0, (x - g.x0) / (g.x1 - g.x0) * (g.nx - 1))), v = Math.min(g.nz - 1.001, Math.max(0, (z - g.z0) / (g.z1 - g.z0) * (g.nz - 1)))
      const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * g.nx + i
      return (H[k] * (1 - a) + H[k + 1] * a) * (1 - b) + (H[k + g.nx] * (1 - a) + H[k + g.nx + 1] * a) * b
    }
  }
}
