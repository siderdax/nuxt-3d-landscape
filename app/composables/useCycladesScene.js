import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { useCameraMove } from './useCameraMove'
import * as BufferGeometryUtils from 'three/examples/jsm/utils/BufferGeometryUtils.js'

// ---------- alley layout constants ----------
// alley runs along Z, centered on x=0. walls face at x=±SIDE. z: -16 (far/courtyard) .. +16 (near/entrance)
const SIDE = 2.6      // half alley width
const AL = 32         // alley length

// ---------- canvas texture helpers ----------

function makeCanvas(size, draw) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const ctx = canvas.getContext('2d')
  draw(ctx, canvas)
  const tex = new THREE.CanvasTexture(canvas)
  tex.colorSpace = THREE.SRGBColorSpace
  return tex
}

function makeRadialTexture(size, stops) {
  return makeCanvas(size, (ctx) => {
    const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2)
    for (const [offset, color] of stops) g.addColorStop(offset, color)
    ctx.fillStyle = g
    ctx.fillRect(0, 0, size, size)
  })
}

function toTex(canvas) {
  const t = new THREE.CanvasTexture(canvas)
  t.colorSpace = THREE.SRGBColorSpace
  t.anisotropy = 8
  return t
}

// deterministic hash so shared wall corners get identical jitter (no cracks)
function vhash(x, y, z) {
  const h = Math.sin(x * 12.9898 + y * 78.233 + z * 37.719) * 43758.5453
  return (h - Math.floor(h)) * 2 - 1
}

// ---------- whitewash plaster textures ----------

// limewash wall: mottled white, drip streaks, base grime, hand-darkening
function makePlasterCanvas(S = 1024) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#f4f1ea'
  ctx.fillRect(0, 0, S, S)
  // large soft patches (uneven lime application)
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * S, y = Math.random() * S
    const r = 30 + Math.random() * 110
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    const dark = Math.random() < 0.55
    g.addColorStop(0, dark ? `rgba(190,184,168,${0.10 + Math.random() * 0.16})` : `rgba(255,255,250,${0.12 + Math.random() * 0.2})`)
    g.addColorStop(1, 'rgba(255,255,255,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  // lime streaks dripping downward
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * S
    const y0 = Math.random() * S * 0.8
    const len = 20 + Math.random() * 90
    const w = 1 + Math.random() * 3
    const g = ctx.createLinearGradient(0, y0, 0, y0 + len)
    g.addColorStop(0, `rgba(160,152,132,${0.10 + Math.random() * 0.14})`)
    g.addColorStop(1, 'rgba(160,152,132,0)')
    ctx.fillStyle = g
    ctx.fillRect(x, y0, w, len)
  }
  // fine grain
  for (let i = 0; i < 5000; i++) {
    ctx.fillStyle = Math.random() < 0.5
      ? `rgba(255,255,255,${0.05 + Math.random() * 0.08})`
      : `rgba(120,112,96,${0.03 + Math.random() * 0.06})`
    ctx.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random(), 1 + Math.random())
  }
  // base grime (darker near the ground / hand-touch height)
  const gB = ctx.createLinearGradient(0, S, 0, S - S * 0.16)
  gB.addColorStop(0, 'rgba(96,88,70,0.30)')
  gB.addColorStop(1, 'rgba(96,88,70,0)')
  ctx.fillStyle = gB
  ctx.fillRect(0, S - S * 0.16, S, S * 0.16)
  // soft sun-bleach at the top
  const gT = ctx.createLinearGradient(0, 0, 0, S * 0.12)
  gT.addColorStop(0, 'rgba(255,255,255,0.5)')
  gT.addColorStop(1, 'rgba(255,255,255,0)')
  ctx.fillStyle = gT
  ctx.fillRect(0, 0, S, S * 0.12)
  return c
}

function makePlasterBumpCanvas(S = 512) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#808080'
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 40; i++) {
    const x = Math.random() * S, y = Math.random() * S
    const r = 20 + Math.random() * 80
    const g = ctx.createRadialGradient(x, y, 0, x, y, r)
    g.addColorStop(0, Math.random() < 0.5 ? 'rgba(255,255,255,0.25)' : 'rgba(0,0,0,0.25)')
    g.addColorStop(1, 'rgba(128,128,128,0)')
    ctx.fillStyle = g
    ctx.fillRect(x - r, y - r, r * 2, r * 2)
  }
  for (let i = 0; i < 3000; i++) {
    ctx.fillStyle = Math.random() < 0.5 ? 'rgba(255,255,255,0.14)' : 'rgba(0,0,0,0.14)'
    ctx.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random() * 2, 1 + Math.random() * 2)
  }
  return c
}

// ---------- cobbler's mortar base ----------

function makeMortarCanvas(S = 1024) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#ece6d4'
  ctx.fillRect(0, 0, S, S)
  // grout shadows between stones (irregular web)
  ctx.strokeStyle = 'rgba(120,112,96,0.35)'
  ctx.lineWidth = 3
  for (let i = 0; i < 220; i++) {
    const x = Math.random() * S, y = Math.random() * S
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (Math.random() - 0.5) * 90, y + (Math.random() - 0.5) * 90)
    ctx.stroke()
  }
  for (let i = 0; i < 900; i++) {
    ctx.fillStyle = Math.random() < 0.5
      ? `rgba(120,112,94,${0.05 + Math.random() * 0.08})`
      : `rgba(255,255,255,${0.04 + Math.random() * 0.06})`
    ctx.fillRect(Math.random() * S, Math.random() * S, 1 + Math.random() * 2, 1 + Math.random() * 2)
  }
  return c
}

// ---------- wood ----------

function makeWoodCanvas(base, S = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = base
  ctx.fillRect(0, 0, S, S)
  // grain lines
  for (let i = 0; i < 40; i++) {
    const y = Math.random() * S
    const g = ctx.createLinearGradient(0, y, 0, y + 8)
    g.addColorStop(0, 'rgba(0,0,0,0)')
    g.addColorStop(0.5, `rgba(0,0,0,${0.08 + Math.random() * 0.14})`)
    g.addColorStop(1, 'rgba(0,0,0,0)')
    ctx.fillStyle = g
    ctx.fillRect(0, y, S, 8)
  }
  // knots
  for (let i = 0; i < 12; i++) {
    const x = Math.random() * S, y = Math.random() * S
    ctx.strokeStyle = `rgba(0,0,0,${0.12 + Math.random() * 0.1})`
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.ellipse(x, y, 2 + Math.random() * 5, 1 + Math.random() * 3, Math.random(), 0, Math.PI * 2)
    ctx.stroke()
  }
  // aged patina (darker at the bottom)
  const g = ctx.createLinearGradient(0, 0, 0, S)
  g.addColorStop(0, 'rgba(255,255,255,0.08)')
  g.addColorStop(1, 'rgba(30,18,10,0.45)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  return c
}

// ---------- exposed volcanic stone patch ----------

function makeStonePatchCanvas(S = 256) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  ctx.fillStyle = '#f4f1ea'
  ctx.fillRect(0, 0, S, S)
  // rough basalt blocks, irregular edges (like the T-shaped patch in the photo)
  const shades = ['#8a8378', '#97907f', '#7c766c', '#a29a8c', '#6f6a60']
  for (let i = 0; i < 30; i++) {
    const x = 24 + Math.random() * (S - 64)
    const y = 24 + Math.random() * (S - 64)
    const w = 24 + Math.random() * 44, h = 16 + Math.random() * 34
    ctx.fillStyle = shades[Math.floor(Math.random() * shades.length)]
    ctx.beginPath()
    const pts = 7
    for (let k = 0; k <= pts; k++) {
      const a = (k / pts) * Math.PI * 2
      const r = 1 + Math.random() * 0.35
      const px = x + Math.cos(a) * (w / 2) * r
      const py = y + Math.sin(a) * (h / 2) * r
      if (k === 0) ctx.moveTo(px, py)
      else ctx.lineTo(px, py)
    }
    ctx.closePath()
    ctx.fill()
    for (let j = 0; j < 40; j++) {
      ctx.fillStyle = Math.random() < 0.5 ? 'rgba(0,0,0,0.2)' : 'rgba(255,255,255,0.15)'
      ctx.fillRect(x - w / 2 + Math.random() * w, y - h / 2 + Math.random() * h, 1.5, 1.5)
    }
  }
  // white mortar gaps show through
  ctx.strokeStyle = 'rgba(244,241,234,0.9)'
  ctx.lineWidth = 3
  for (let i = 0; i < 60; i++) {
    const x = Math.random() * S, y = Math.random() * S
    ctx.beginPath()
    ctx.moveTo(x, y)
    ctx.lineTo(x + (Math.random() - 0.5) * 50, y + (Math.random() - 0.5) * 50)
    ctx.stroke()
  }
  return c
}

// ---------- bougainvillea bract + leaf ----------

function makeBractCanvas(S = 64) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  // papery magenta bracts (dense, no bold white center)
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + Math.random() * 0.7
    const px = S / 2 + Math.cos(a) * S * 0.24
    const py = S / 2 + Math.sin(a) * S * 0.24
    const g = ctx.createRadialGradient(px, py, 0, px, py, S * 0.34)
    g.addColorStop(0, 'rgba(236,44,148,0.98)')
    g.addColorStop(0.55, 'rgba(214,28,138,0.92)')
    g.addColorStop(1, 'rgba(180,16,118,0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.ellipse(px, py, S * 0.3, S * 0.22, a, 0, Math.PI * 2)
    ctx.fill()
  }
  // tiny pale true flower center (subtle)
  ctx.fillStyle = 'rgba(255,235,240,0.5)'
  ctx.beginPath()
  ctx.arc(S / 2, S / 2, S * 0.035, 0, Math.PI * 2)
  ctx.fill()
  return c
}

function makeLeafCanvas(S = 32) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  const g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2)
  g.addColorStop(0, 'rgba(110,160,90,0.7)')
  g.addColorStop(0.7, 'rgba(80,130,70,0.45)')
  g.addColorStop(1, 'rgba(60,110,55,0)')
  ctx.fillStyle = g
  ctx.beginPath()
  ctx.ellipse(S / 2, S / 2, S / 2, S * 0.3, 0.5, 0, Math.PI * 2)
  ctx.fill()
  return c
}

// ---------- terracotta ----------

function makeTerracottaCanvas(S = 128) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, S, S)
  g.addColorStop(0, '#a85a38')
  g.addColorStop(0.5, '#96502f')
  g.addColorStop(1, '#7e4226')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  for (let i = 0; i < 40; i++) {
    const y = Math.random() * S
    ctx.fillStyle = `rgba(60,30,16,${0.06 + Math.random() * 0.1})`
    ctx.fillRect(0, y, S, 1 + Math.random() * 2)
  }
  const hl = ctx.createLinearGradient(0, 0, S, 0)
  hl.addColorStop(0, 'rgba(255,220,190,0.25)')
  hl.addColorStop(0.5, 'rgba(255,220,190,0)')
  ctx.fillStyle = hl
  ctx.fillRect(0, 0, S, S)
  return c
}

