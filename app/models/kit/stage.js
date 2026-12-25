import * as THREE from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'

// Renderer, HDR composer, adaptive resolution and clean-up shared by every walkable scene.

// tone mapping + grade + vignette + dither in the one pass that already touches every pixel
export function createGradePass({ saturation = 1.22, shadows = [0.95, 0.99, 1.08], lights = [1.02, 1.0, 0.975], contrast = 0.30, vignette = 0.42 } = {}) {
  const pass = new OutputPass(), f = (v) => v.toFixed(4), v3 = (a) => `vec3(${a.map(f).join(', ')})`
  pass.material.fragmentShader = pass.material.fragmentShader
    .replace('// color space', /* glsl */ `
      vec3 col = gl_FragColor.rgb; float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(lum), col, ${f(saturation)});
      col = mix(col * ${v3(shadows)}, col * ${v3(lights)}, smoothstep(0.05, 0.75, lum));
      col = mix(col, col * col * (3.0 - 2.0 * col), ${f(contrast)});
      vec2 q = vUv - 0.5; col *= 1.0 - dot(q, q) * ${f(vignette)};
      gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0); // opaque: the page must never show through`)
    .replace(/}\s*$/, `
      float dn = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
      gl_FragColor.rgb += (dn - 0.5) / 255.0; }`)
  return pass
}

// On Windows a shader can link and still not exist: only the log tells that Direct3D refused it.
// Drawing with one can take the graphics driver down, after which the browser blocks 3D for the
// whole site. Better a scene without that object.
function hideBroken(renderer, scene) {
  const count = (log, word) => log.split(word).length - 1
  const broken = new Set(renderer.info.programs.filter((p) => {
    p.getUniforms() // makes three read the log
    const d = p.diagnostics
    return d && (!d.runnable || count(d.programLog, 'shader compilation failed') > count(d.programLog, 'Retrying with'))
  }))
  if (!broken.size) return
  scene.traverse((o) => {
    for (const m of [o.material].flat()) {
      if (!m || ![...(renderer.properties.get(m).programs?.values() ?? [])].some((p) => broken.has(p))) continue
      m.visible = false
      console.error(`left out "${o.name || m.name || m.type}": its shader does not compile on this device`)
    }
  })
}

export function createStage(container, { exposure = 1, fov = 72, far = 4200, bloom: [strength, radius, threshold] = [0.13, 0.5, 1.9], grade } = {}) {
  const renderer = new THREE.WebGLRenderer({ antialias: false, powerPreference: 'high-performance' })
  renderer.toneMapping = THREE.AgXToneMapping
  renderer.toneMappingExposure = exposure
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  renderer.shadowMap.needsUpdate = true
  renderer.shadowMap.autoUpdate = false // the light does not move: render once per content change
  container.appendChild(renderer.domElement)

  const scene = new THREE.Scene()
  const camera = new THREE.PerspectiveCamera(fov, 1, 0.1, far)
  camera.rotation.order = 'YXZ'
  camera.layers.enable(1) // layer 1: things too small to matter in a mirror

  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 }))
  composer.addPass(new RenderPass(scene, camera))
  const bloom = new UnrealBloomPass(new THREE.Vector2(4, 4), strength, radius, threshold), fullSize = bloom.setSize.bind(bloom)
  bloom.setSize = (w, h) => fullSize(w / 2, h / 2) // a soft glow does not need full resolution
  // one invalid pixel would be blurred over the entire screen: max() and min() drop NaN and infinity here
  const bright = bloom.materialHighPassFilter
  bright.fragmentShader = bright.fragmentShader.replace('texture2D( tDiffuse, vUv );', 'min( max( texture2D( tDiffuse, vUv ), vec4( 0.0 ) ), vec4( 500.0 ) );')
  composer.addPass(bloom)
  composer.addPass(createGradePass(grade))

  const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
  const stage = {
    renderer, scene, camera, composer, loader,
    uTime: { value: 0 },
    owned: [], // everything with a dispose() that scene.traverse cannot reach
    sized: [], // things that need the drawing-buffer height (point sprites)
    life: [], // per-frame callbacks (t, dt)
    disposed: false, ready: false, scale: 1, autoScale: true
  }
  let frame, slow = 0, warm = 0

  // ---- resolution: starts at the display's own, steps down only if the GPU cannot keep up ----
  stage.resize = () => {
    const w = container.clientWidth, h = container.clientHeight, dpr = Math.min(window.devicePixelRatio, 2) * stage.scale
    camera.aspect = w / h
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(dpr)
    renderer.setSize(w, h)
    composer.setPixelRatio(dpr)
    composer.setSize(w, h)
    for (const s of stage.sized) s.setHeight(h * dpr)
  }
  stage.resize()
  window.addEventListener('resize', stage.resize)

  stage.run = (update) => {
    let last = performance.now()
    const animate = () => {
      if (stage.disposed) return
      frame = requestAnimationFrame(animate)
      const now = performance.now(), raw = (now - last) / 1000, dt = Math.min(raw, 0.05)
      last = now
      stage.uTime.value = now / 1000
      if (stage.ready && stage.autoScale && !document.hidden && raw < 0.5 && ++warm > 90) {
        slow = raw > 1 / 34 ? slow + raw : Math.max(0, slow - raw * 2)
        if (slow > 2 && stage.scale > 0.6) { stage.scale -= 0.15; slow = 0; warm = 0; stage.resize() }
      }
      update(dt)
      if (!stage.ready) return // drawing now would compile every shader one by one and block the page
      for (const f of stage.life) f(stage.uTime.value, dt)
      composer.render()
    }
    animate()
  }

  stage.loadLightmap = async (url) => {
    const t = await new THREE.TextureLoader().loadAsync(url)
    return Object.assign(t, { colorSpace: THREE.SRGBColorSpace, channel: 1, flipY: true, generateMipmaps: false, minFilter: THREE.LinearFilter })
  }

  // compile against the HDR target the composer uses, so the first walk has no shader hitches
  stage.compile = async () => {
    renderer.shadowMap.needsUpdate = true
    renderer.setRenderTarget(composer.readBuffer)
    await renderer.compileAsync(scene, camera)
    if (stage.disposed) return
    renderer.setRenderTarget(null)
    hideBroken(renderer, scene)
  }

  stage.dispose = () => {
    stage.disposed = true
    cancelAnimationFrame(frame)
    window.removeEventListener('resize', stage.resize)
    scene.traverse((o) => {
      o.geometry?.dispose()
      for (const m of [o.material].flat()) m?.dispose?.()
      o.shadow?.dispose?.()
    })
    composer.passes.forEach((p) => p.dispose?.())
    composer.dispose()
    for (const o of stage.owned) o.dispose()
    stage.owned.length = stage.life.length = stage.sized.length = 0
    renderer.dispose()
    renderer.forceContextLoss() // hand the GPU memory back now, not at the next garbage collection
    renderer.domElement.remove()
  }
  return stage
}
