// Renders the Overfox fox-head icon to resources/icon.png (256x256) without any image libraries.
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { FOX_SHAPES } from '../src/renderer/src/components/foxShapes.ts'

const N = 256
const SS = 4 // supersampling for smooth edges
const px = new Uint8Array(N * N * 4)

const inPoly = (x, y, poly) => {
  let inside = false
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i]
    const [xj, yj] = poly[j]
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) inside = !inside
  }
  return inside
}
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16))
const shapes = FOX_SHAPES.map((s) => ({ points: s.points, color: rgb(s.color) })).reverse() // the top one first

const BG = [rgb('#1b222c'), rgb('#0b0f14')] // top, bottom
const inBg = (x, y) => {
  const r = 14, m = 1
  const cx = Math.min(Math.max(x, m + r), 64 - m - r)
  const cy = Math.min(Math.max(y, m + r), 64 - m - r)
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
}

/** The fox at 84% size, centred, on a rounded dark square. */
function color(x, y) {
  if (!inBg(x, y)) return null
  const fx = (x - 32) / 0.84 + 32
  const fy = (y - 32) / 0.84 + 32
  const shape = shapes.find((s) => inPoly(fx, fy, s.points))
  return shape ? shape.color : BG[0].map((c, k) => c + ((BG[1][k] - c) * y) / 64)
}

for (let j = 0; j < N; j++)
  for (let i = 0; i < N; i++) {
    const sum = [0, 0, 0]
    let hits = 0
    for (let sy = 0; sy < SS; sy++)
      for (let sx = 0; sx < SS; sx++) {
        const c = color(((i + (sx + 0.5) / SS) / N) * 64, ((j + (sy + 0.5) / SS) / N) * 64)
        if (!c) continue
        hits++
        for (let k = 0; k < 3; k++) sum[k] += c[k]
      }
    const o = (j * N + i) * 4
    if (hits) for (let k = 0; k < 3; k++) px[o + k] = Math.round(sum[k] / hits)
    px[o + 3] = Math.round((hits / (SS * SS)) * 255)
  }

// --- PNG encoder
const crcTable = Array.from({ length: 256 }, (_, n) => {
  let c = n
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
  return c >>> 0
})
const crc = (buf) => {
  let c = 0xffffffff
  for (const b of buf) c = crcTable[(c ^ b) & 0xff] ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}
const chunk = (type, data) => {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type), data])
  const c = Buffer.alloc(4)
  c.writeUInt32BE(crc(td))
  return Buffer.concat([len, td, c])
}
const ihdr = Buffer.alloc(13)
ihdr.writeUInt32BE(N, 0)
ihdr.writeUInt32BE(N, 4)
ihdr[8] = 8
ihdr[9] = 6
const raw = Buffer.alloc((N * 4 + 1) * N)
for (let j = 0; j < N; j++) {
  raw[j * (N * 4 + 1)] = 0
  Buffer.from(px.buffer, j * N * 4, N * 4).copy(raw, j * (N * 4 + 1) + 1)
}
const png = Buffer.concat([
  Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
  chunk('IHDR', ihdr),
  chunk('IDAT', deflateSync(raw)),
  chunk('IEND', Buffer.alloc(0))
])
mkdirSync('resources', { recursive: true })
writeFileSync('resources/icon.png', png)
console.log('resources/icon.png written')
