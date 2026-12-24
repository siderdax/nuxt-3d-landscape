// Renders a scene's runtime sky (app/models/<scene>/sky.js) to a float equirect map, so the Blender
// bake is lit by exactly the sky the browser draws. Run it again after changing a sky.
//
//   npm run dev &                                  # the module is loaded from the dev server
//   npm i --no-save playwright-core                # any Chromium will do
//   node scripts/blender/export_sky.mjs ocean [http://localhost:3000] [/path/to/chrome]
//
// Output: scripts/blender/.cache/<scene>-sky.f32 (512 x 256, RGBA float32, bottom row first)
import { mkdirSync, writeFileSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { chromium } from 'playwright-core'

const [name, base = 'http://localhost:3000', executablePath] = process.argv.slice(2)
if (!name) throw new Error('usage: export_sky.mjs <scene> [dev server] [chrome]')
const out = fileURLToPath(new URL('./.cache/', import.meta.url))
const browser = await chromium.launch({ executablePath, headless: true, args: ['--ignore-gpu-blocklist'] })
const page = await browser.newPage()
await page.goto(base + '/robots.txt')
const base64 = await page.evaluate(async (scene) => {
  const [sky, three] = await Promise.all([import(`/_nuxt/models/${scene}/sky.js`), import('/_nuxt/@id/three')])
  const bytes = new Uint8Array(sky.readSkyEquirect(new three.WebGLRenderer(), 512, 256).buffer)
  let s = ''
  for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768))
  return btoa(s)
}, name)
mkdirSync(out, { recursive: true })
writeFileSync(`${out}${name}-sky.f32`, Buffer.from(base64, 'base64'))
console.log('wrote', `${out}${name}-sky.f32`)
await browser.close()
