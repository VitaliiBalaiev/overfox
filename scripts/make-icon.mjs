// Renders the Overfox fox-head icon to resources/icon.png (256x256) without any image libraries.
import { deflateSync } from 'node:zlib'
import { mkdirSync, writeFileSync } from 'node:fs'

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
// Same shapes as FoxLogo.tsx (viewBox 64), curves approximated with polygons.
const quad = (p0, c, p1, n = 16) =>
  Array.from({ length: n + 1 }, (_, i) => {
    const t = i / n
    return [(1 - t) ** 2 * p0[0] + 2 * (1 - t) * t * c[0] + t * t * p1[0], (1 - t) ** 2 * p0[1] + 2 * (1 - t) * t * c[1] + t * t * p1[1]]
  })
const head = [[6, 6], [24, 20], [40, 20], [58, 6], [54, 34], ...quad([54, 34], [50, 52], [32, 60]), ...quad([32, 60], [14, 52], [10, 34])]
const muzzle = [...quad([32, 60], [22, 54], [18, 44]), [32, 50], [46, 44], ...quad([46, 44], [42, 54], [32, 60])]
const bg = (x, y) => {
  // rounded dark square
  const r = 12, m = 1
  const cx = Math.min(Math.max(x, m + r), 64 - m - r)
  const cy = Math.min(Math.max(y, m + r), 64 - m - r)
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r
}

function color(x, y) {
  if (((x - 23) ** 2 + (y - 34) ** 2) <= 3.2 ** 2 || ((x - 41) ** 2 + (y - 34) ** 2) <= 3.2 ** 2) return [26, 26, 26, 255]
  if (inPoly(x, y, muzzle)) return [255, 244, 232, 255]
  if (inPoly(x, y, head)) {
    const t = (x + y) / 128
    return [255 - 23 * t, 154 - 69 * t, 60 - 29 * t, 255]
  }
  if (bg(x, y)) return [13, 17, 23, 255]
  return [0, 0, 0, 0]
}

for (let j = 0; j < N; j++)
  for (let i = 0; i < N; i++) {
    const acc = [0, 0, 0, 0]
    for (let sy = 0; sy < SS; sy++)
      for (let sx = 0; sx < SS; sx++) {
        // icon drawn at 88% size, centred, on the rounded background
        const u = ((i + (sx + 0.5) / SS) / N) * 64
        const v = ((j + (sy + 0.5) / SS) / N) * 64
        const fu = (u - 32) / 0.82 + 32
        const fv = (v - 33) / 0.82 + 32
        let c = color(fu, fv)
        if (c[3] === 0 || (c[0] === 13 && c[1] === 17)) c = bg(u, v) ? (c[3] ? c : [13, 17, 23, 255]) : [0, 0, 0, 0]
        if (!bg(u, v)) c = [0, 0, 0, 0]
        for (let k = 0; k < 4; k++) acc[k] += c[3] ? c[k] * (k < 3 ? 1 : 1) : 0
      }
    const n = SS * SS
    const a = acc[3] / n
    const o = (j * N + i) * 4
    px[o] = a ? acc[0] / (acc[3] / 255) : 0
    px[o + 1] = a ? acc[1] / (acc[3] / 255) : 0
    px[o + 2] = a ? acc[2] / (acc[3] / 255) : 0
    px[o + 3] = a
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
