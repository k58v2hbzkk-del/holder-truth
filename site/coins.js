// Solvania · the mint. Five national numbers minted as 3D coins (three.js), floating in a lineup.
// The selected coin swings forward; opening it floods the stage with its colour (state lives in app.js: window.SOLV).
import * as THREE from 'three'
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js'

const S = (window.SOLV = window.SOLV || { index: 0, detail: false })
const canvas = document.getElementById('coins')
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'high-performance' })
renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1))
renderer.outputColorSpace = THREE.SRGBColorSpace
renderer.toneMapping = THREE.ACESFilmicToneMapping
renderer.toneMappingExposure = 1.05

const scene = new THREE.Scene()
const pmrem = new THREE.PMREMGenerator(renderer)
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture

const camera = new THREE.PerspectiveCamera(34, 1, 0.1, 100)
camera.position.set(0, 0.25, 9.5)

// lights: warm key, coloured rim, soft fill
const key = new THREE.DirectionalLight(0xfff1dc, 2.4); key.position.set(-4, 6, 6); scene.add(key)
const rim = new THREE.DirectionalLight(0xd9a521, 3.0); rim.position.set(4, -1, -4); scene.add(rim)
scene.add(new THREE.AmbientLight(0xffffff, 0.25))

// podium under the centre coin
const podium = new THREE.Group()
const pd = new THREE.Mesh(new THREE.CylinderGeometry(1.25, 1.35, 0.22, 96), new THREE.MeshStandardMaterial({ color: 0x1a1816, metalness: 0.8, roughness: 0.35 }))
const ring = new THREE.Mesh(new THREE.TorusGeometry(1.3, 0.03, 12, 120), new THREE.MeshStandardMaterial({ color: 0xd9a521, emissive: 0xd9a521, emissiveIntensity: 2.5 }))
ring.rotation.x = Math.PI / 2; ring.position.y = 0.12
podium.add(pd, ring); podium.position.set(0, -2.05, 0.2); scene.add(podium)

// ---------- coin textures ----------
const FACE = 1024
function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [(n >> 16) & 255, (n >> 8) & 255, n & 255] }
const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t))
const rgb = (c) => `rgb(${c[0]},${c[1]},${c[2]})`

