import * as THREE from 'three'

// Everything written or painted in the city: neon and light-box signs, film posters, LED
// campaigns, the station display, and the lit interiors behind lobby doors and train windows.

const SANS = '"Malgun Gothic", "Apple SD Gothic Neo", "Noto Sans KR", "Noto Sans CJK KR", "Noto Sans", Arial, sans-serif', SERIF = '"Batang", "AppleMyungjo", "Noto Serif KR", "Noto Serif CJK KR", Georgia, serif', TAU = Math.PI * 2
const random = (s) => () => { s = (s * 16807) % 2147483647; return s / 2147483647 }
function canvas(w, h, fn, { data = false } = {}) {
  const c = document.createElement('canvas')
  c.width = w
  c.height = h
  const g = c.getContext('2d')
  fn(g, w, h)
  return Object.assign(new THREE.CanvasTexture(c), { colorSpace: data ? THREE.NoColorSpace : THREE.SRGBColorSpace, anisotropy: 8, userData: { g, w, h } })
}
const fit = (g, text, size, max, weight = 700, face = SANS) => { do g.font = `${weight} ${size}px ${face}`; while (g.measureText(text).width > max && --size > 8); return size }
const grad = (g, x0, y0, x1, y1, ...c) => { const q = g.createLinearGradient(x0, y0, x1, y1); c.forEach((k, i) => q.addColorStop(i / (c.length - 1), k)); return q }
const radial = (g, x, y, r0, r1, ...c) => { const q = g.createRadialGradient(x, y, r0, x, y, r1); c.forEach((k, i) => q.addColorStop(i / (c.length - 1), k)); return q }

// order and cells match SH and SV in scripts/blender/build_city_world.py; box = light box, otherwise neon tubes
const WIDE = [['달빛라멘', 1], ['밤의 서점', 0], ['푸른밤 레코드', 0], ['꽃집 봄비', 1], ['커피 정류장', 1], ['별 편의점 24', 1], ['은하 오락실', 0], ['극장 은하수', 0], ['구름 목욕탕', 1], ['달빛광장역', 1], ['포장마차', 1], ['고양이 바', 0], ['빨래방 거품', 1], ['호텔 루나', 0], ['별빛 골목', 0], ['SKY SPIRE', 0]]
const TALL = [['노래방', 0], ['만화방', 1], ['당구장', 1], ['약국', 1], ['치과', 1], ['재즈', 0], ['칵테일', 0], ['영화관', 0], ['국수', 1], ['사진관', 1], ['호텔루나', 0], ['우산', 1], ['피아노', 1], ['심야식당', 1], ['수선집', 1], ['전화', 1]]

