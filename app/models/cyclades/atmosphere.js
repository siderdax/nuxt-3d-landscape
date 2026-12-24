import * as THREE from 'three'

// The islands on the horizon and the hand-painted signs.

// cx, cz, half length, half depth, height, heading, white villages along the crest
export const ISLANDS = [
  { x: -330, z: -560, rx: 210, rz: 80, h: 62, ry: 0.18, seed: 3, towns: [[-0.3, 0.05], [0.28, -0.05]] },
  { x: 60, z: -1150, rx: 330, rz: 120, h: 96, ry: -0.08, seed: 9, towns: [[0.1, 0.1]] },
  { x: 470, z: -640, rx: 190, rz: 85, h: 74, ry: -0.42, seed: 17, towns: [[-0.25, 0.0]] },
  { x: -760, z: -260, rx: 260, rz: 110, h: 104, ry: 0.9, seed: 23, towns: [[0.1, -0.1]] },
  { x: 720, z: 120, rx: 290, rz: 110, h: 92, ry: 1.2, seed: 31, towns: [[0.0, 0.0]] },
  { x: 172, z: -330, rx: 38, rz: 18, h: 15, ry: 0.3, seed: 41, towns: [] }
]

// ---------- painted signs and cloth ----------
export function paintSigns() {
  const make = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t }
  const wear = (g, w, h, n, a) => { for (let i = 0; i < n; i++) { g.fillStyle = `rgba(${Math.random() < 0.5 ? '60,50,40' : '255,250,235'},${Math.random() * a})`; g.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 26, 1 + Math.random() * 1.6) } }
  const taverna = make(1024, 200, (g, w, h) => {
    g.fillStyle = '#1d4f8c'; g.fillRect(0, 0, w, h); g.strokeStyle = '#f3ead2'; g.lineWidth = 5; g.strokeRect(14, 14, w - 28, h - 28); g.lineWidth = 1.5; g.strokeRect(24, 24, w - 48, h - 48)
    g.fillStyle = '#f6eed8'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = '600 92px Georgia, "Times New Roman", serif'; g.fillText('ΤΑΒΕΡΝΑ', w / 2, h * 0.43); g.font = 'italic 34px Georgia, serif'; g.fillText('το κύμα', w / 2, h * 0.79)
    for (const s of [-1, 1]) { g.save(); g.translate(w / 2 + s * 385, h / 2); g.scale(s, 1); g.beginPath(); g.ellipse(0, 0, 54, 20, 0, 0, 7); g.fill(); g.beginPath(); g.moveTo(44, 0); g.lineTo(82, -22); g.lineTo(82, 22); g.fill(); g.fillStyle = '#1d4f8c'; g.beginPath(); g.arc(-34, -4, 4, 0, 7); g.fill(); g.restore(); g.fillStyle = '#f6eed8' }
    wear(g, w, h, 900, 0.16)
  })
  const menu = make(512, 820, (g, w, h) => {
    g.fillStyle = '#23302b'; g.fillRect(0, 0, w, h); for (let i = 0; i < 60; i++) { g.fillStyle = `rgba(220,230,220,${Math.random() * 0.05})`; g.beginPath(); g.ellipse(Math.random() * w, Math.random() * h, 90, 24, Math.random() * 3, 0, 7); g.fill() }
    g.textAlign = 'center'; g.fillStyle = '#f2ecd9'; g.font = '700 62px "Segoe Print", "Comic Sans MS", cursive'; g.fillText('Σήμερα', w / 2, 96); g.strokeStyle = '#e9b44c'; g.lineWidth = 4; g.beginPath(); g.moveTo(130, 122); g.quadraticCurveTo(w / 2, 140, w - 130, 120); g.stroke()
    g.font = '36px "Segoe Print", "Comic Sans MS", cursive'
    ;[['Χταπόδι', '12'], ['Σαρδέλες', '9'], ['Χωριάτικη', '7'], ['Φάβα', '6'], ['Σαγανάκι', '7'], ['Μουσακάς', '10'], ['Ούζο', '3']].forEach(([a, b], i) => { const y = 208 + i * 74; g.fillStyle = i === 6 ? '#8fc7e8' : '#efe9d8'; g.textAlign = 'left'; g.fillText(a, 56, y); g.textAlign = 'right'; g.fillText(b + ' €', w - 54, y); g.strokeStyle = 'rgba(239,233,216,.3)'; g.lineWidth = 2; g.setLineDash([3, 9]); g.beginPath(); g.moveTo(290, y - 6); g.lineTo(w - 150, y - 6); g.stroke(); g.setLineDash([]) })
    wear(g, w, h, 500, 0.08)
  })
  const check = make(512, 512, (g, w) => {
    g.fillStyle = '#f7f3ea'; g.fillRect(0, 0, w, w); g.fillStyle = 'rgba(38,98,168,.5)'; const n = 16, c = w / n
    for (let i = 0; i < n; i += 2) { g.fillRect(i * c, 0, c, w); g.fillRect(0, i * c, w, c) }
    g.globalAlpha = 0.08; g.fillStyle = '#000'; for (let i = 0; i < w; i += 3) { g.fillRect(i, 0, 1, w); g.fillRect(0, i, w, 1) }
  })
  return { taverna, menu, check, dispose() { taverna.dispose(); menu.dispose(); check.dispose() } }
}