function arcText(x, text, r, start, dir = 1, size = 54) {
  x.save(); x.font = `${size}px Anton, Impact, sans-serif`; x.textAlign = 'center'; x.textBaseline = 'middle'
  const chars = text.split(''); const widths = chars.map((c) => x.measureText(c).width + size * 0.12)
  const total = widths.reduce((a, b) => a + b, 0); let ang = start - (dir * total) / r / 2
  chars.forEach((c, i) => {
    const a = ang + (dir * widths[i]) / r / 2
    x.save(); x.translate(FACE / 2 + Math.cos(a) * r, FACE / 2 + Math.sin(a) * r); x.rotate(a + (dir > 0 ? Math.PI / 2 : -Math.PI / 2)); x.fillText(c, 0, 0); x.restore()
    ang += (dir * widths[i]) / r
  })
  x.restore()
}
function emblem(x, cx, cy, s, color) {
  x.fillStyle = color
  const bars = [[-1, -0.5, 1], [0.6, 0, -1], [-1, 0.5, 1]] // three slanted bars
  bars.forEach(([off, y, slant], i) => {
    const w = 1.5 * s, h = 0.32 * s, k = 0.28 * s * (i === 1 ? -1 : 1), yy = cy + y * s * 1.05
    x.beginPath(); x.moveTo(cx - w / 2 + (i === 1 ? -k : 0), yy - h / 2); x.lineTo(cx + w / 2 + (i === 1 ? 0 : -k), yy - h / 2); x.lineTo(cx + w / 2 + (i === 1 ? k : 0), yy + h / 2); x.lineTo(cx - w / 2 + (i === 1 ? 0 : k), yy + h / 2); x.closePath(); x.fill()
  })
}
function faceTexture(face, back = false) {
  const c = document.createElement('canvas'); c.width = c.height = FACE
  const x = c.getContext('2d'), m = hexToRgb(face.metal), light = mix(m, [255, 255, 255], 0.55), dark = mix(m, [0, 0, 0], 0.55)
  const g = x.createRadialGradient(FACE * 0.38, FACE * 0.32, 40, FACE / 2, FACE / 2, FACE * 0.62)
  g.addColorStop(0, rgb(light)); g.addColorStop(0.55, rgb(m)); g.addColorStop(1, rgb(dark))
  x.fillStyle = g; x.fillRect(0, 0, FACE, FACE)
  // rims and beads
  x.strokeStyle = rgb(mix(m, [0, 0, 0], 0.35)); x.lineWidth = 10
  x.beginPath(); x.arc(FACE / 2, FACE / 2, FACE * 0.47, 0, Math.PI * 2); x.stroke()
  x.beginPath(); x.arc(FACE / 2, FACE / 2, FACE * 0.33, 0, Math.PI * 2); x.lineWidth = 5; x.stroke()
  x.fillStyle = rgb(mix(m, [255, 255, 255], 0.35))
  for (let i = 0; i < 90; i++) { const a = (i / 90) * Math.PI * 2; x.beginPath(); x.arc(FACE / 2 + Math.cos(a) * FACE * 0.445, FACE / 2 + Math.sin(a) * FACE * 0.445, 5, 0, Math.PI * 2); x.fill() }
  const ink = rgb(mix(m, [0, 0, 0], 0.68))
  x.fillStyle = ink
  if (!back) {
    arcText(x, 'REPUBLIC OF SOLVANIA', FACE * 0.395, -Math.PI / 2, 1, 50)
    arcText(x, face.title.toUpperCase(), FACE * 0.395, Math.PI / 2, -1, 50)
    emblem(x, FACE / 2, FACE * 0.385, 34, ink)
    x.textAlign = 'center'; x.textBaseline = 'middle'
    let fs = 168; x.font = `${fs}px Anton, Impact, sans-serif`
    while (x.measureText(face.value).width > FACE * 0.58 && fs > 60) { fs -= 6; x.font = `${fs}px Anton, Impact, sans-serif` }
    x.fillText(face.value, FACE / 2, FACE * 0.56)
    x.font = '700 34px Inter, sans-serif'; x.fillText(`COIN ${face.num}`, FACE / 2, FACE * 0.68)
  } else {
    arcText(x, 'SOLANA, MEASURED LIKE A NATION', FACE * 0.395, -Math.PI / 2, 1, 44)
    arcText(x, 'MMXXVI', FACE * 0.395, Math.PI / 2, -1, 50)
    emblem(x, FACE / 2, FACE / 2, 70, ink)
  }
  // light engraving noise
  const img = x.getImageData(0, 0, FACE, FACE); const d = img.data
  for (let i = 0; i < d.length; i += 4) { const n = (Math.random() - 0.5) * 14; d[i] += n; d[i + 1] += n; d[i + 2] += n }
  x.putImageData(img, 0, 0)
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8
  return t
}
const ridge = (() => {
  const c = document.createElement('canvas'); c.width = 512; c.height = 8; const x = c.getContext('2d')
  for (let i = 0; i < 128; i++) { x.fillStyle = i % 2 ? '#fff' : '#444'; x.fillRect(i * 4, 0, 4, 8) }
  const t = new THREE.CanvasTexture(c); t.wrapS = THREE.RepeatWrapping; t.repeat.set(3, 1); return t
})()

// ---------- coins ----------
const DEFAULT = [['The Treasury', '#D9A521', '01'], ['The Central Bank', '#2F9D73', '02'], ['The Mint', '#C8673A', '03'], ['The Stock Exchange', '#C9C9CF', '04'], ['The Streets', '#E07B2E', '05']]
const TILT = [0.28, -0.2, 0.34, -0.3, 0.22]
const geo = new THREE.CylinderGeometry(1, 1, 0.15, 160, 1, true)
geo.rotateX(Math.PI / 2)
const capGeo = new THREE.CircleGeometry(1, 160)
const coins = DEFAULT.map(([title, metal, num], i) => {
  const face = { title, metal, num, value: '…' }
  const side = new THREE.MeshStandardMaterial({ color: metal, metalness: 1, roughness: 0.3, bumpMap: ridge, bumpScale: 0.6 })
  const front = new THREE.MeshStandardMaterial({ map: faceTexture(face), metalness: 0.78, roughness: 0.32 })
  const backM = new THREE.MeshStandardMaterial({ map: faceTexture(face, true), metalness: 0.78, roughness: 0.32 })
  const mesh = new THREE.Mesh(geo, side)
  const f = new THREE.Mesh(capGeo, front); f.position.z = 0.075
  const bk = new THREE.Mesh(capGeo, backM); bk.position.z = -0.075; bk.rotation.y = Math.PI
  mesh.add(f, bk)
  const g = new THREE.Group(); g.add(mesh); g.userData = { i, mesh, front, backM, face }
  g.position.set((i - 2) * 2.6, 0, -3); scene.add(g)
  return g
})

addEventListener('solv:data', () => {
  ;(S.faces || []).forEach((f, i) => {
    const c = coins[i]; if (!c) return
    c.userData.front.map?.dispose(); c.userData.front.map = faceTexture(f); c.userData.front.needsUpdate = true
    c.userData.backM.map?.dispose(); c.userData.backM.map = faceTexture(f, true); c.userData.backM.needsUpdate = true
  })
})
// fonts may arrive after the first paint: redraw faces once they do
document.fonts?.ready.then(() => dispatchEvent(new Event('solv:data')))