// open-water gradient: near (canvas bottom) deep blue -> far/horizon (top) hazy light blue
function makeSeaCanvas(S = 256) {
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const ctx = c.getContext('2d')
  const g = ctx.createLinearGradient(0, 0, 0, S)
  g.addColorStop(0, '#8fbdd8')
  g.addColorStop(0.14, '#2f77b4')
  g.addColorStop(0.5, '#1560a8')
  g.addColorStop(1, '#0a3d75')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, S, S)
  // faint scattered wave glints
  for (let i = 0; i < 140; i++) {
    const y = Math.random() * S
    const x = Math.random() * S
    const w = 3 + Math.random() * 18
    ctx.fillStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.06})`
    ctx.fillRect(x, y, w, 1)
  }
  return c
}

// vertical sea backdrop (for the right side alley vista): sky on top, a sharp horizon, sea below
function makeSeaBackCanvas(S = 512) {
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const ctx = c.getContext('2d')
  const H = Math.floor(S * 0.5)
  const sky = ctx.createLinearGradient(0, 0, 0, H)
  sky.addColorStop(0, '#cfe8f4')
  sky.addColorStop(1, '#8fc4e0')
  ctx.fillStyle = sky
  ctx.fillRect(0, 0, S, H)
  const sea = ctx.createLinearGradient(0, H, 0, S)
  sea.addColorStop(0, '#2f77b4')
  sea.addColorStop(0.5, '#1560a8')
  sea.addColorStop(1, '#0a3d75')
  ctx.fillStyle = sea
  ctx.fillRect(0, H, S, S - H)
  ctx.fillStyle = 'rgba(255,255,255,0.45)'
  ctx.fillRect(0, H - 1, S, 2)
  for (let i = 0; i < 220; i++) {
    const y = H + Math.random() * (S - H)
    const x = Math.random() * S
    const w = 3 + Math.random() * 22
    ctx.fillStyle = `rgba(255,255,255,${0.03 + Math.random() * 0.08})`
    ctx.fillRect(x, y, w, 1)
  }
  return c
}

// ---------- scene ----------

export function useCycladesScene(containerRef) {
  let renderer, scene, camera, orbit, frame, stopCameraMove
  let disposed = false
  const texAssets = []

  let bells = null
  let birds = null
  let cat = null
  let swayUniforms = []

  function init() {
    if (!containerRef.value) return
    const container = containerRef.value
    const width = container.clientWidth
    const height = container.clientHeight

    renderer = new THREE.WebGLRenderer({ antialias: true })
    renderer.setSize(width, height)
    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.toneMapping = THREE.ACESFilmicToneMapping
    renderer.toneMappingExposure = 1.18
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFSoftShadowMap
    container.appendChild(renderer.domElement)

    scene = new THREE.Scene()
    scene.background = new THREE.Color(0xcfe4f4)
    scene.fog = new THREE.Fog(0xdcecf7, 40, 200)

    // street-level, nearly level camera with a wide lens so the alley walls
    // converge at ~45° (matching the reference photo's diagonal view)
    camera = new THREE.PerspectiveCamera(68, width / height, 0.1, 600)
    camera.position.set(-0.5, 1.6, 11.0)

    orbit = new OrbitControls(camera, renderer.domElement)
    orbit.target.set(-1.1, 1.9, -6.0)
    orbit.enableDamping = true
    orbit.dampingFactor = 0.05
    orbit.minDistance = 1.5
    orbit.maxDistance = 45
    orbit.maxPolarAngle = Math.PI / 1.92

    // debug: ?cam=x,y,z,tx,ty,tz overrides the camera for verification
    if (typeof window !== 'undefined') {
      const m = new URLSearchParams(window.location.search).get('cam')
      if (m) {
        const p = m.split(',').map(Number)
        if (p.length === 6 && p.every((n) => Number.isFinite(n))) {
          camera.position.set(p[0], p[1], p[2])
          orbit.target.set(p[3], p[4], p[5])
        }
      }
    }
    stopCameraMove = useCameraMove(camera, orbit, 8)

    // ---- lights: bright midday-afternoon sun from the upper right ----
    scene.add(new THREE.AmbientLight(0xfff6ea, 0.5))
    scene.add(new THREE.HemisphereLight(0xdcefff, 0xfff8ec, 0.85))
    const sun = new THREE.DirectionalLight(0xfff3da, 3.0)
    sun.position.set(26, 42, 14)
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    sun.shadow.camera.left = -24
    sun.shadow.camera.right = 24
    sun.shadow.camera.top = 26
    sun.shadow.camera.bottom = -24
    sun.shadow.camera.near = 5
    sun.shadow.camera.far = 120
    sun.shadow.bias = -0.0004
    scene.add(sun)

    // warm bounce light inside the courtyard
    const courtLight = new THREE.PointLight(0xfff0d0, 30, 30, 2)
    courtLight.position.set(0, 5, -17)
    scene.add(courtLight)

    // ---- sky dome + sun disc ----
    {
      const skyGeo = new THREE.SphereGeometry(400, 24, 12)
      const skyMat = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
          top: { value: new THREE.Color(0x7cb0de) },
          mid: { value: new THREE.Color(0xd2e8f6) },
          bot: { value: new THREE.Color(0xf2f8fd) }
        },
        vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
        fragmentShader: `
          varying vec3 vP; uniform vec3 top; uniform vec3 mid; uniform vec3 bot;
          void main(){
            float h = normalize(vP).y;
            vec3 c = h < 0.08 ? mix(bot, mid, smoothstep(-0.15, 0.08, h)) : mix(mid, top, smoothstep(0.08, 0.6, h));
            gl_FragColor = vec4(c, 1.0);
          }`
      })
      scene.add(new THREE.Mesh(skyGeo, skyMat))
      const sunTex = makeRadialTexture(128, [
        [0, 'rgba(255,255,255,1)'],
        [0.25, 'rgba(255,250,235,0.95)'],
        [0.55, 'rgba(255,244,214,0.35)'],
        [1, 'rgba(255,240,200,0)']
      ])
      texAssets.push(sunTex)
      const sunSprite = new THREE.Sprite(new THREE.SpriteMaterial({
        map: sunTex, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false
      }))
      sunSprite.position.set(-190, 190, -160)
      sunSprite.scale.setScalar(120)
      scene.add(sunSprite)
    }

    // ---- build ----
    createGround()
    createSea()
    createBuildings()
    createBellTower()
    createDoors()
    createBlueGate()
    createRooftopDomes()
    createSideAlleys()
    createWindows()
    createBougainvillea()
    createProps()
    createCourt()
    createFauna()

    const onResize = () => {
      const w = container.clientWidth
      const h = container.clientHeight
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setSize(w, h)
    }
    window.addEventListener('resize', onResize)
    dispose.onCleanup = () => {
      window.removeEventListener('resize', onResize)
    }

    // ---- animation ----
    const clock = { last: performance.now() }
    function animate() {
      if (disposed) return
      frame = requestAnimationFrame(animate)
      const now = performance.now()
      const delta = Math.min((now - clock.last) / 1000, 0.05)
      clock.last = now
      const elapsed = clock.last / 1000

      for (const u of swayUniforms) u.value = elapsed
      if (bells) {
        bells.forEach((b, i) => {
          b.group.rotation.x = Math.sin(elapsed * 1.6 + i * 1.7) * 0.12
          b.group.rotation.z = Math.cos(elapsed * 1.3 + i * 2.1) * 0.08
        })
      }
      if (birds) for (const b of birds) updateBird(b, elapsed, delta)
      if (cat) updateCat(cat, elapsed)
      orbit.update()
      renderer.render(scene, camera)
    }
    animate()
  }

  // ---------- ground: cobblestone alley ----------

  function createGround() {
    // land (cliff top) — ends at the sea cliff edge (z = -20); the sea fills everything beyond
    // the base is split into four slabs, leaving a hole for the left side alley's lower terrace (pit)
    const baseMat = new THREE.MeshStandardMaterial({ color: 0xe2dbcb, roughness: 0.96 })
    const addBase = (w, d, x, z) => {
      const g = new THREE.PlaneGeometry(w, d)
      g.rotateX(-Math.PI / 2)
      const m = new THREE.Mesh(g, baseMat)
      m.position.set(x, -0.06, z)
      m.receiveShadow = true
      scene.add(m)
    }
    addBase(139.5, 160, -80.25, 60)   // A: x -150..-10.5
    addBase(155, 160, 72.5, 60)       // B: x -5..150
    addBase(5.5, 21.5, -7.75, -9.25)  // C: x -10.5..-5, z -20..1.5
    addBase(5.5, 131.6, -7.75, 74.2)  // D: x -10.5..-5, z 8.4..140

    const mortarTex = toTex(makeMortarCanvas())
    texAssets.push(mortarTex)
    const mortarMat = new THREE.MeshStandardMaterial({
      map: mortarTex, bumpMap: mortarTex, bumpScale: 0.4,
      color: 0xffffff, roughness: 0.9
    })
    // gently curving street, extended both behind the camera (+z) and into the far town (-z)
    const ST_ZMIN = -19, ST_ZMAX = 40
    const path = new THREE.PlaneGeometry(SIDE * 2 + 2.4, ST_ZMAX - ST_ZMIN, 24, 96)
    path.rotateX(-Math.PI / 2)
    {
      const pos = path.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), z = pos.getZ(i)
        pos.setX(i, x + Math.sin(z * 0.12) * 0.35)
        pos.setY(i, Math.sin(x * 2.1 + z * 1.7) * 0.02 + Math.cos(x * 3.3 - z * 0.9) * 0.015)
      }
      path.computeVertexNormals()
    }
    const pathMesh = new THREE.Mesh(path, mortarMat)
    pathMesh.position.y = -0.02
    pathMesh.receiveShadow = true
    scene.add(pathMesh)

    // instanced rounded basalt cobbles across the full street
    const stoneGeo = new THREE.IcosahedronGeometry(0.09, 1)
    stoneGeo.scale(1, 0.55, 1)
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, metalness: 0.05 })
    const dummy = new THREE.Object3D()
    const color = new THREE.Color()
    const STONES = 2700
    const stones = new THREE.InstancedMesh(stoneGeo, stoneMat, STONES)
    stones.castShadow = true
    stones.receiveShadow = true
    for (let i = 0; i < STONES; i++) {
      const z = ST_ZMIN + 2 + Math.random() * (ST_ZMAX - ST_ZMIN - 4)
      const halfW = SIDE - 0.35
      const x = (Math.random() - 0.5) * halfW * 2
      const s = 0.6 + Math.random() * 0.7
      dummy.position.set(x + Math.sin(z * 0.12) * 0.35, 0.035, z)
      dummy.rotation.set(Math.random() * 0.4 - 0.2, Math.random() * Math.PI, Math.random() * 0.4 - 0.2)
      dummy.scale.set(s, s * (0.8 + Math.random() * 0.4), s * (0.85 + Math.random() * 0.3))
      dummy.updateMatrix()
      stones.setMatrixAt(i, dummy.matrix)
      const v = 0.42 + Math.random() * 0.38
      color.setRGB(v * 1.05, v * 0.99, v * 0.9)
      stones.setColorAt(i, color)
    }
    stones.count = STONES
    stones.instanceMatrix.needsUpdate = true
    if (stones.instanceColor) stones.instanceColor.needsUpdate = true
    scene.add(stones)
  }

  // ---------- sea: the town sits on a cliff above open water ----------

  function createSea() {
    const CLIFF_Z = -20
    // cliff face dropping from the terrace (y = 0) down to below sea level
    const cliff = new THREE.Mesh(
      new THREE.BoxGeometry(300, 9, 1.2),
      new THREE.MeshStandardMaterial({ color: 0xc3b89f, roughness: 0.96 })
    )
    cliff.position.set(0, -4.5, CLIFF_Z - 0.55)
    cliff.receiveShadow = true
    scene.add(cliff)

    // sea surface: deep blue with a gradient toward a hazy horizon (fog-free so it reads at distance)
    const seaTex = toTex(makeSeaCanvas())
    texAssets.push(seaTex)
    const sea = new THREE.Mesh(
      new THREE.PlaneGeometry(900, 480),
      new THREE.MeshStandardMaterial({ map: seaTex, roughness: 0.2, metalness: 0.1, fog: false })
    )
    sea.rotation.x = -Math.PI / 2
    sea.position.set(0, -8, -200)
    scene.add(sea)

    // distant hazy headlands (clusters of low hills) on the water
    const isleMat1 = new THREE.MeshStandardMaterial({ color: 0x5484ad, roughness: 0.95, fog: false })
    const isleMat2 = new THREE.MeshStandardMaterial({ color: 0x658fb2, roughness: 0.95, fog: false })
    const addIsle = (x, z, r, sx, sy, sz, mat) => {
      const m = new THREE.Mesh(new THREE.SphereGeometry(r, 20, 12), mat)
      m.scale.set(sx, sy, sz)
      m.position.set(x, -8 + r * sy, z)
      scene.add(m)
    }
    addIsle(-64, -300, 26, 1.25, 0.4, 0.7, isleMat1)   // left headland (two low hills)
    addIsle(-38, -294, 15, 1.15, 0.34, 0.6, isleMat1)
    addIsle(90, -330, 20, 1.2, 0.4, 0.6, isleMat2)     // right headland
    addIsle(112, -324, 12, 1.05, 0.3, 0.5, isleMat2)

    // a small white yacht on the water
    const yacht = new THREE.Group()
    const hullMat = new THREE.MeshStandardMaterial({ color: 0xf6f4ec, roughness: 0.5, fog: false })
    const hull = new THREE.Mesh(new THREE.BoxGeometry(3.0, 0.7, 1.1), hullMat)
    yacht.add(hull)
    const bow = new THREE.Mesh(new THREE.ConeGeometry(0.5, 1.0, 4), hullMat)
    bow.rotation.z = -Math.PI / 2
    bow.rotation.y = Math.PI / 4
    bow.position.set(1.95, 0, 0)
    yacht.add(bow)
    const mast = new THREE.Mesh(
      new THREE.CylinderGeometry(0.03, 0.03, 2.6, 6),
      new THREE.MeshStandardMaterial({ color: 0x8a7a5c, roughness: 0.6, fog: false })
    )
    mast.position.set(-0.4, 1.3, 0)
    yacht.add(mast)
    const sailShape = new THREE.Shape()
    sailShape.moveTo(0, 0)
    sailShape.lineTo(0, 2.4)
    sailShape.lineTo(1.3, 0.25)
    sailShape.closePath()
    const sail = new THREE.Mesh(
      new THREE.ShapeGeometry(sailShape),
      new THREE.MeshStandardMaterial({ color: 0xfbfaf5, side: THREE.DoubleSide, roughness: 0.7, fog: false })
    )
    sail.position.set(-0.4, 0.4, 0)
    sail.rotation.y = Math.PI / 2
    yacht.add(sail)
    yacht.position.set(22, -7.7, -140)
    yacht.rotation.y = -0.4
    yacht.scale.setScalar(1.4)
    yacht.traverse((o) => { if (o.isMesh) o.castShadow = false })
    scene.add(yacht)
  }

  // ---------- buildings: whitewashed cubist massing ----------

  function createBuildings() {
    const plasterTex = toTex(makePlasterCanvas())
    const plasterBump = toTex(makePlasterBumpCanvas())
    texAssets.push(plasterTex, plasterBump)
    const plasterMat = new THREE.MeshStandardMaterial({
      map: plasterTex, bumpMap: plasterBump, bumpScale: 0.25,
      color: 0xffffff, roughness: 0.92, metalness: 0
    })
    const darkPlaster = new THREE.MeshStandardMaterial({
      map: plasterTex, bumpMap: plasterBump, bumpScale: 0.2,
      color: 0xd8d2c4, roughness: 0.95
    })

    // wall: deterministically warped box (no cracks at shared corners)
    const wall = (w, h, d, x, y, z, mat = plasterMat) => {
      const geo = new THREE.BoxGeometry(w, h, d, 6, 8, 2)
      const pos = geo.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const px = pos.getX(i), py = pos.getY(i), pz = pos.getZ(i)
        pos.setX(i, px + vhash(px, py, pz) * 0.05)
        pos.setY(i, py + vhash(py, pz, px) * 0.05)
        pos.setZ(i, pz + vhash(pz, px, py) * 0.05)
      }
      geo.computeVertexNormals()
      const m = new THREE.Mesh(geo, mat)
      m.position.set(x, y, z)
      m.castShadow = true
      m.receiveShadow = true
      scene.add(m)
      return m
    }
    // bright coping band along the top of a wall
    const coping = (w, d, x, y, z, rotY = 0) => {
      const m = new THREE.Mesh(
        new THREE.BoxGeometry(w + 0.1, 0.12, d + 0.1),
        new THREE.MeshStandardMaterial({ color: 0xfdfcf6, roughness: 0.85 })
      )
      m.position.set(x, y, z)
      m.rotation.y = rotY
      m.castShadow = true
      scene.add(m)
    }

    // left side (face at x = -SIDE): tall house with the blue door + bougainvillea wall
    wall(4.5, 10.5, 9, -4.85, 5.25, -5)          // L1: z -9.5..-0.5
    wall(4.5, 8.5, 7, -4.85, 4.25, 3)            // L2a: z -0.5..6.5 (blue door + tree)
    wall(4.5, 13, 5.5, -4.85, 6.5, -16.25)       // L3: far high house
    wall(4.5, 9.5, 4.5, -4.85, 4.75, -11.5)      // L4: fills the gap
    coping(9, 4.5, -4.85, 10.55, -5)
    coping(7, 4.5, -4.85, 8.55, 3)
    coping(5.5, 4.5, -4.85, 13.05, -16.25)
    // upper floor jutting over the alley (eave)
    wall(1.9, 0.35, 7, -2.75, 8.7, -4)

    // right side (face at x = +SIDE): church wall + bell tower + houses
    wall(4.5, 9, 3, 4.85, 4.5, -9.5)             // R1a: z -11..-8
    wall(4.5, 9, 3, 4.85, 4.5, -2.5)             // R1b: z -4..-1 (stone patch)
    wall(4.5, 7.5, 10, 4.85, 3.75, 4)            // R2: z -1..9 (wooden door)
    wall(4.5, 12, 6, 4.85, 6, -13.5, darkPlaster) // R3: far
    coping(3, 4.5, 4.85, 9.05, -9.5)
    coping(3, 4.5, 4.85, 9.05, -2.5)
    coping(10, 4.5, 4.85, 7.55, 4)
    coping(6, 4.5, 4.85, 12.05, -13.5)

    // the street continues behind the camera (+z) so turning around keeps the town going
    wall(4.5, 9.5, 7.5, -4.85, 4.75, 13.25)        // L5: z 9.5..17
    wall(4.5, 12, 6.5, -4.85, 6, 20.25)            // L6: z 17..23.5
    wall(4.5, 8.5, 7, 4.85, 4.25, 12.5)            // R4: z 9..16
    wall(4.5, 11, 7, 4.85, 5.5, 19.5, darkPlaster) // R5: z 16..23
    coping(7.5, 4.5, -4.85, 9.55, 13.25)
    coping(6.5, 4.5, -4.85, 12.05, 20.25)
    coping(7, 4.5, 4.85, 8.55, 12.5)
    coping(7, 4.5, 4.85, 11.05, 19.5)
    // one more block so the street keeps going behind
    wall(4.5, 10, 6.5, -4.85, 5, 26.75)            // L7: z 23.5..30
    wall(4.5, 9, 6, 4.85, 4.5, 26, darkPlaster)    // R6: z 23..29
    coping(6.5, 4.5, -4.85, 10.05, 26.75)
    coping(6, 4.5, 4.85, 9.05, 26)

    // far end: low side walls framing the courtyard gap
    wall(2.5, 5.0, 0.9, -2.65, 2.5, -15.5)       // C-left
    wall(2.5, 6.0, 0.9, 2.65, 3.0, -15.5)        // C-right
    coping(0.9, 2.5, -2.65, 5.05, -15.5)
    coping(0.9, 2.5, 2.65, 6.05, -15.5)

    // the far end opens onto the sea (see createSea) — no town cluster beyond the cliff
  }

  // ---------- bell tower ----------

  function createBellTower() {
    const g = new THREE.Group()
    const plasterTex = toTex(makePlasterCanvas(512))
    texAssets.push(plasterTex)
    const mat = new THREE.MeshStandardMaterial({ map: plasterTex, color: 0xffffff, roughness: 0.9 })
    const T = (geo, m = mat) => {
      const mesh = new THREE.Mesh(geo, m)
      mesh.castShadow = true
      mesh.receiveShadow = true
      g.add(mesh)
      return mesh
    }
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x2a2c30, roughness: 0.9 })

    // stepped body (narrowing courses)
    T(new THREE.BoxGeometry(2.6, 4.4, 2.6, 4, 6, 4).translate(0, 2.2, 0))
    T(new THREE.BoxGeometry(2.9, 0.5, 2.9, 4, 2, 4).translate(0, 4.65, 0))
    T(new THREE.BoxGeometry(2.2, 3.6, 2.2, 4, 5, 4).translate(0, 6.8, 0))
    T(new THREE.BoxGeometry(2.4, 0.45, 2.4, 4, 2, 4).translate(0, 8.9, 0))
    T(new THREE.BoxGeometry(1.9, 0.3, 1.9).translate(0, 9.25, 0))
    // cross
    const crossMat = new THREE.MeshStandardMaterial({ color: 0xe8e4da, roughness: 0.85 })
    T(new THREE.BoxGeometry(0.1, 1.1, 0.1).translate(0, 9.95, 0), crossMat)
    T(new THREE.BoxGeometry(0.6, 0.1, 0.1).translate(0, 10.25, 0), crossMat)

    // arched opening on the +z face: dark recessed opening + raised frame
    const recessShape = new THREE.Shape()
    recessShape.moveTo(-0.7, 0)
    recessShape.lineTo(0.7, 0)
    recessShape.lineTo(0.7, 0.9)
    recessShape.absarc(0, 0.9, 0.7, 0, Math.PI, false)
    recessShape.closePath()
    const frameShape = new THREE.Shape()
    frameShape.moveTo(-0.82, 0)
    frameShape.lineTo(0.82, 0)
    frameShape.lineTo(0.82, 0.9)
    frameShape.absarc(0, 0.9, 0.82, 0, Math.PI, false)
    frameShape.closePath()
    const holePath = new THREE.Path()
    holePath.moveTo(-0.7, 0)
    holePath.lineTo(0.7, 0)
    holePath.lineTo(0.7, 0.9)
    holePath.absarc(0, 0.9, 0.7, 0, Math.PI, false)
    holePath.closePath()
    frameShape.holes.push(holePath)
    const recess = new THREE.Mesh(new THREE.ShapeGeometry(recessShape), new THREE.MeshStandardMaterial({ color: 0x121216, roughness: 0.95 }))
    recess.position.set(0, 6.05, 1.12)
    g.add(recess)
    const archFrame = new THREE.Mesh(new THREE.ShapeGeometry(frameShape), new THREE.MeshStandardMaterial({ color: 0xece8dd, roughness: 0.8 }))
    archFrame.position.set(0, 6.05, 1.14)
    g.add(archFrame)
    // small niche on the base course (alley side, -x)
    T(new THREE.BoxGeometry(0.12, 0.9, 0.7).translate(-1.31, 2.0, 0.8), darkMat)

    // two bronze bells hanging in the arch
    const bellTex = makeRadialTexture(64, [
      [0, 'rgba(120,90,50,0.9)'],
      [0.7, 'rgba(90,64,34,0.9)'],
      [1, 'rgba(60,40,20,0.9)']
    ])
    texAssets.push(bellTex)
    const bronze = new THREE.MeshStandardMaterial({
      map: bellTex, color: 0xcfa75f, roughness: 0.45, metalness: 0.4,
      emissive: 0x6a4a24, emissiveIntensity: 0.75
    })
    const bellProfile = [
      new THREE.Vector2(0.02, 0.9),
      new THREE.Vector2(0.1, 0.88),
      new THREE.Vector2(0.13, 0.8),
      new THREE.Vector2(0.12, 0.72),
      new THREE.Vector2(0.14, 0.6),
      new THREE.Vector2(0.19, 0.45),
      new THREE.Vector2(0.24, 0.34),
      new THREE.Vector2(0.3, 0.26),
      new THREE.Vector2(0.33, 0.2),
      new THREE.Vector2(0.34, 0.14),
      new THREE.Vector2(0.31, 0.1)
    ]
    const bellGeo = new THREE.LatheGeometry(bellProfile, 18)
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.6, roughness: 0.5 })
    if (!bells) bells = []
    // shared yoke bar across the top of the arch
    const yoke = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.08, 0.1), ironMat)
    yoke.position.set(0, 7.4, 1.18)
    g.add(yoke)
    // two bells hanging from the yoke (pivot at the top so they swing naturally)
    const makeBell = (xOff) => {
      const bg = new THREE.Group()
      bg.position.set(xOff, 7.4, 1.2)
      const bell = new THREE.Mesh(bellGeo, bronze)
      bell.position.y = -0.9
      bell.castShadow = true
      bg.add(bell)
      g.add(bg)
      bells.push({ group: bg })
    }
    makeBell(-0.34)
    makeBell(0.34)
    g.position.set(1.7, 0, -4.5)
    scene.add(g)
  }

  // ---------- doors ----------

  function createDoors() {
    // blue glass door, left wall (front faces +x, into the alley)
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x1568b8, roughness: 0.5, metalness: 0.2 })
    const doorG = new THREE.Group()
    const frame = new THREE.Mesh(new THREE.BoxGeometry(0.14, 2.5, 1.5), blueMat)
    frame.position.set(0, 1.25, 0)
    doorG.add(frame)
    const glass = new THREE.Mesh(
      new THREE.BoxGeometry(0.06, 2.2, 1.2),
      new THREE.MeshStandardMaterial({ color: 0x1c2a30, roughness: 0.15, metalness: 0.6, transparent: true, opacity: 0.8 })
    )
    glass.position.set(0.05, 1.2, 0)
    doorG.add(glass)
    // mullion on the glass
    const mull = new THREE.Mesh(new THREE.BoxGeometry(0.02, 2.2, 0.05), blueMat)
    mull.position.set(0.09, 1.2, 0)
    doorG.add(mull)
    const step = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.16, 1.7),
      new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.8 })
    )
    step.position.set(0.45, 0.08, 0)
    doorG.add(step)
    const handle = new THREE.Mesh(
      new THREE.CylinderGeometry(0.02, 0.02, 0.3, 8),
      new THREE.MeshStandardMaterial({ color: 0xd8c26a, metalness: 0.8, roughness: 0.3 })
    )
    handle.rotation.x = Math.PI / 2
    handle.position.set(0.11, 1.1, 0.5)
    doorG.add(handle)
    doorG.position.set(-SIDE + 0.05, 0, 5.5)
    doorG.traverse((o) => { o.castShadow = true })
    scene.add(doorG)
    // second blue door on the street-continuation (L5 inner face, seen from the street)
    const doorG2 = doorG.clone()
    doorG2.position.set(-SIDE + 0.05, 0, 13)
    scene.add(doorG2)
    // blue door on the far front face (L6, seen when the camera turns around)
    const doorG3 = doorG.clone()
    doorG3.rotation.y = -Math.PI / 2
    doorG3.position.set(-4.0, 0, 23.45)
    scene.add(doorG3)

    // dark wood double door with iron grille, right wall (front faces -x)
    const woodTex = toTex(makeWoodCanvas('#5a3a24'))
    texAssets.push(woodTex)
    const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.7, metalness: 0.05 })
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x23252a, roughness: 0.5, metalness: 0.7 })
    const door2 = new THREE.Group()
    const slab = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.7, 1.9), woodMat)
    slab.position.y = 1.35
    door2.add(slab)
    for (let i = 0; i < 2; i++) {
      const panel = new THREE.Mesh(new THREE.BoxGeometry(0.05, 2.3, 0.8), woodMat)
      panel.position.set(-0.08, 1.35, i === 0 ? -0.48 : 0.48)
      door2.add(panel)
      for (let b = 0; b < 5; b++) {
        const bar = new THREE.Mesh(new THREE.BoxGeometry(0.03, 2.2, 0.03), ironMat)
        bar.position.set(-0.11, 1.35, (i === 0 ? -0.48 : 0.48) + (b - 2) * 0.18)
        door2.add(bar)
      }
      const rail = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.03, 0.8), ironMat)
      rail.position.set(-0.11, 2.2, i === 0 ? -0.48 : 0.48)
      door2.add(rail)
    }
    const handle2 = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.25, 8),
      new THREE.MeshStandardMaterial({ color: 0xc8b050, metalness: 0.8, roughness: 0.35 })
    )
    handle2.position.set(-0.13, 1.3, -0.1)
    door2.add(handle2)
    // stone threshold
    const thr = new THREE.Mesh(
      new THREE.BoxGeometry(0.5, 0.12, 2.1),
      new THREE.MeshStandardMaterial({ color: 0x8a8378, roughness: 0.9 })
    )
    thr.position.set(-0.2, 0.06, 0)
    thr.castShadow = true
    door2.add(thr)
    door2.position.set(SIDE - 0.05, 0, 3.0)
    door2.traverse((o) => { o.castShadow = true })
    scene.add(door2)
  }

  // ---------- blue arched gate + stone steps (ref2b) ----------

  function createBlueGate() {
    const g = new THREE.Group()
    const GZ = 3
    const blueMat = new THREE.MeshStandardMaterial({ color: 0x1c5fa6, roughness: 0.45, metalness: 0.2 })
    const blueWoodTex = toTex(makeWoodCanvas('#1c5fa6'))
    texAssets.push(blueWoodTex)
    const gateMat = new THREE.MeshStandardMaterial({ map: blueWoodTex, roughness: 0.55, metalness: 0.1, color: 0xa6c4ec })
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9a9284, roughness: 0.95 })
    const darkMat = new THREE.MeshStandardMaterial({ color: 0x14181c, roughness: 0.9 })
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd8c26a, metalness: 0.8, roughness: 0.3 })
    // left wall faces +x (into the alley); steps run toward +x, gate face at local x = 0

    // stone staircase: 3 steps rising toward a raised platform at the gate
    const plat = new THREE.Mesh(new THREE.BoxGeometry(1.0, 0.6, 2.6), stoneMat)
    plat.position.set(0.5, 0.3, GZ)
    g.add(plat)
    for (const [sx, sh] of [[1.2, 0.4], [1.6, 0.27], [2.0, 0.14]]) {
      const s = new THREE.Mesh(new THREE.BoxGeometry(0.4, sh, 2.4), stoneMat)
      s.position.set(sx, sh / 2, GZ)
      g.add(s)
    }
    // dark recessed opening behind the gate (reads as a shadowed doorway)
    const recess = new THREE.Mesh(new THREE.BoxGeometry(0.3, 3.4, 1.7), darkMat)
    recess.position.set(-0.08, 1.7, GZ)
    g.add(recess)
    // blue double gate: rectangular body + semicircular top
    const gateBody = new THREE.Mesh(new THREE.BoxGeometry(0.1, 2.5, 1.5), gateMat)
    gateBody.position.set(0.12, 1.25, GZ)
    g.add(gateBody)
    const topShape = new THREE.Shape()
    topShape.absarc(0, 0, 0.75, 0, Math.PI, false)
    topShape.closePath()
    const gateTop = new THREE.Mesh(new THREE.ShapeGeometry(topShape), gateMat)
    gateTop.rotation.y = Math.PI / 2
    gateTop.position.set(0.12, 2.5, GZ)
    g.add(gateTop)
    // center split (double doors) + gold handles
    const split = new THREE.Mesh(new THREE.BoxGeometry(0.12, 2.5, 0.05), darkMat)
    split.position.set(0.15, 1.25, GZ)
    g.add(split)
    for (const hz of [-0.2, 0.2]) {
      const h = new THREE.Mesh(new THREE.SphereGeometry(0.045, 10, 8), goldMat)
      h.position.set(0.18, 1.15, GZ + hz)
      g.add(h)
    }
    // blue arch frame: jambs + lintel + semicircular torus
    for (const jz of [-0.82, 0.82]) {
      const jamb = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.6, 0.2), blueMat)
      jamb.position.set(0.02, 1.3, GZ + jz)
      g.add(jamb)
    }
    const lintel = new THREE.Mesh(new THREE.BoxGeometry(0.16, 0.18, 1.84), blueMat)
    lintel.position.set(0.02, 2.59, GZ)
    g.add(lintel)
    const arch = new THREE.Mesh(new THREE.TorusGeometry(0.82, 0.1, 8, 24, Math.PI), blueMat)
    arch.rotation.y = Math.PI / 2
    arch.position.set(0.02, 2.59, GZ)
    g.add(arch)

    // bougainvillea pots flanking the gate (ref2b)
    const terraTex = toTex(makeTerracottaCanvas())
    texAssets.push(terraTex)
    const bractTex = toTex(makeBractCanvas())
    texAssets.push(bractTex)
    const potProfile = [
      new THREE.Vector2(0.05, 0), new THREE.Vector2(0.16, 0.02), new THREE.Vector2(0.19, 0.1),
      new THREE.Vector2(0.17, 0.24), new THREE.Vector2(0.2, 0.28), new THREE.Vector2(0.19, 0.3)
    ]
    const potGeo = new THREE.LatheGeometry(potProfile, 12)
    const terraMat = new THREE.MeshStandardMaterial({ map: terraTex, roughness: 0.85 })
    for (const pz of [GZ - 1.05, GZ + 1.05]) {
      const p = new THREE.Mesh(potGeo, terraMat)
      p.position.set(0.5, 0.6, pz)
      p.scale.setScalar(1.1)
      g.add(p)
      const fol = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(0.34, 0.34),
        new THREE.MeshStandardMaterial({ map: bractTex, alphaTest: 0.4, side: THREE.DoubleSide, color: 0xe0407a, roughness: 0.8 }),
        50
      )
      const dd = new THREE.Object3D()
      for (let i = 0; i < 50; i++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(0.45)
        dd.position.set(0.5 + v.x, 0.95 + v.y, pz + v.z)
        dd.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
        dd.updateMatrix()
        fol.setMatrixAt(i, dd.matrix)
      }
      fol.count = 50
      fol.instanceMatrix.needsUpdate = true
      fol.castShadow = true
      g.add(fol)
    }

    g.position.set(-SIDE + 0.02, 0, 0)
    g.traverse((o) => { if (o.isMesh) o.castShadow = true })
    scene.add(g)
  }

  // ---------- small rooftop domes (ref2b) ----------

  function createRooftopDomes() {
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd8c26a, metalness: 0.7, roughness: 0.4 })
    const addDome = (x, y, z, r, color) => {
      const base = new THREE.Mesh(
        new THREE.CylinderGeometry(r * 1.05, r * 1.12, 0.3, 20),
        new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.9 })
      )
      base.position.set(x, y + 0.15, z)
      base.castShadow = true
      scene.add(base)
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(r, 20, 12, 0, Math.PI * 2, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color, roughness: 0.5, metalness: 0.1 })
      )
      dome.scale.y = 0.9
      dome.position.set(x, y + 0.3, z)
      dome.castShadow = true
      scene.add(dome)
      const fin = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.35, 8), goldMat)
      fin.position.set(x, y + 0.3 + r * 0.9 + 0.08, z)
      scene.add(fin)
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.06, 10, 8), goldMat)
      orb.position.set(x, y + 0.3 + r * 0.9 + 0.3, z)
      scene.add(orb)
    }
    addDome(4.85, 7.5, 5.5, 0.55, 0x2f6fb0)    // blue dome over the blue-gate house (R2)
    addDome(-4.85, 8.5, 5.0, 0.5, 0xb0503a)    // red dome on L2
    addDome(4.85, 12.0, -13.5, 0.5, 0xf0ece2)  // white dome on R3
    addDome(-4.85, 12.0, 20.25, 0.5, 0x2f6fb0) // blue dome on L6
  }

  // ---------- side alleys: left (ref2a descending stairs) + right (ref3a cliff vista) ----------

  function createSideAlleys() {
    const plasterTex = toTex(makePlasterCanvas())
    texAssets.push(plasterTex)
    const plasterMat = new THREE.MeshStandardMaterial({ map: plasterTex, color: 0xffffff, roughness: 0.92 })
    const stoneMat = new THREE.MeshStandardMaterial({ color: 0xd8d2c4, roughness: 0.9 })
    const floorMat = new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.95 })

    // ================= LEFT side alley (ref2a) =================
    // opening in the left wall (L2a ends z=6.5, L5 starts z=9.5) -> gap z 6.5..9.5
    // open corridor (ground) + curved descending stone stairs into a sunken terrace + blue door
    const AX0 = -2.6, AX1 = -5.0, AZ0 = 6.5, AZ1 = 9.5   // corridor bounds
    const ccx = (AX0 + AX1) / 2, ccz = (AZ0 + AZ1) / 2
    const cpw = AX0 - AX1, cpz = AZ1 - AZ0
    // corridor floor (ground level)
    const cf = new THREE.Mesh(new THREE.PlaneGeometry(cpw, cpz), floorMat)
    cf.rotation.x = -Math.PI / 2
    cf.position.set(ccx, 0.02, ccz)
    cf.receiveShadow = true
    scene.add(cf)
    // corridor walls (north z=9.5, south z=6.5), open to the sky
    for (const wz of [AZ0, AZ1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(cpw, 3.2, 0.4, 6, 4, 1), plasterMat)
      w.position.set(ccx, 1.6, wz)
      w.castShadow = true; w.receiveShadow = true
      scene.add(w)
    }
    // sunken terrace (trench) floor — matches the hole left in the base ground (x -10.5..-5, z 1.5..8.4)
    const TRENCH = { x0: -10.5, x1: -5.0, z0: 1.5, z1: 8.4, y: -1.8 }
    const tFloor = new THREE.Mesh(new THREE.PlaneGeometry(TRENCH.x1 - TRENCH.x0, TRENCH.z1 - TRENCH.z0), floorMat)
    tFloor.rotation.x = -Math.PI / 2
    tFloor.position.set((TRENCH.x0 + TRENCH.x1) / 2, TRENCH.y + 0.02, (TRENCH.z0 + TRENCH.z1) / 2)
    tFloor.receiveShadow = true
    scene.add(tFloor)
    // trench walls (west x=-10.5 with door, north z=1.5, south z=8.4); east open to the corridor
    const tw = (w, h, d, x, y, z) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, 4, 4, 2), plasterMat)
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true
      scene.add(m)
    }
    const tH = 2.85, tcy = TRENCH.y + tH / 2
    const tcx = (TRENCH.x0 + TRENCH.x1) / 2, tcz = (TRENCH.z0 + TRENCH.z1) / 2
    tw(0.4, tH, TRENCH.z1 - TRENCH.z0, TRENCH.x0, tcy, tcz)   // west wall (door)
    tw(TRENCH.x1 - TRENCH.x0, tH, 0.4, tcx, tcy, TRENCH.z0)   // north wall
    tw(TRENCH.x1 - TRENCH.x0, tH, 0.4, tcx, tcy, TRENCH.z1)   // south wall
    // curved descending stairs (corridor y=0 -> trench y=-1.8), run toward (-x, -z)
    // solid stone mass: every step extends down to the trench floor
    const ST_N = 9
    const stYaw = Math.atan2(-3.5, -4.5)
    for (let i = 0; i < ST_N; i++) {
      const t = i / (ST_N - 1)
      const sx = -5.0 - 3.5 * t
      const sz = 7.5 - 4.5 * t
      const top = TRENCH.y * t
      const bot = TRENCH.y - 0.1
      const h = Math.max(0.1, top - bot)
      const step = new THREE.Mesh(new THREE.BoxGeometry(2.0, h, 0.8), stoneMat)
      step.position.set(sx, bot + h / 2, sz)
      step.rotation.y = stYaw
      step.castShadow = true; step.receiveShadow = true
      scene.add(step)
    }
    // blue arched door on the west wall
    const dg = new THREE.Group()
    const dFrame = new THREE.Mesh(new THREE.BoxGeometry(0.16, 2.1, 1.3), new THREE.MeshStandardMaterial({ color: 0x1c5fa6, roughness: 0.45, metalness: 0.2 }))
    dFrame.position.set(0.2, 1.05, 0)
    dg.add(dFrame)
    const dTop = new THREE.Shape()
    dTop.absarc(0, 0, 0.65, 0, Math.PI, false)
    dTop.closePath()
    const dArch = new THREE.Mesh(new THREE.ShapeGeometry(dTop), new THREE.MeshStandardMaterial({ color: 0x1c5fa6, roughness: 0.45, metalness: 0.2 }))
    dArch.rotation.y = Math.PI / 2
    dArch.position.set(0.2, 2.1, 0)
    dg.add(dArch)
    const dGlass = new THREE.Mesh(new THREE.BoxGeometry(0.06, 1.8, 1.0), new THREE.MeshStandardMaterial({ color: 0x16242c, roughness: 0.2, metalness: 0.5, transparent: true, opacity: 0.8 }))
    dGlass.position.set(0.28, 0.95, 0)
    dg.add(dGlass)
    dg.position.set(TRENCH.x0, TRENCH.y, 4.5)
    scene.add(dg)

    // ================= RIGHT side alley (ref3a): cliffside vista =================
    // opening in the right wall (R1a ends z=-8, R1b starts z=-4) -> gap z -8..-4
    // short alley -> a raised cliff with a cascading white town, blue domes, bell tower + sea backdrop
    const RX0 = 2.6, RX1 = 6.0, RZ0 = -10.5, RZ1 = -4   // alley bounds (open end faces the cliff court)
    const rcx = (RX0 + RX1) / 2, rcz = (RZ0 + RZ1) / 2
    const rw = RX1 - RX0, rz = RZ1 - RZ0
    // alley floor
    const rf = new THREE.Mesh(new THREE.PlaneGeometry(rw, rz), floorMat)
    rf.rotation.x = -Math.PI / 2
    rf.position.set(rcx, 0.02, rcz)
    rf.receiveShadow = true
    scene.add(rf)
    // alley walls (north z=-8, south z=-4)
    for (const wz of [RZ0, RZ1]) {
      const w = new THREE.Mesh(new THREE.BoxGeometry(rw, 3.6, 0.4, 5, 4, 1), plasterMat)
      w.position.set(rcx, 1.8, wz)
      w.castShadow = true; w.receiveShadow = true
      scene.add(w)
    }
    // the raised cliff (the vista platform) — warm stone, distinct from the white town
    const CLIFFT = 5.0
    const cliffMat = new THREE.MeshStandardMaterial({ color: 0xc3b89f, roughness: 0.95 })
    const cliff = new THREE.Mesh(new THREE.BoxGeometry(7, CLIFFT, 20, 4, 2, 6), cliffMat)
    cliff.position.set(11.5, CLIFFT / 2, -5)
    cliff.castShadow = true; cliff.receiveShadow = true
    scene.add(cliff)
    // stepped terrace descending toward the alley so the town cascades (sheer wall is hidden)
    const terrace = new THREE.Mesh(new THREE.BoxGeometry(2.6, 2.4, 8, 2, 1, 3), cliffMat)
    terrace.position.set(7.3, 1.2, -6)
    terrace.castShadow = true; terrace.receiveShadow = true
    scene.add(terrace)
    // solid stone steps from the alley floor up to the terrace
    for (let i = 1; i <= 4; i++) {
      const st = new THREE.Mesh(new THREE.BoxGeometry(0.45, 2.4 - 0.6 * i, 2.6, 1, 2, 2), cliffMat)
      st.position.set(5.95 - 0.45 * i, (2.4 - 0.6 * i) / 2, -5.5)
      st.castShadow = true; st.receiveShadow = true
      scene.add(st)
    }
    // cascading white buildings on the cliff (different heights)
    const bld = (w, h, d, x, y, z, mat = plasterMat) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d, 4, 4, 2), mat)
      m.position.set(x, y, z); m.castShadow = true; m.receiveShadow = true
      scene.add(m)
    }
    const domes = new THREE.MeshStandardMaterial({ color: 0x2f6fb0, roughness: 0.5, metalness: 0.1 })
    const addVistaDome = (x, y, z, r) => {
      const dome = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), domes)
      dome.position.set(x, y, z)
      dome.castShadow = true
      scene.add(dome)
      const orb = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.6, roughness: 0.3 }))
      orb.position.set(x, y + r + 0.06, z)
      scene.add(orb)
    }
    const terraMat = new THREE.MeshStandardMaterial({ color: 0xc0622a, roughness: 0.85 })
    const winMat = new THREE.MeshStandardMaterial({ color: 0x1d3a4a, roughness: 0.4, metalness: 0.3 })
    // white town massing (cascading) with small dark windows on the alley-facing side
    const addVistaHouse = (w, h, d, x, y, z) => {
      bld(w, h, d, x, y, z)
      const rows = Math.max(1, Math.floor(h / 1.3))
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < 2; c++) {
          const win = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.55, 0.08), winMat)
          win.position.set(x - w / 2 + 0.5 + c * (w - 1.0), y - h / 2 + 0.7 + r * 1.3, z - d / 2 - 0.02)
          scene.add(win)
        }
      }
    }
    addVistaHouse(2.6, 3.5, 2.6, 9.5, CLIFFT + 1.75, -10)
    addVistaHouse(2.6, 4.5, 3.0, 12, CLIFFT + 2.25, -7)
    addVistaHouse(3.0, 5.5, 3.0, 14.5, CLIFFT + 2.75, -11)
    addVistaHouse(2.6, 3.0, 2.6, 10.5, CLIFFT + 1.5, -13.5)
    addVistaHouse(2.6, 4.0, 3.0, 13.5, CLIFFT + 2.0, -3.5)
    addVistaHouse(2.4, 3.2, 2.4, 11.2, CLIFFT + 1.6, -4.2)
    // small houses on the lower terrace (first tier seen from the alley)
    addVistaHouse(2.2, 2.0, 2.2, 7.3, 2.4 + 1.0, -5.0)
    addVistaHouse(2.0, 1.6, 2.0, 7.2, 2.4 + 0.8, -7.4)
    // two blue domes
    addVistaDome(12, CLIFFT + 4.5, -7, 0.95)
    addVistaDome(14.5, CLIFFT + 5.5, -11, 1.05)
    // orange (terracotta) bell tower
    const tower = new THREE.Group()
    const tBody = new THREE.Mesh(new THREE.BoxGeometry(1.4, 6.5, 1.4, 3, 6, 3), terraMat)
    tBody.position.y = 3.25
    tower.add(tBody)
    const tTop = new THREE.Mesh(new THREE.CylinderGeometry(0.95, 1.05, 0.7, 10), new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.8 }))
    tTop.position.y = 6.85
    tower.add(tTop)
    const tDome = new THREE.Mesh(new THREE.SphereGeometry(0.9, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), domes)
    tDome.position.y = 7.2
    tower.add(tDome)
    const tOrb = new THREE.Mesh(new THREE.SphereGeometry(0.08, 8, 6), new THREE.MeshStandardMaterial({ color: 0xc9a227, metalness: 0.6, roughness: 0.3 }))
    tOrb.position.y = 8.15
    tower.add(tOrb)
    // bell arch (dark opening) on the tower face toward the alley
    const tArch = new THREE.Mesh(new THREE.BoxGeometry(0.5, 1.1, 0.3), new THREE.MeshStandardMaterial({ color: 0x2a1a10, roughness: 0.9 }))
    tArch.position.set(0, 4.6, -0.72)
    tower.add(tArch)
    tower.position.set(14.6, CLIFFT, -4.5)
    tower.castShadow = true
    scene.add(tower)
    // sea backdrop: a large vertical plane with sky + horizon + sea, behind the cliff
    const seaTex = toTex(makeSeaBackCanvas())
    texAssets.push(seaTex)
    const seaBack = new THREE.Mesh(
      new THREE.PlaneGeometry(50, 24),
      new THREE.MeshStandardMaterial({ map: seaTex, roughness: 0.4, metalness: 0.0, fog: false })
    )
    seaBack.rotation.y = -Math.PI / 2
    seaBack.position.set(21, 5, -5)
    scene.add(seaBack)
  }

  // ---------- windows with hinged shutters ----------

  function createWindows() {
    const woodTex = toTex(makeWoodCanvas('#7a4a2a'))
    texAssets.push(woodTex)
    const frameMat = new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.85 })
    const glassMat = new THREE.MeshStandardMaterial({ color: 0x22343c, roughness: 0.2, metalness: 0.5, transparent: true, opacity: 0.85 })
    const slatMat = new THREE.MeshStandardMaterial({ map: woodTex, color: 0xb06a44, roughness: 0.7 })

    // hinged shutter: back + slats, hinged at x=0, opens toward the alley (-z local)
    const makeShutter = (w, h, side) => {
      const s = new THREE.Group()
      const back = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.03), slatMat)
      back.position.x = -side * w / 2
      s.add(back)
      const slats = Math.floor(h / 0.14)
      for (let i = 0; i < slats; i++) {
        const slat = new THREE.Mesh(new THREE.BoxGeometry(w - 0.06, 0.09, 0.045), slatMat)
        slat.position.set(-side * (w / 2 - 0.03), -h / 2 + (i + 0.5) * (h / slats), -0.035)
        slat.rotation.x = 0.5
        s.add(slat)
      }
      s.position.x = side * (w / 2 - 0.02)
      s.rotation.y = -side * (Math.random() < 0.25 ? 0.95 : 0.08)
      return s
    }

    const makeWindow = (x, y, z, rotY, w = 0.9, h = 1.1, shut = true) => {
      const g = new THREE.Group()
      const frame = new THREE.Mesh(new THREE.BoxGeometry(w + 0.24, h + 0.24, 0.1), frameMat)
      g.add(frame)
      const glass = new THREE.Mesh(new THREE.BoxGeometry(w, h, 0.05), glassMat)
      glass.position.z = -0.03
      g.add(glass)
      // mullion cross
      const mv = new THREE.Mesh(new THREE.BoxGeometry(0.05, h, 0.02), frameMat)
      mv.position.z = -0.06
      g.add(mv)
      const mh = new THREE.Mesh(new THREE.BoxGeometry(w, 0.05, 0.02), frameMat)
      mh.position.z = -0.06
      g.add(mh)
      // sill (juts into the alley)
      const sill = new THREE.Mesh(new THREE.BoxGeometry(w + 0.4, 0.08, 0.18), frameMat)
      sill.position.set(0, -h / 2 - 0.04, -0.06)
      g.add(sill)
      if (shut) {
        g.add(makeShutter(w, h, -1))
        g.add(makeShutter(w, h, 1))
      }
      g.position.set(x, y, z)
      g.rotation.y = rotY
      g.traverse((o) => { o.castShadow = true })
      scene.add(g)
    }

    // left wall windows (face +x → rotY = -PI/2)
    makeWindow(-SIDE + 0.02, 5.2, -2.5, -Math.PI / 2)
    makeWindow(-SIDE + 0.02, 8.2, -6, -Math.PI / 2, 0.7, 0.85, false)
    makeWindow(-SIDE + 0.02, 6.9, -7.5, -Math.PI / 2, 1.1, 1.3)
    // upper window behind the bougainvillea (red shutters from the photo)
    makeWindow(-SIDE + 0.02, 7.2, 5.5, -Math.PI / 2, 1.0, 1.2)
    // right wall windows (face -x → rotY = +PI/2)
    makeWindow(SIDE - 0.02, 5.0, -8.5, Math.PI / 2)
    makeWindow(SIDE - 0.02, 3.4, -10.5, Math.PI / 2, 0.7, 0.7, false)

    // windows on the street-continuation buildings behind the camera (+z)
    makeWindow(-SIDE + 0.02, 5.0, 12, -Math.PI / 2)
    makeWindow(-SIDE + 0.02, 5.0, 14.5, -Math.PI / 2, 0.8, 1.0)
    makeWindow(-SIDE + 0.02, 4.5, 19, -Math.PI / 2)
    makeWindow(-SIDE + 0.02, 7.6, 21.5, -Math.PI / 2, 0.8, 1.0, false)
    makeWindow(SIDE - 0.02, 4.2, 11, Math.PI / 2)
    makeWindow(SIDE - 0.02, 4.2, 13.5, Math.PI / 2, 0.8, 1.0)
    makeWindow(SIDE - 0.02, 5.0, 18.5, Math.PI / 2)
    makeWindow(SIDE - 0.02, 7.2, 21, Math.PI / 2, 0.8, 1.0, false)
    makeWindow(-SIDE + 0.02, 4.8, 26, -Math.PI / 2)
    makeWindow(-SIDE + 0.02, 4.8, 28.5, -Math.PI / 2, 0.8, 1.0)
    makeWindow(SIDE - 0.02, 4.5, 25.5, Math.PI / 2)
    makeWindow(SIDE - 0.02, 4.5, 27.8, Math.PI / 2, 0.8, 1.0)
    // front faces (facing +z, seen when the camera turns around) → rotY = PI
    makeWindow(-4.0, 5.0, 23.5, Math.PI, 1.0, 1.2)
    makeWindow(4.0, 5.5, 23.0, Math.PI)
    makeWindow(-4.0, 7.8, 20.25, Math.PI, 0.7, 0.9, false)
    makeWindow(4.2, 5.0, 29.05, Math.PI, 1.0, 1.2)

    // arched-top window above the wooden door (photo detail)
    {
      const g = new THREE.Group()
      const fr = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.7, 0.1), frameMat)
      g.add(fr)
      const ar = new THREE.Mesh(
        new THREE.CylinderGeometry(0.25, 0.25, 0.1, 14, 1, false, 0, Math.PI).rotateZ(Math.PI / 2).rotateY(Math.PI / 2),
        frameMat
      )
      ar.position.y = 0.35
      g.add(ar)
      const gl = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.6, 0.05), glassMat)
      gl.position.z = -0.04
      g.add(gl)
      g.position.set(SIDE - 0.05, 4.1, 3.0)
      g.rotation.y = Math.PI / 2
      g.traverse((o) => { o.castShadow = true })
      scene.add(g)
    }

    // small cross-shaped vent on the far right courtyard wall (photo detail)
    {
      const vMat = new THREE.MeshStandardMaterial({ color: 0x3a3c40, roughness: 0.8 })
      const cv = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.06), vMat)
      cv.position.set(1.9, 5.2, -15.0)
      scene.add(cv)
      const ch = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.06, 0.4), vMat)
      ch.position.set(1.9, 5.32, -15.0)
      scene.add(ch)
    }
  }

  // ---------- bougainvillea ----------

  // GPU wind sway for instanced petal/leaf materials
  function addSway(material) {
    material.onBeforeCompile = (shader) => {
      shader.uniforms.uTime = { value: 0 }
      swayUniforms.push(shader.uniforms.uTime)
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uTime;')
        .replace('#include <begin_vertex>', `#include <begin_vertex>
          #ifdef USE_INSTANCING
            vec3 ipos = vec3(instanceMatrix[3][0], instanceMatrix[3][1], instanceMatrix[3][2]);
            float ph = ipos.x * 1.7 + ipos.z * 2.3;
            transformed.x += sin(uTime * 1.3 + ph) * 0.05 * (0.6 + ipos.y * 0.08);
            transformed.z += cos(uTime * 1.1 + ph * 1.3) * 0.04 * (0.6 + ipos.y * 0.08);
            transformed.y += sin(uTime * 2.1 + ph) * 0.02;
          #endif`)
    }
  }

  function createBougainvillea() {
    const g = new THREE.Group()
    const trunkMat = new THREE.MeshStandardMaterial({ color: 0x6b5744, roughness: 0.95 })
    // gnarled trunk in the left foreground, rising past the blue door
    const pts = [
      new THREE.Vector3(-1.5, 0.2, 9.0),
      new THREE.Vector3(-1.42, 1.5, 8.7),
      new THREE.Vector3(-1.5, 2.8, 9.3),
      new THREE.Vector3(-1.36, 4.2, 8.8),
      new THREE.Vector3(-1.44, 5.8, 9.2),
      new THREE.Vector3(-1.3, 7.8, 8.9)
    ]
    const curve = new THREE.CatmullRomCurve3(pts)
    const trunk = new THREE.Mesh(new THREE.TubeGeometry(curve, 32, 0.13, 8, false), trunkMat)
    trunk.castShadow = true
    g.add(trunk)
    // root flare at the base
    const flare = new THREE.Mesh(new THREE.ConeGeometry(0.55, 0.5, 8), trunkMat)
    flare.scale.set(1, 1, 1.6)
    flare.position.set(-1.5, 0.12, 9.0)
    flare.castShadow = true
    g.add(flare)
    // a couple of low side branches hugging the wall
    for (const [by, bx, bz] of [[1.2, -0.5, 0.3], [2.4, -0.7, -0.4]]) {
      const bp = curve.getPointAt(by / 8)
      const side = new THREE.Mesh(
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
          bp, bp.clone().add(new THREE.Vector3(bx, 0.4, bz))
        ]), 8, 0.09, 6, false), trunkMat
      )
      side.castShadow = true
      g.add(side)
    }

    // branches reaching out over the alley
    const branchDirs = [
      new THREE.Vector3(1, 0.5, 0.4), new THREE.Vector3(0.7, 0.7, -0.5),
      new THREE.Vector3(0.4, 0.9, 0.8), new THREE.Vector3(0.9, 0.3, -0.8)
    ]
    const branchEnds = []
    for (let i = 0; i < 4; i++) {
      const t = 0.55 + i * 0.13
      const p = curve.getPointAt(t)
      const dir = branchDirs[i].clone().normalize()
      const bc = new THREE.CatmullRomCurve3([
        p,
        p.clone().add(dir.clone().multiplyScalar(1.4)),
        p.clone().add(dir.clone().multiplyScalar(3.0)).add(new THREE.Vector3(0.4, 0.8, (Math.random() - 0.5)))
      ])
      const br = new THREE.Mesh(new THREE.TubeGeometry(bc, 12, Math.max(0.03, 0.05 - i * 0.006), 6, false), trunkMat)
      br.castShadow = true
      g.add(br)
      branchEnds.push(bc.getPoint(1))
    }
    const apex = curve.getPoint(1)

    // canopy centers: hugging the left wall + draping down into the alley (like the photo)
    const centers = []
    const push = (x, y, z, r) => centers.push({ x, y, z, r })
    push(apex.x + 0.5, apex.y - 1.6, apex.z, 1.9)
    for (const e of branchEnds) push(Math.min(e.x, 0.5), e.y - 0.6, e.z, 1.2)
    push(-1.9, 6.6, 8.0, 1.9)
    push(-1.4, 5.2, 9.6, 1.7)
    push(-0.7, 5.8, 8.4, 2.0)
    push(-0.2, 4.4, 9.2, 1.6)
    push(-1.7, 3.8, 10.0, 1.4)
    push(-0.9, 3.4, 8.6, 1.4)
    push(-2.1, 4.8, 9.0, 1.5)
    push(0.1, 4.8, 9.6, 1.4)
    const rSum = centers.reduce((s, c) => s + c.r, 0)

    // petal bracts: instanced textured quads with per-instance magenta variation
    const bractTex = toTex(makeBractCanvas())
    const leafTex = toTex(makeLeafCanvas())
    texAssets.push(bractTex, leafTex)
    const bractMat = new THREE.MeshStandardMaterial({
      map: bractTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.7,
      emissive: 0xd8207a, emissiveIntensity: 0.18
    })
    addSway(bractMat)
    const PETALS = 7200
    const bractGeo = new THREE.PlaneGeometry(0.15, 0.15)
    const bracts = new THREE.InstancedMesh(bractGeo, bractMat, PETALS)
    bracts.castShadow = true
    const dummy = new THREE.Object3D()
    const col = new THREE.Color()
    let pi = 0
    for (const c of centers) {
      const share = Math.floor(PETALS * (c.r / rSum))
      for (let i = 0; i < share && pi < PETALS; i++, pi++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(c.r * (0.15 + Math.random() * 0.9))
        dummy.position.set(c.x + v.x, c.y + v.y * 0.8, c.z + v.z)
        dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
        dummy.scale.setScalar(0.7 + Math.random() * 0.9)
        dummy.updateMatrix()
        bracts.setMatrixAt(pi, dummy.matrix)
        col.setHSL(0.91 + Math.random() * 0.06, 0.85, 0.45 + Math.random() * 0.25)
        bracts.setColorAt(pi, col)
      }
    }
    while (pi < PETALS) {
      const c = centers[pi % centers.length]
      dummy.position.set(c.x + (Math.random() - 0.5) * c.r * 2, c.y + (Math.random() - 0.5) * c.r * 1.6, c.z + (Math.random() - 0.5) * c.r * 2)
      dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
      dummy.scale.setScalar(0.7 + Math.random() * 0.9)
      dummy.updateMatrix()
      bracts.setMatrixAt(pi, dummy.matrix)
      col.setHSL(0.93, 0.85, 0.5)
      bracts.setColorAt(pi, col)
      pi++
    }
    bracts.count = PETALS
    bracts.instanceMatrix.needsUpdate = true
    if (bracts.instanceColor) bracts.instanceColor.needsUpdate = true
    g.add(bracts)

    // leaf layer under the flowers
    const leafMat = new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8 })
    addSway(leafMat)
    const LEAVES = 1200
    const leaves = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.1, 0.1), leafMat, LEAVES)
    leaves.castShadow = true
    let li = 0
    for (const c of centers) {
      const share = Math.floor(LEAVES * (c.r / rSum))
      for (let i = 0; i < share && li < LEAVES; i++, li++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(c.r * (0.7 + Math.random() * 0.4))
        dummy.position.set(c.x + v.x, c.y + v.y * 0.85, c.z + v.z)
        dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
        dummy.scale.setScalar(0.8 + Math.random() * 0.8)
        dummy.updateMatrix()
        leaves.setMatrixAt(li, dummy.matrix)
      }
    }
    while (li < LEAVES) {
      const c = centers[li % centers.length]
      dummy.position.set(c.x + (Math.random() - 0.5) * c.r * 2, c.y + (Math.random() - 0.5) * c.r * 1.6, c.z + (Math.random() - 0.5) * c.r * 2)
      dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
      dummy.updateMatrix()
      leaves.setMatrixAt(li, dummy.matrix)
      li++
    }
    leaves.count = LEAVES
    leaves.instanceMatrix.needsUpdate = true
    g.add(leaves)

    scene.add(g)
  }

  // ---------- props ----------

  function createProps() {
    // stone patch on the right wall (the T-shaped one from the photo)
    const stoneTex = toTex(makeStonePatchCanvas())
    texAssets.push(stoneTex)
    const patch = new THREE.Mesh(
      new THREE.PlaneGeometry(1.4, 3.2, 8, 18),
      new THREE.MeshStandardMaterial({ map: stoneTex, bumpMap: stoneTex, bumpScale: 0.3, roughness: 0.95 })
    )
    {
      const pos = patch.geometry.attributes.position
      for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) + (Math.random() - 0.5) * 0.08)
      patch.geometry.computeVertexNormals()
    }
    patch.position.set(SIDE - 0.03, 2.6, -1.2)
    patch.rotation.y = -Math.PI / 2
    scene.add(patch)

    // white balustrade: on the courtyard gap edges + courtyard back wall
    const balMat = new THREE.MeshStandardMaterial({ color: 0xf2efe6, roughness: 0.85 })
    const balusterProfile = [
      new THREE.Vector2(0.06, 0), new THREE.Vector2(0.075, 0.05), new THREE.Vector2(0.05, 0.12),
      new THREE.Vector2(0.065, 0.2), new THREE.Vector2(0.05, 0.28), new THREE.Vector2(0.07, 0.34),
      new THREE.Vector2(0.055, 0.4)
    ]
    const balusterGeo = new THREE.LatheGeometry(balusterProfile, 10)
    const railMat = balMat
    const addBalustrade = (x0, z0, x1, z1, y, n) => {
      const m = new THREE.InstancedMesh(balusterGeo, railMat, n)
      const d = new THREE.Object3D()
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1)
        d.position.set(x0 + (x1 - x0) * t, y, z0 + (z1 - z0) * t)
        d.rotation.set(0, 0, 0)
        d.scale.setScalar(1)
        d.updateMatrix()
        m.setMatrixAt(i, d.matrix)
      }
      m.count = n
      m.instanceMatrix.needsUpdate = true
      m.castShadow = true
      scene.add(m)
      const len = Math.hypot(x1 - x0, z1 - z0)
      const rail = new THREE.Mesh(new THREE.BoxGeometry(len + 0.1, 0.07, 0.09), railMat)
      rail.position.set((x0 + x1) / 2, y + 0.42, (z0 + z1) / 2)
      if (Math.abs(x1 - x0) > Math.abs(z1 - z0)) rail.rotation.y = 0
      else rail.rotation.y = Math.PI / 2
      rail.castShadow = true
      scene.add(rail)
    }
    // cliff-edge balustrade: low stone base + white balusters overlooking the sea
    const cliffBase = new THREE.Mesh(
      new THREE.BoxGeometry(11.4, 0.5, 0.16),
      new THREE.MeshStandardMaterial({ color: 0xd8d2c2, roughness: 0.9 })
    )
    cliffBase.position.set(0, 0.25, -19.85)
    cliffBase.castShadow = true
    cliffBase.receiveShadow = true
    scene.add(cliffBase)
    addBalustrade(-5.45, -19.85, 5.45, -19.85, 0.5, 17)

    // terracotta pot + topiary on a pedestal (right side, photo)
    const terraTex = toTex(makeTerracottaCanvas())
    texAssets.push(terraTex)
    const terraMat = new THREE.MeshStandardMaterial({ map: terraTex, roughness: 0.85 })
    const potProfile = [
      new THREE.Vector2(0.05, 0), new THREE.Vector2(0.16, 0.02), new THREE.Vector2(0.19, 0.1),
      new THREE.Vector2(0.17, 0.24), new THREE.Vector2(0.2, 0.28), new THREE.Vector2(0.19, 0.3)
    ]
    const potGeo = new THREE.LatheGeometry(potProfile, 14)
    const leafTex = toTex(makeLeafCanvas())
    texAssets.push(leafTex)
    const topMat = new THREE.MeshStandardMaterial({
      map: leafTex, alphaTest: 0.4, side: THREE.DoubleSide, color: 0x3f7a45, roughness: 0.8
    })
    const addPottedTree = (x, y, z, s = 1) => {
      const p = new THREE.Mesh(potGeo, terraMat)
      p.position.set(x, y, z)
      p.scale.setScalar(s)
      p.castShadow = true
      scene.add(p)
      const stem = new THREE.Mesh(
        new THREE.CylinderGeometry(0.02, 0.03, 0.7, 6),
        new THREE.MeshStandardMaterial({ color: 0x4a3a2a, roughness: 0.9 })
      )
      stem.position.set(x, y + 0.55 * s, z)
      stem.castShadow = true
      scene.add(stem)
      const tuft = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.3, 0.3), topMat, 60)
      const d = new THREE.Object3D()
      for (let i = 0; i < 60; i++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(0.28)
        d.position.set(x + v.x, y + 0.85 * s + v.y, z + v.z)
        d.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
        d.updateMatrix()
        tuft.setMatrixAt(i, d.matrix)
      }
      tuft.count = 60
      tuft.instanceMatrix.needsUpdate = true
      tuft.castShadow = true
      scene.add(tuft)
    }
    // pedestal + potted topiary beside the bench (photo)
    const pedestal = new THREE.Mesh(
      new THREE.BoxGeometry(0.8, 0.5, 0.8),
      new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.9 })
    )
    pedestal.position.set(2.0, 0.25, -2.6)
    pedestal.castShadow = true
    scene.add(pedestal)
    addPottedTree(2.0, 0.5, -2.6, 1.0)

    // black wall lantern (right wall, photo)
    const ironMat = new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.45, metalness: 0.7 })
    const lan = new THREE.Group()
    const body = new THREE.Mesh(new THREE.BoxGeometry(0.14, 0.26, 0.14), ironMat)
    lan.add(body)
    const glassBox = new THREE.Mesh(
      new THREE.BoxGeometry(0.08, 0.18, 0.08),
      new THREE.MeshStandardMaterial({ color: 0x3a3020, emissive: 0xffb050, emissiveIntensity: 0.35, roughness: 0.3 })
    )
    lan.add(glassBox)
    const cap = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.1, 4), ironMat)
    cap.position.y = 0.18
    lan.add(cap)
    const bracket = new THREE.Mesh(new THREE.BoxGeometry(0.05, 0.05, 0.2), ironMat)
    bracket.position.set(0, 0.05, 0.12)
    lan.add(bracket)
    lan.position.set(SIDE - 0.08, 3.9, 0.5)
    lan.rotation.y = -Math.PI / 2
    lan.traverse((o) => { o.castShadow = true })
    scene.add(lan)

    // stone bench along the right wall
    const bench = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.45, 3.4),
      new THREE.MeshStandardMaterial({ color: 0xb8b2a4, roughness: 0.9 })
    )
    bench.position.set(SIDE - 0.55, 0.225, 0.9)
    bench.castShadow = true
    bench.receiveShadow = true
    scene.add(bench)

    // window box with red geraniums under the left window
    {
      const box = new THREE.Mesh(
        new THREE.BoxGeometry(0.28, 0.22, 0.9),
        new THREE.MeshStandardMaterial({ color: 0x5a4632, roughness: 0.8 })
      )
      box.position.set(-SIDE + 0.28, 4.35, -2.5)
      box.castShadow = true
      scene.add(box)
      const bloomMat = new THREE.MeshStandardMaterial({ color: 0xe84a5a, roughness: 0.6 })
      const N = 14
      const blooms = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.05, 1), bloomMat, N)
      const d = new THREE.Object3D()
      for (let i = 0; i < N; i++) {
        d.position.set(-SIDE + 0.28 + (Math.random() - 0.5) * 0.16, 4.5 + Math.random() * 0.08, -2.5 + (Math.random() - 0.5) * 0.8)
        d.updateMatrix()
        blooms.setMatrixAt(i, d.matrix)
      }
      blooms.count = N
      blooms.instanceMatrix.needsUpdate = true
      scene.add(blooms)
    }

    // street-continuation dressing (behind the camera, +z): potted topiaries + a bench
    addPottedTree(2.0, 0, 12, 1.0)
    addPottedTree(-2.0, 0, 14.5, 0.9)
    addPottedTree(1.8, 0, 19, 1.1)
    addPottedTree(-2.1, 0, 21, 0.9)
    addPottedTree(2.1, 0, 25.5, 1.0)
    addPottedTree(-1.9, 0, 28, 0.9)
    const bench2 = new THREE.Mesh(
      new THREE.BoxGeometry(0.9, 0.45, 3.2),
      new THREE.MeshStandardMaterial({ color: 0xb8b2a4, roughness: 0.9 })
    )
    bench2.position.set(-SIDE + 0.55, 0.225, 16.5)
    bench2.castShadow = true
    bench2.receiveShadow = true
    scene.add(bench2)

    // potted pink bougainvillea near the street-continuation (colour when looking back)
    {
      const bractMat = new THREE.MeshStandardMaterial({ color: 0xd8207a, roughness: 0.7, side: THREE.DoubleSide, emissive: 0xd8207a, emissiveIntensity: 0.15 })
      const addPotBougain = (x, z, s = 1) => {
        const p = new THREE.Mesh(potGeo, terraMat)
        p.position.set(x, 0, z)
        p.scale.setScalar(s * 1.3)
        p.castShadow = true
        scene.add(p)
        const N = 120
        const blooms = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.12 * s, 0.12 * s), bractMat, N)
        const d = new THREE.Object3D()
        const col = new THREE.Color()
        for (let i = 0; i < N; i++) {
          const v = new THREE.Vector3().randomDirection().multiplyScalar(0.4 * s)
          d.position.set(x + v.x, 0.7 * s + v.y, z + v.z)
          d.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
          d.scale.setScalar(0.8 + Math.random() * 0.6)
          d.updateMatrix()
          blooms.setMatrixAt(i, d.matrix)
          col.setHSL(0.91 + Math.random() * 0.06, 0.85, 0.45 + Math.random() * 0.25)
          blooms.setColorAt(i, col)
        }
        blooms.count = N
        blooms.instanceMatrix.needsUpdate = true
        if (blooms.instanceColor) blooms.instanceColor.needsUpdate = true
        blooms.castShadow = true
        scene.add(blooms)
      }
      addPotBougain(2.0, 13, 1)
      addPotBougain(-2.0, 20, 1.1)
      addPotBougain(2.0, 26.5, 1)
    }

  }

  // ---------- courtyard beyond the gap ----------

  function createCourt() {
    // sunlit terrace floor
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(12, 7),
      new THREE.MeshStandardMaterial({ color: 0xe6e0d2, roughness: 0.95 })
    )
    floor.rotation.x = -Math.PI / 2
    floor.position.set(0, 0.02, -16.5)
    floor.receiveShadow = true
    scene.add(floor)

    // low buildings framing the sea view (left white w/ dome, right pink) — the cliff is open beyond
    const plasterTex = toTex(makePlasterCanvas(512))
    texAssets.push(plasterTex)
    const wallMat = new THREE.MeshStandardMaterial({ map: plasterTex, color: 0xffffff, roughness: 0.92 })
    const pinkMat = new THREE.MeshStandardMaterial({ map: plasterTex, color: 0xe7c4b1, roughness: 0.9 })
    const leftB = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.6, 3.6, 4, 4, 2), wallMat)
    leftB.position.set(-4.2, 1.8, -17.2)
    leftB.castShadow = true
    leftB.receiveShadow = true
    scene.add(leftB)
    const rightB = new THREE.Mesh(new THREE.BoxGeometry(2.4, 3.0, 3.4, 4, 4, 2), pinkMat)
    rightB.position.set(4.2, 1.5, -17.3)
    rightB.castShadow = true
    rightB.receiveShadow = true
    scene.add(rightB)

    // red dome crowning the left framing building
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.95, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: 0xb0503a, roughness: 0.55, metalness: 0.1 })
    )
    dome.scale.y = 0.85
    dome.position.set(-4.2, 3.6, -17.2)
    dome.castShadow = true
    scene.add(dome)
    const domeBase = new THREE.Mesh(
      new THREE.CylinderGeometry(0.95, 1.0, 0.35, 24),
      new THREE.MeshStandardMaterial({ color: 0xf0ece2, roughness: 0.9 })
    )
    domeBase.position.set(-4.2, 3.55, -17.2)
    domeBase.castShadow = true
    scene.add(domeBase)

    // white chairs on the terrace
    const chairMat = new THREE.MeshStandardMaterial({ color: 0xf5f2ea, roughness: 0.8 })
    const addChair = (x, z, ry) => {
      const ch = new THREE.Group()
      const seat = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.05, 0.45), chairMat)
      seat.position.y = 0.45
      ch.add(seat)
      const backP = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.5, 0.05), chairMat)
      backP.position.set(0, 0.7, -0.2)
      ch.add(backP)
      for (const [lx, lz] of [[-0.2, -0.2], [0.2, -0.2], [-0.2, 0.2], [0.2, 0.2]]) {
        const leg = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.45, 0.04), chairMat)
        leg.position.set(lx, 0.225, lz)
        ch.add(leg)
      }
      ch.position.set(x, 0, z)
      ch.rotation.y = ry
      ch.traverse((o) => { o.castShadow = true })
      scene.add(ch)
    }
    // chairs turned toward the sea
    addChair(0.7, -17.6, Math.PI - 0.4)
    addChair(-0.6, -18.4, Math.PI + 0.3)
    addChair(0.3, -19.0, Math.PI)

    // potted plant in the courtyard corner
    const terraTex = toTex(makeTerracottaCanvas())
    texAssets.push(terraTex)
    const potProfile = [
      new THREE.Vector2(0.05, 0), new THREE.Vector2(0.16, 0.02), new THREE.Vector2(0.19, 0.1),
      new THREE.Vector2(0.17, 0.24), new THREE.Vector2(0.2, 0.28), new THREE.Vector2(0.19, 0.3)
    ]
    const pot = new THREE.Mesh(new THREE.LatheGeometry(potProfile, 14), new THREE.MeshStandardMaterial({ map: terraTex, roughness: 0.85 }))
    pot.position.set(-0.95, 0, -19.1)
    pot.scale.setScalar(1.3)
    pot.castShadow = true
    scene.add(pot)
    const bushTex = toTex(makeLeafCanvas())
    texAssets.push(bushTex)
    const bush = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(0.5, 0.5),
      new THREE.MeshStandardMaterial({ map: bushTex, alphaTest: 0.4, side: THREE.DoubleSide, color: 0x4a8a50, roughness: 0.85 }),
      40
    )
    const d = new THREE.Object3D()
    for (let i = 0; i < 40; i++) {
      const v = new THREE.Vector3().randomDirection().multiplyScalar(0.35)
      d.position.set(-0.95 + v.x, 0.8 + v.y, -19.1 + v.z)
      d.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
      d.updateMatrix()
      bush.setMatrixAt(i, d.matrix)
    }
    bush.count = 40
    bush.instanceMatrix.needsUpdate = true
    bush.castShadow = true
    scene.add(bush)

    // terracotta pots flanking the terrace (ref2a): pink bougainvillea + green plants
    const potGeo2 = new THREE.LatheGeometry(potProfile, 14)
    const terraMat2 = new THREE.MeshStandardMaterial({ map: terraTex, roughness: 0.85 })
    const bractTex = toTex(makeBractCanvas())
    texAssets.push(bractTex)
    const addTerracePot = (x, z, s, pink) => {
      const p = new THREE.Mesh(potGeo2, terraMat2)
      p.position.set(x, 0, z)
      p.scale.setScalar(s)
      p.castShadow = true
      scene.add(p)
      const n = pink ? 64 : 46
      const fol = new THREE.InstancedMesh(
        new THREE.PlaneGeometry(pink ? 0.34 : 0.42, pink ? 0.34 : 0.42),
        new THREE.MeshStandardMaterial({
          map: pink ? bractTex : bushTex, alphaTest: 0.4, side: THREE.DoubleSide,
          color: pink ? 0xe0407a : 0x4a8a50, roughness: 0.8
        }),
        n
      )
      const dd = new THREE.Object3D()
      for (let i = 0; i < n; i++) {
        const v = new THREE.Vector3().randomDirection().multiplyScalar(pink ? 0.5 : 0.4)
        dd.position.set(x + v.x, s * 0.5 + 0.35 + v.y, z + v.z)
        dd.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI)
        dd.updateMatrix()
        fol.setMatrixAt(i, dd.matrix)
      }
      fol.count = n
      fol.instanceMatrix.needsUpdate = true
      fol.castShadow = true
      scene.add(fol)
    }
    addTerracePot(-2.1, -15.9, 1.5, true)
    addTerracePot(2.2, -16.1, 1.4, true)
    addTerracePot(1.7, -18.7, 1.15, false)
    addTerracePot(-1.7, -17.3, 1.15, false)
  }

  // ---------- fauna: cat + seagulls ----------

  function createFauna() {
    // sleeping cat on the warm stone bench
    const catMat = new THREE.MeshStandardMaterial({ color: 0xd8a05a, roughness: 0.9 })
    const catDark = new THREE.MeshStandardMaterial({ color: 0x8a6a44, roughness: 0.9 })
    const cg = new THREE.Group()
    // loaf body
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.22, 12, 10), catMat)
    body.scale.set(1.5, 0.8, 1.1)
    body.position.y = 0.1
    cg.add(body)
    // head tucked at the front
    const head = new THREE.Mesh(new THREE.SphereGeometry(0.11, 10, 8), catMat)
    head.position.set(0.24, 0.14, 0.02)
    cg.add(head)
    const ear = new THREE.Mesh(new THREE.ConeGeometry(0.035, 0.06, 5), catDark)
    ear.position.set(0.3, 0.23, -0.02)
    cg.add(ear)
    const ear2 = ear.clone()
    ear2.position.set(0.19, 0.24, 0.06)
    cg.add(ear2)
    // tail wrapped around the front
    const tail = new THREE.Mesh(new THREE.TorusGeometry(0.19, 0.028, 6, 12, Math.PI * 1.2), catDark)
    tail.rotation.x = -Math.PI / 2
    tail.rotation.z = Math.PI * 0.8
    tail.position.set(0.08, 0.05, 0.08)
    cg.add(tail)
    // tucked paws
    for (const [lx, lz] of [[0.2, 0.1], [0.05, 0.19]]) {
      const leg = new THREE.Mesh(new THREE.SphereGeometry(0.05, 8, 6), catDark)
      leg.scale.set(1.4, 0.7, 1)
      leg.position.set(lx, -0.02, lz)
      cg.add(leg)
    }
    cg.position.set(SIDE - 0.55, 0.48, 1.6)
    cg.traverse((o) => { o.castShadow = true })
    scene.add(cg)
    cat = { group: cg }

    // seagulls: one perched on the bell tower cornice, two circling
    const birdMat = new THREE.MeshStandardMaterial({ color: 0xf2f2ee, roughness: 0.85 })
    const wingMat = new THREE.MeshStandardMaterial({ color: 0xd8d8d2, roughness: 0.85, side: THREE.DoubleSide })
    const beakMat = new THREE.MeshStandardMaterial({ color: 0xd8a030, roughness: 0.6 })
    const makeBird = (perched, x, y, z) => {
      const b = new THREE.Group()
      const body = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), birdMat)
      body.scale.set(1.5, 1, 1)
      b.add(body)
      const beak = new THREE.Mesh(new THREE.ConeGeometry(0.02, 0.05, 5), beakMat)
      beak.rotation.z = -Math.PI / 2
      beak.position.set(0.15, 0.01, 0)
      b.add(beak)
      const wingL = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.1, 4, 2), wingMat)
      wingL.position.set(-0.02, 0.05, -0.05)
      b.add(wingL)
      const wingR = new THREE.Mesh(new THREE.PlaneGeometry(0.26, 0.1, 4, 2), wingMat)
      wingR.position.set(-0.02, 0.05, 0.05)
      b.add(wingR)
      if (perched) {
        b.scale.setScalar(1.4)
        b.position.set(x, y, z)
        b.rotation.y = Math.random() * Math.PI * 2
        b.traverse((o) => { o.castShadow = true })
        scene.add(b)
        return { group: b, mode: 'perched', wingL, wingR, phase: Math.random() * 6 }
      }
      scene.add(b)
      return {
        group: b, mode: 'circle', wingL, wingR,
        radius: 14 + Math.random() * 10, height: 16 + Math.random() * 8,
        speed: 0.25 + Math.random() * 0.15, phase: Math.random() * Math.PI * 2
      }
    }
    birds = [
      makeBird(true, 2.4, 9.45, -3.7),
      makeBird(false),
      makeBird(false)
    ]
  }

  function updateBird(b, elapsed, delta) {
    if (b.mode === 'circle') {
      const a = elapsed * b.speed + b.phase
      const next = a + b.speed * delta
      b.group.position.set(Math.cos(a) * b.radius, b.height + Math.sin(elapsed * 0.8 + b.phase) * 1.2, Math.sin(a) * b.radius)
      b.group.rotation.y = -(next + Math.PI / 2)
      const flap = Math.sin(elapsed * 9 + b.phase) * 0.7
      b.wingL.rotation.z = flap
      b.wingR.rotation.z = -flap
    } else {
      const flap = Math.sin(elapsed * 2 + b.phase) * 0.15
      b.wingL.rotation.z = flap
      b.wingR.rotation.z = -flap
    }
  }

  function updateCat(c, elapsed) {
    const s = 1 + Math.sin(elapsed * 1.4) * 0.02
    c.group.scale.set(s, s, s)
    c.group.rotation.y = Math.sin(elapsed * 0.1) * 0.05
  }

  function dispose() {
    disposed = true
    cancelAnimationFrame(frame)
    dispose.onCleanup?.()
    if (!scene) return
    stopCameraMove?.()
    orbit?.dispose()
    scene.traverse((obj) => {
      if (obj.geometry) obj.geometry.dispose()
      const mats = Array.isArray(obj.material) ? obj.material : obj.material ? [obj.material] : []
      for (const m of mats) m?.dispose?.()
    })
    for (const t of texAssets) t.dispose()
    renderer?.dispose()
    renderer = scene = camera = orbit = null
  }

  return { init, dispose }
}