// R = letters and tubes, G = halo of the tubes, B = lit panel
function sign(g, x, y, w, h, box, draw) {
  g.save()
  g.beginPath()
  g.rect(x, y, w, h)
  g.clip()
  g.translate(x, y)
  g.globalCompositeOperation = 'lighter'
  if (box) {
    g.fillStyle = '#00f'
    g.fillRect(0, 0, w, h)
    draw('#f00', false)
  } else {
    for (const [blur, a] of [[34, 0.8], [16, 0.7], [7, 0.6]]) { g.shadowColor = `rgba(0,255,0,${a})`; g.shadowBlur = blur; draw('#030', true) }
    g.shadowBlur = 0
    draw('#f00', true)
  }
  g.restore()
}
const frame = (g, w, h, d, r, lw, c) => { g.strokeStyle = c; g.lineWidth = lw; g.beginPath(); g.roundRect(d, d, w - 2 * d, h - 2 * d, r); g.stroke() }
function letters(g, text, x, y, size, max, c, tube) {
  g.textAlign = 'center'
  g.textBaseline = 'middle'
  g.lineJoin = g.lineCap = 'round'
  const s = fit(g, text, size, max, tube ? 700 : 800)
  if (tube) { g.strokeStyle = c; g.lineWidth = Math.max(3, s * 0.045); g.strokeText(text, x, y) } else { g.fillStyle = c; g.fillText(text, x, y) }
}
const signs = () => ({
  SignH: canvas(2048, 2048, (g) => {
    g.fillStyle = '#000'
    g.fillRect(0, 0, 2048, 2048)
    WIDE.forEach(([text, box], i) => sign(g, (i % 2) * 1024, Math.floor(i / 2) * 256, 1024, 256, box, (c, tube) => { letters(g, text, 512, 136, 168, 880, c, tube); frame(g, 1024, 256, box ? 14 : 24, box ? 10 : 40, box ? 5 : 7, c) }))
  }, { data: true }),
  SignV: canvas(2048, 2048, (g) => {
    g.fillStyle = '#000'
    g.fillRect(0, 0, 2048, 2048)
    TALL.forEach(([text, box], i) => sign(g, (i % 8) * 256, Math.floor(i / 8) * 1024, 256, 1024, box, (c, tube) => { const n = text.length, step = Math.min(232, 880 / n); [...text].forEach((k, j) => letters(g, k, 128, 520 + (j - (n - 1) / 2) * step, Math.min(180, step * 0.86), 200, c, tube)); frame(g, 256, 1024, box ? 12 : 18, box ? 8 : 40, box ? 5 : 7, c) }))
  }, { data: true }),
  SignT: canvas(256, 128, (g, w, h) => { g.fillStyle = grad(g, 0, 0, 0, h, '#ffe9a8', '#ffc84a'); g.fillRect(0, 0, w, h); g.fillStyle = '#2a1405'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `800 74px ${SANS}`; g.fillText('택시', w / 2, h / 2 + 4) }),
  Marquee: canvas(2048, 160, (g, w, h) => { g.fillStyle = grad(g, 0, 0, 0, h, '#fff6df', '#ffe6b8'); g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(120,70,20,.25)'; for (const y of [h * 0.12, h * 0.88]) g.fillRect(0, y, w, 3); g.fillStyle = '#231318'; g.textAlign = 'center'; g.textBaseline = 'middle'; fit(g, '오늘 밤   비 오는 달  ·  고양이 탐정  ·  마지막 모노레일', 96, w - 120, 800); g.fillText('오늘 밤   비 오는 달  ·  고양이 탐정  ·  마지막 모노레일', w / 2, h / 2 + 4) }),
  Poster: canvas(2048, 768, (g) => { [moonRain, catDetective, lastTrain, deepSea].forEach((art, i) => { g.save(); g.beginPath(); g.rect(i * 512, 0, 512, 768); g.clip(); g.translate(i * 512, 0); art(g, 512, 768, random(i * 977 + 13)); g.restore() }) }),
  Menu: canvas(512, 890, (g, w, h) => { g.fillStyle = '#17201d'; g.fillRect(0, 0, w, h); g.strokeStyle = '#8a6236'; g.lineWidth = 26; g.strokeRect(0, 0, w, h); g.fillStyle = '#f6ead0'; g.textAlign = 'center'; g.font = `800 84px ${SANS}`; g.fillText('오늘의', w / 2, 150); g.fillStyle = '#ffb45a'; g.fillText('추천', w / 2, 250); g.fillStyle = '#f6ead0'; g.font = `500 48px ${SANS}`; ['비 오는 날', '따뜻하게', '들어오세요'].forEach((t, i) => g.fillText(t, w / 2, 400 + i * 84)); g.strokeStyle = '#7fd8ee'; g.lineWidth = 7; g.lineCap = 'round'; g.beginPath(); g.arc(w / 2, 740, 76, Math.PI, 0); g.closePath(); g.moveTo(w / 2, 740); g.lineTo(w / 2, 806); g.quadraticCurveTo(w / 2, 832, w / 2 + 26, 822); g.stroke() }),
  Next: canvas(1024, 244, () => {}),
  Lobby: canvas(2048, 1536, (g) => { [[hall, 0], [hall, 1], [hall, 2], [foyer, 3]].forEach(([f, i]) => { g.save(); g.beginPath(); g.rect(i * 512, 0, 512, 1536); g.clip(); g.translate(i * 512, 0); f(g, 512, 1536, random(i * 331 + 7), i); g.restore() }) }),
  Cabin: canvas(2048, 360, cabin),
  Ad: canvas(2048, 1024, (g) => { [adCola, adMoon, adWatch, adCat].forEach((f, i) => { g.save(); g.beginPath(); g.rect((i % 2) * 1024, Math.floor(i / 2) * 512, 1024, 512); g.clip(); g.translate((i % 2) * 1024, Math.floor(i / 2) * 512); f(g, 1024, 512, random(i * 57 + 3)); g.restore() }) })
})
export function paintSigns() {
  const T = signs(), all = Object.values(T)
  paintNext(T.Next, 60)
  return Object.defineProperty(T, 'dispose', { enumerable: false, value: () => all.forEach((t) => t.dispose()) })
}
// station display: seconds until the next train; negative while it stands at the platform
export function paintNext(tex, s) {
  const { g, w, h } = tex.userData
  g.fillStyle = '#05070c'
  g.fillRect(0, 0, w, h)
  g.textBaseline = 'middle'
  g.textAlign = 'left'
  g.fillStyle = '#7fe6ff'
  g.font = `600 58px ${SANS}`
  g.fillText('순환선', 36, 74)
  g.fillStyle = '#fff1dc'
  g.font = `800 84px ${SANS}`
  g.fillText('달빛광장', 36, 172)
  g.textAlign = 'right'
  g.fillStyle = s < 0 ? '#8dff7a' : '#ffb45a'
  g.fillText(s < 0 ? '타는 중' : s < 9 ? '곧 도착' : `${Math.ceil(s / 5) * 5}초`, w - 36, h / 2 + 4)
  tex.needsUpdate = true
}

// ---------- film posters ----------
function title(g, w, h, name, line, bg, fg, sub) { g.fillStyle = grad(g, 0, h - 210, 0, h, 'rgba(0,0,0,0)', bg); g.fillRect(0, h - 210, w, 210); g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = fg; fit(g, name, 82, w - 60, 900, SERIF); g.fillText(name, w / 2, h - 96); g.fillStyle = sub; g.font = `500 24px ${SANS}`; g.fillText(line, w / 2, h - 36) }
const rainOn = (g, w, h, r, n, c) => { g.strokeStyle = c; g.lineWidth = 1.6; g.beginPath(); for (let i = 0; i < n; i++) { const x = r() * w * 1.1, y = r() * h, l = 14 + r() * 34; g.moveTo(x, y); g.lineTo(x - l * 0.16, y + l) } g.stroke() }
function moonRain(g, w, h, r) {
  g.fillStyle = grad(g, 0, 0, 0, h, '#0d1030', '#2b2766', '#8a4a86', '#f09a6a'); g.fillRect(0, 0, w, h); g.fillStyle = radial(g, w * 0.5, 250, 90, 260, 'rgba(255,236,190,.7)', 'rgba(255,200,150,0)'); g.fillRect(0, 0, w, 560); g.fillStyle = '#ffeec6'; g.beginPath(); g.arc(w * 0.5, 250, 128, 0, TAU); g.fill()
  g.fillStyle = 'rgba(214,168,118,.45)'; for (const [x, y, q] of [[210, 210, 26], [292, 282, 34], [250, 320, 18], [300, 196, 16]]) { g.beginPath(); g.arc(x, y, q, 0, TAU); g.fill() } rainOn(g, w, h, r, 170, 'rgba(220,230,255,.35)')
  g.fillStyle = '#150f2a'; for (let x = 0; x < w; x += 44) g.fillRect(x, 520 - r() * 90, 42, h); g.fillStyle = '#ffcf7a'; for (let i = 0; i < 70; i++) g.fillRect(Math.floor(r() * 46) * 11, 480 + Math.floor(r() * 14) * 14, 5, 7)
  g.fillStyle = '#e4482e'; g.beginPath(); g.arc(w / 2, 470, 74, Math.PI, 0); g.closePath(); g.fill(); g.fillStyle = '#0c0818'; g.fillRect(w / 2 - 3, 470, 6, 70); g.beginPath(); g.ellipse(w / 2, 560, 26, 60, 0, 0, TAU); g.fill(); g.beginPath(); g.arc(w / 2, 500, 19, 0, TAU); g.fill()
  title(g, w, h, '비 오는 달', '우산 하나면 충분한 밤', '#120a22', '#fff0cf', '#ffb08a')
}
function catDetective(g, w, h, r) {
  g.fillStyle = grad(g, 0, 0, w, h, '#f2b53c', '#e8792c', '#a92f2a'); g.fillRect(0, 0, w, h); g.fillStyle = 'rgba(255,240,190,.5)'; g.beginPath(); g.moveTo(90, 0); g.lineTo(330, 0); g.lineTo(560, 640); g.lineTo(-40, 640); g.fill()
  g.fillStyle = '#17131c'; g.beginPath(); g.moveTo(120, 640); g.bezierCurveTo(130, 420, 200, 380, 256, 380); g.bezierCurveTo(312, 380, 382, 420, 392, 640); g.fill(); g.beginPath(); g.ellipse(256, 306, 96, 82, 0, 0, TAU); g.fill(); for (const s of [-1, 1]) { g.beginPath(); g.moveTo(256 + s * 88, 290); g.lineTo(256 + s * 92, 186); g.lineTo(256 + s * 26, 240); g.fill() }
  g.fillStyle = '#3a2a22'; g.beginPath(); g.ellipse(256, 236, 128, 22, -0.08, 0, TAU); g.fill(); g.beginPath(); g.moveTo(176, 232); g.quadraticCurveTo(186, 140, 256, 150); g.quadraticCurveTo(330, 138, 338, 222); g.fill(); g.fillStyle = '#c33a2a'; g.fillRect(178, 208, 158, 18)
  g.fillStyle = '#ffe26a'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(256 + s * 40, 306, 22, 26, 0, 0, TAU); g.fill() } g.fillStyle = '#17131c'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(256 + s * 38, 306, 6, 22, 0, 0, TAU); g.fill() } g.strokeStyle = '#f3e6c8'; g.lineWidth = 3; for (const s of [-1, 1]) for (const e of [-8, 4, 16]) { g.beginPath(); g.moveTo(256 + s * 48, 342 + e * 0.5); g.lineTo(256 + s * 128, 336 + e * 1.6); g.stroke() }
  g.strokeStyle = '#e8d6a8'; g.lineWidth = 12; g.beginPath(); g.arc(372, 520, 52, 0, TAU); g.moveTo(408, 558); g.lineTo(452, 606); g.stroke(); g.fillStyle = 'rgba(180,230,255,.35)'; g.beginPath(); g.arc(372, 520, 48, 0, TAU); g.fill(); title(g, w, h, '고양이 탐정', '사라진 생선의 밤', '#2a0f12', '#ffe9b0', '#ffc46a')
}
function lastTrain(g, w, h, r) {
  g.fillStyle = grad(g, 0, 0, 0, h, '#071a2c', '#0f4a5e', '#36a0a0', '#f3d79a'); g.fillRect(0, 0, w, h); g.fillStyle = '#0a2030'; for (let x = 0; x < w; x += 58) g.fillRect(x, 330 - r() * 200, 54, h); g.fillStyle = '#ffd98a'; for (let i = 0; i < 90; i++) g.fillRect(Math.floor(r() * 40) * 13, 200 + Math.floor(r() * 26) * 15, 5, 8)
  g.strokeStyle = '#d9e4e0'; g.lineWidth = 30; g.beginPath(); g.moveTo(-20, 500); g.quadraticCurveTo(260, 470, 540, 300); g.stroke(); g.fillStyle = '#f6efe0'; g.beginPath(); g.moveTo(60, 478); g.quadraticCurveTo(40, 380, 130, 372); g.lineTo(520, 210); g.lineTo(540, 300); g.lineTo(200, 456); g.quadraticCurveTo(120, 490, 60, 478); g.fill(); g.fillStyle = '#10222e'; g.beginPath(); g.moveTo(72, 440); g.quadraticCurveTo(66, 392, 128, 386); g.lineTo(176, 372); g.lineTo(180, 420); g.fill(); for (let i = 0; i < 6; i++) { const x = 206 + i * 56, y = 366 - i * 24; g.fillStyle = '#ffdc8c'; g.beginPath(); g.moveTo(x, y); g.lineTo(x + 40, y - 17); g.lineTo(x + 40, y + 22); g.lineTo(x, y + 41); g.fill() }
  g.strokeStyle = '#ff4fa0'; g.lineWidth = 6; g.beginPath(); g.moveTo(84, 470); g.lineTo(540, 288); g.stroke(); title(g, w, h, '마지막 모노레일', '새벽 한 시, 문이 닫힌다', '#04121e', '#eafff8', '#7fe6d8')
}
function deepSea(g, w, h, r) {
  g.fillStyle = grad(g, 0, 0, 0, h, '#1a0b3a', '#3b1478', '#0b5a8c', '#03182c'); g.fillRect(0, 0, w, h); for (let i = 0; i < 90; i++) { g.fillStyle = `rgba(255,255,255,${0.2 + r() * 0.6})`; g.beginPath(); g.arc(r() * w, r() * 420, r() * 2.2, 0, TAU); g.fill() }
  g.save(); g.translate(256, 330); g.rotate(-0.24); g.fillStyle = grad(g, -170, -60, 170, 90, '#9fe8ff', '#5b7cff', '#2a2f8c'); g.beginPath(); g.moveTo(-190, 10); g.bezierCurveTo(-150, -96, 60, -110, 176, -20); g.quadraticCurveTo(222, -20, 250, -78); g.quadraticCurveTo(262, -6, 232, 34); g.quadraticCurveTo(196, 26, 160, 34); g.bezierCurveTo(60, 104, -130, 98, -190, 10); g.fill(); g.fillStyle = 'rgba(240,250,255,.85)'; g.beginPath(); g.moveTo(-186, 18); g.bezierCurveTo(-120, 92, 40, 92, 150, 38); g.bezierCurveTo(40, 56, -90, 52, -186, 18); g.fill(); g.fillStyle = '#0a1030'; g.beginPath(); g.arc(-124, -14, 8, 0, TAU); g.fill(); g.restore()
  for (let k = 0; k < 4; k++) { g.fillStyle = `rgba(${20 + k * 10},${90 - k * 18},${150 - k * 26},.8)`; g.beginPath(); g.moveTo(0, h); for (let x = 0; x <= w; x += 16) g.lineTo(x, 470 + k * 40 + Math.sin(x * 0.03 + k * 2) * 18); g.lineTo(w, h); g.fill() } title(g, w, h, '하늘 고래', '구름 아래로 헤엄치는 꿈', '#020a18', '#dff6ff', '#8fd0ff')
}