// ---------- layout ----------
let W = 1, H = 1, narrow = false
function resize() {
  const r = canvas.getBoundingClientRect(); W = Math.max(1, r.width); H = Math.max(1, r.height)
  narrow = W / H < 0.85
  renderer.setSize(W, H, false); camera.aspect = W / H
  camera.position.z = narrow ? 13.5 : 9.5
  camera.updateProjectionMatrix()
}
addEventListener('resize', resize); resize()

const tmp = new THREE.Vector3()
const accentNow = new THREE.Color(0xd9a521), accentTarget = new THREE.Color()
let last = performance.now(), visible = true, dragX = null, dragMoved = 0

function wrapD(k) { let d = k - S.index; const n = coins.length; if (d > n / 2) d -= n; if (d < -n / 2) d += n; return d }

function frame(now) {
  requestAnimationFrame(frame)
  if (!visible) return
  const dt = Math.min(0.05, (now - last) / 1000); last = now
  const t = now / 1000, a = 1 - Math.exp(-dt * 5.5)
  const spacing = narrow ? 2.05 : 2.6
  coins.forEach((c, k) => {
    const d = wrapD(k), sel = d === 0
    let px, py, pz, rx, ry, rz, sc
    if (S.detail) {
      if (sel) {
        px = narrow ? 0 : 2.15; py = narrow ? 2.6 : 0.05; pz = narrow ? 1.2 : 2.1
        rx = 0.12 + Math.sin(t * 0.7) * 0.06; ry = -0.35 + Math.sin(t * 0.45) * 0.28; rz = -0.42; sc = narrow ? 1.25 : 1.55
      } else { px = d * 3; py = -9; pz = -6; rx = 0; ry = d * 0.6; rz = TILT[k]; sc = 0.5 }
    } else {
      const ad = Math.abs(d)
      px = d * spacing; py = (narrow ? -0.2 : -0.42) - ad * 0.22 + Math.sin(t * 1.1 + k) * 0.08; pz = -ad * 1.5 + (sel ? 0.6 : 0)
      rx = Math.sin(t * 0.6 + k) * 0.05; ry = sel ? Math.sin(t * 0.55) * 0.32 : -d * 0.5 + Math.sin(t * 0.4 + k) * 0.1
      rz = sel ? TILT[k] * 0.45 : TILT[k]; sc = sel ? 1.1 : 0.88 - Math.min(ad, 2) * 0.05
    }
    c.position.lerp(tmp.set(px, py, pz), a)
    c.rotation.x += (rx - c.rotation.x) * a; c.rotation.y += (ry - c.rotation.y) * a; c.rotation.z += (rz - c.rotation.z) * a
    const s = c.scale.x + (sc - c.scale.x) * a; c.scale.setScalar(s)
  })
  // accent follows the selected coin
  accentTarget.set(DEFAULT[S.index][1]); accentNow.lerp(accentTarget, a)
  rim.color.copy(accentNow); ring.material.color.copy(accentNow); ring.material.emissive.copy(accentNow)
  const hideStage = S.detail ? 1 : 0
  podium.position.y += ((S.detail ? -5 : narrow ? -2.75 : -2.45) - podium.position.y) * a
  renderer.render(scene, camera)
}
requestAnimationFrame(frame)

// pause when the mint is off screen
new IntersectionObserver(([e]) => { visible = e.isIntersecting; last = performance.now() }, { threshold: 0.01 }).observe(document.getElementById('mint'))

// ---------- interaction: drag / swipe, tap a coin ----------
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2()
canvas.addEventListener('pointerdown', (e) => { dragX = e.clientX; dragMoved = 0 })
addEventListener('pointerup', (e) => {
  if (dragX == null) return
  const dx = e.clientX - dragX; dragX = null
  if (Math.abs(dx) > 40 && !S.detail) { S.go?.(S.index + (dx < 0 ? 1 : -1)); return }
  if (Math.abs(dx) > 8) return
  const r = canvas.getBoundingClientRect(); ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
  ray.setFromCamera(ptr, camera)
  const hit = ray.intersectObjects(coins.map((c) => c.userData.mesh), true)[0]
  if (!hit) return
  const k = coins.findIndex((c) => c.userData.mesh === hit.object || c.userData.mesh === hit.object.parent)
  if (k === S.index) { if (!S.detail) S.open?.() } else S.go?.(k)
})
canvas.addEventListener('pointermove', (e) => {
  if (S.detail) { canvas.style.cursor = 'default'; return }
  const r = canvas.getBoundingClientRect(); ptr.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1)
  ray.setFromCamera(ptr, camera)
  canvas.style.cursor = ray.intersectObjects(coins.map((c) => c.userData.mesh), true).length ? 'pointer' : 'grab'
})