// ---------- interiors seen through glass ----------
function hall(g, w, h, r, k) {
  g.fillStyle = grad(g, 0, 0, 0, h, '#fff0c8', '#e8b873', '#a9713c', '#5a3420'); g.fillRect(0, 0, w, h); const fy = h * 0.80
  for (let i = 0; i < 5; i++) { const x = (i + 0.5) * w / 5; g.fillStyle = grad(g, x - 30, 0, x + 30, 0, '#7a4a26', '#ffe2ae', '#8a5630'); g.fillRect(x - 24, h * 0.14, 48, fy - h * 0.14); g.fillStyle = '#c9913e'; g.fillRect(x - 32, h * 0.13, 64, 22); g.fillRect(x - 32, fy - 26, 64, 26) }
  g.fillStyle = grad(g, 0, fy, 0, h, '#8d5c38', '#d9a868'); g.fillRect(0, fy, w, h - fy); g.fillStyle = k === 1 ? '#8c2230' : '#2f5a63'; g.beginPath(); g.moveTo(w * 0.36, fy); g.lineTo(w * 0.64, fy); g.lineTo(w * 0.92, h); g.lineTo(w * 0.08, h); g.fill(); if (k !== 2) { g.fillStyle = grad(g, w * 0.34, 0, w * 0.66, 0, '#d9a955', '#ffeec0', '#c08a3a'); g.fillRect(w * 0.34, h * 0.50, w * 0.32, fy - h * 0.50); g.strokeStyle = '#7a4d1e'; g.lineWidth = 6; g.strokeRect(w * 0.34, h * 0.50, w * 0.32, fy - h * 0.50); g.beginPath(); g.moveTo(w / 2, h * 0.50); g.lineTo(w / 2, fy); for (let i = 1; i < 5; i++) { const q = i * w * 0.03; g.moveTo(w / 2 - q, h * 0.53); g.lineTo(w / 2 - q, fy - 20); g.moveTo(w / 2 + q, h * 0.53); g.lineTo(w / 2 + q, fy - 20) } g.stroke() } else { g.fillStyle = '#6a3d22'; g.fillRect(w * 0.18, h * 0.66, w * 0.64, fy - h * 0.66); g.fillStyle = '#f7e2b4'; g.fillRect(w * 0.16, h * 0.65, w * 0.68, 16) }
  const cy = h * 0.27; g.fillStyle = radial(g, w / 2, cy, 10, 300, 'rgba(255,252,230,.95)', 'rgba(255,226,160,0)'); g.fillRect(0, 0, w, h * 0.6); g.strokeStyle = '#c98f3a'; g.lineWidth = 5; g.beginPath(); g.moveTo(w / 2, 0); g.lineTo(w / 2, cy - 60); g.stroke(); for (let j = 0; j < 3; j++) for (let i = 0; i < 13; i++) { g.fillStyle = '#fffbe4'; g.beginPath(); g.arc(w / 2 + (i - 6) * (17 - j * 4), cy - 50 + j * 46 + Math.abs(i - 6) * -2, 7, 0, TAU); g.fill() } g.fillStyle = grad(g, 0, 0, 0, h, 'rgba(0,0,0,0)', 'rgba(30,10,5,.35)'); g.fillRect(0, 0, w, h)
}
function foyer(g, w, h, r) {
  const t = h * 0.44; g.fillStyle = grad(g, 0, t, 0, h, '#ffd9a0', '#c8683c', '#5a1a1e'); g.fillRect(0, 0, w, h); const fy = h * 0.86; g.fillStyle = grad(g, 0, fy, 0, h, '#6a1420', '#b02a34'); g.fillRect(0, fy, w, h - fy); g.fillStyle = '#e8b65a'; for (let i = 0; i < 7; i++) { g.beginPath(); g.arc((i + 0.5) * w / 7, fy + 70 + (i % 2) * 60, 9, 0, TAU); g.fill() }
  for (const x of [0.10, 0.80]) { g.fillStyle = '#7a1c26'; g.beginPath(); g.moveTo(w * x - 60, t); g.quadraticCurveTo(w * x + 60, h * 0.62, w * x - 50, fy); g.lineTo(w * x + 110, fy); g.quadraticCurveTo(w * x + 40, h * 0.6, w * x + 110, t); g.fill() } g.fillStyle = '#3a1a14'; g.fillRect(w * 0.30, h * 0.70, w * 0.40, fy - h * 0.70); g.fillStyle = '#ffe6a8'; g.fillRect(w * 0.31, h * 0.60, w * 0.38, h * 0.09); g.fillStyle = '#ffc23a'; for (let i = 0; i < 90; i++) { g.beginPath(); g.arc(w * (0.32 + r() * 0.36), h * (0.63 + r() * 0.055), 6, 0, TAU); g.fill() } g.fillStyle = '#fff3cf'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc((i + 0.5) * w / 6, t + 60, 16, 0, TAU); g.fill() }
}
function cabin(g, w, h) {
  const r = random(41); g.fillStyle = grad(g, 0, 0, 0, h, '#fffaf0', '#ffeacb', '#e9c79a', '#8f6a4c'); g.fillRect(0, 0, w, h); g.fillStyle = '#ffffff'; g.fillRect(0, 10, w, 16)
  for (let x = 70; x < w; x += 250) { g.fillStyle = 'rgba(190,220,232,.9)'; g.beginPath(); g.roundRect(x, 70, 176, 126, 14); g.fill(); g.fillStyle = '#2f6a72'; for (let i = 0; i < 4; i++) { g.beginPath(); g.roundRect(x - 6 + i * 48, 216, 42, 84, 10); g.fill() } } g.fillStyle = '#c9ccd0'; for (let x = 40; x < w; x += 125) g.fillRect(x, 26, 6, h); g.fillRect(0, 52, w, 5)
  for (let x = 24; x < w; x += 42) { g.strokeStyle = '#d9a02c'; g.lineWidth = 4; g.beginPath(); g.moveTo(x, 57); g.lineTo(x, 74); g.stroke(); g.beginPath(); g.arc(x, 82, 8, 0, TAU); g.stroke() }
  for (let i = 0; i < 17; i++) { const x = 60 + i * 118 + r() * 60, stand = r() < 0.45, y = stand ? 116 : 172, c = ['#23304a', '#5a2a34', '#3a4a3c', '#6a5236', '#2a2430', '#8a4a3a'][Math.floor(r() * 6)]; g.fillStyle = c; g.beginPath(); g.moveTo(x - 32, h); g.quadraticCurveTo(x - 34, y + 34, x, y + 26); g.quadraticCurveTo(x + 34, y + 34, x + 32, h); g.fill(); g.fillStyle = ['#e2b494', '#d8a27e', '#c98f6a'][Math.floor(r() * 3)]; g.beginPath(); g.ellipse(x, y + 6, 14, 18, 0, 0, TAU); g.fill(); g.fillStyle = ['#1c1410', '#3a261a', '#12100f'][Math.floor(r() * 3)]; g.beginPath(); g.ellipse(x, y - 3, 17, 15, 0, Math.PI, TAU); g.fill(); g.fillRect(x - 17, y - 4, 6, 14 + r() * 16) }
}

// ---------- LED campaigns ----------
function adCola(g, w, h, r) {
  g.fillStyle = grad(g, 0, 0, w, h, '#ff3d7a', '#ff8a3a', '#ffd23a'); g.fillRect(0, 0, w, h); for (let i = 0; i < 46; i++) { const x = r() * w, y = r() * h, q = 6 + r() * 30; g.strokeStyle = `rgba(255,255,255,${0.25 + r() * 0.5})`; g.lineWidth = 3; g.beginPath(); g.arc(x, y, q, 0, TAU); g.stroke() }
  g.save(); g.translate(250, 262); g.rotate(-0.16); g.fillStyle = grad(g, -90, 0, 90, 0, '#a80f3a', '#ff5a7a', '#c2184a'); g.beginPath(); g.roundRect(-84, -170, 168, 340, 26); g.fill(); g.fillStyle = '#e8eef2'; g.beginPath(); g.ellipse(0, -170, 80, 17, 0, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = `900 62px ${SANS}`; g.fillText('별', 0, 4); g.fillText('사이다', 0, 74); g.restore(); g.textAlign = 'left'; g.fillStyle = '#fff'; g.shadowColor = 'rgba(160,20,40,.6)'; g.shadowBlur = 18; fit(g, '한 모금의 우주', 130, 560, 900); g.fillText('한 모금의 우주', 420, 250); g.shadowBlur = 0; g.font = `600 48px ${SANS}`; g.fillText('별 사이다  ·  새로 나왔어요', 424, 338)
}
function adMoon(g, w, h, r) {
  g.fillStyle = grad(g, 0, 0, 0, h, '#050a24', '#1a2a6c', '#4a3a9c', '#c05a9c'); g.fillRect(0, 0, w, h); for (let i = 0; i < 150; i++) { g.fillStyle = `rgba(255,255,255,${0.3 + r() * 0.7})`; g.beginPath(); g.arc(r() * w, r() * h * 0.8, r() * 2.4, 0, TAU); g.fill() } g.fillStyle = radial(g, 760, 210, 60, 330, 'rgba(255,240,200,.8)', 'rgba(255,220,170,0)'); g.fillRect(0, 0, w, h); g.fillStyle = '#fff2cc'; g.beginPath(); g.arc(760, 210, 138, 0, TAU); g.fill(); g.fillStyle = 'rgba(208,176,130,.6)'; for (const [x, y, q] of [[720, 170, 30], [806, 236, 40], [748, 270, 20], [826, 156, 18]]) { g.beginPath(); g.arc(x, y, q, 0, TAU); g.fill() }
  g.fillStyle = '#f7f2ea'; g.save(); g.translate(560, 332); g.rotate(-0.28); g.beginPath(); g.ellipse(0, 0, 120, 26, 0, 0, TAU); g.fill(); g.fillStyle = '#ff5a7a'; g.beginPath(); g.moveTo(-104, -6); g.lineTo(-140, -58); g.lineTo(-70, -20); g.fill(); g.fillStyle = '#8fd8ff'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(-50 + i * 26, -6, 7, 0, TAU); g.fill() } g.restore(); g.fillStyle = '#fff'; g.textAlign = 'left'; fit(g, '달까지 세 시간', 104, 540, 900); g.fillText('달까지 세 시간', 56, 172); g.font = `600 46px ${SANS}`; g.fillStyle = '#bfe2ff'; g.fillText('은하항공  ·  매일 밤 출발', 60, 250)
}
function adWatch(g, w, h, r) {
  g.fillStyle = grad(g, 0, 0, w, h, '#02201e', '#0a5a50', '#031614'); g.fillRect(0, 0, w, h); g.save(); g.translate(730, 256); for (let i = 7; i > 0; i--) { g.strokeStyle = `rgba(120,255,220,${0.07 * i})`; g.lineWidth = 3; g.beginPath(); g.arc(0, 0, 150 + (8 - i) * 26, 0, TAU); g.stroke() } g.fillStyle = radial(g, 0, -30, 20, 190, '#f6fffb', '#9fe0d0', '#1d6a5e'); g.beginPath(); g.arc(0, 0, 176, 0, TAU); g.fill(); g.fillStyle = '#04241f'; g.beginPath(); g.arc(0, 0, 150, 0, TAU); g.fill(); for (let i = 0; i < 60; i++) { g.save(); g.rotate(i / 60 * TAU); g.fillStyle = i % 5 ? '#5fb8a6' : '#eafff8'; g.fillRect(-1.5, -142, i % 5 ? 3 : 7, i % 5 ? 12 : 26); g.restore() } g.strokeStyle = '#ffd98a'; g.lineCap = 'round'; for (const [a, l, q] of [[-0.95, 78, 12], [0.95, 112, 8]]) { g.lineWidth = q; g.beginPath(); g.moveTo(0, 0); g.lineTo(Math.sin(a) * l, -Math.cos(a) * l); g.stroke() } g.fillStyle = '#ffd98a'; g.beginPath(); g.arc(0, 0, 11, 0, TAU); g.fill(); g.restore()
  g.textAlign = 'left'; g.fillStyle = '#eafff8'; fit(g, '밤은 길다', 128, 470, 900, SERIF); g.fillText('밤은 길다', 54, 246); g.fillStyle = '#8fe8d2'; g.font = `600 44px ${SANS}`; g.fillText('자정 시계점  ·  이백 년째', 58, 326)
}
function adCat(g, w, h, r) {
  g.fillStyle = grad(g, 0, 0, w, 0, '#5a2aa8', '#ff5ab4', '#ffb0d8'); g.fillRect(0, 0, w, h); for (let i = 0; i < 28; i++) { g.fillStyle = 'rgba(255,255,255,.16)'; g.beginPath(); g.arc(r() * w, r() * h, 10 + r() * 60, 0, TAU); g.fill() } g.save(); g.translate(262, 300); g.fillStyle = '#fff6ea'; g.beginPath(); g.ellipse(0, 0, 172, 150, 0, 0, TAU); g.fill(); for (const s of [-1, 1]) { g.fillStyle = s < 0 ? '#f0a04a' : '#4a3a42'; g.beginPath(); g.moveTo(s * 158, -46); g.lineTo(s * 150, -196); g.lineTo(s * 40, -140); g.fill(); g.fillStyle = '#ffb4c4'; g.beginPath(); g.moveTo(s * 138, -78); g.lineTo(s * 136, -160); g.lineTo(s * 74, -126); g.fill(); g.fillStyle = '#2a2030'; g.beginPath(); g.ellipse(s * 66, -14, 22, 28, 0, 0, TAU); g.fill(); g.fillStyle = '#fff'; g.beginPath(); g.arc(s * 66 + 8, -24, 8, 0, TAU); g.fill(); g.fillStyle = 'rgba(255,120,150,.45)'; g.beginPath(); g.ellipse(s * 112, 38, 30, 17, 0, 0, TAU); g.fill() } g.fillStyle = '#ff6a8a'; g.beginPath(); g.ellipse(0, 26, 14, 10, 0, 0, TAU); g.fill(); g.strokeStyle = '#2a2030'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.moveTo(-34, 50); g.quadraticCurveTo(-16, 70, 0, 48); g.quadraticCurveTo(16, 70, 34, 50); g.stroke(); g.restore()
  g.fillStyle = '#fff'; g.textAlign = 'left'; g.shadowColor = 'rgba(90,20,110,.6)'; g.shadowBlur = 16; fit(g, '어서 와라냥', 128, 520, 900); g.fillText('어서 와라냥', 474, 240); g.shadowBlur = 0; g.font = `600 46px ${SANS}`; g.fillText('고양이 바  ·  극장 옥상', 478, 324)
}
