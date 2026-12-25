import { createZstdDecompress } from 'node:zlib'

/**
 * Finds who used a double down token in a finished match. No API has it, but the game writes a chat event
 * ("… is doubling their rank gain or loss this match!") to the replay before the match starts, so the first
 * megabytes of the replay are enough. In 37 real replays the last such event was in the first 2.5 MB.
 */

const PART = 3_000_000
/** the unpacked part is about 5 MB; anything far above it is not a replay */
const MAX_UNPACKED = 64_000_000

const DEM_SIGNON = 7
const DEM_PACKET = 8
const DEM_COMPRESSED = 64
const UM_CHAT_EVENT = 466
const CHAT_RANK_WAGER = 103

class Reader {
  pos = 0
  constructor(readonly buf: Buffer) {}
  get done(): boolean {
    return this.pos >= this.buf.length
  }
  varint(): number {
    let value = 0
    let factor = 1
    for (let i = 0; i < 10; i++) {
      if (this.done) throw new RangeError('end of data')
      const byte = this.buf[this.pos++]
      value += (byte & 127) * factor
      if (byte < 128) return value
      factor *= 128
    }
    throw new RangeError('bad varint')
  }
  bytes(length: number): Buffer {
    if (this.pos + length > this.buf.length) throw new RangeError('end of data')
    this.pos += length
    return this.buf.subarray(this.pos - length, this.pos)
  }
}

/** Snappy block format. */
function unsnappy(input: Buffer): Buffer {
  const r = new Reader(input)
  const size = r.varint()
  if (size > MAX_UNPACKED) throw new RangeError('block is too big')
  const out = Buffer.alloc(size)
  let w = 0
  while (!r.done) {
    const tag = r.bytes(1)[0]
    let length: number
    let offset: number
    if ((tag & 3) === 0) {
      length = tag >> 2
      if (length >= 60) length = r.bytes(length - 59).reduce((sum, b, i) => sum + b * 256 ** i, 0)
      const literal = r.bytes(length + 1)
      literal.copy(out, w)
      w += literal.length
      continue
    } else if ((tag & 3) === 1) {
      length = ((tag >> 2) & 7) + 4
      offset = ((tag >> 5) << 8) | r.bytes(1)[0]
    } else {
      length = (tag >> 2) + 1
      offset = (tag & 3) === 2 ? r.bytes(2).readUInt16LE() : r.bytes(4).readUInt32LE()
    }
    if (offset === 0 || offset > w || w + length > size) throw new RangeError('bad block')
    // Copies may overlap: they repeat the last bytes.
    for (; length > 0; length--, w++) out[w] = out[w - offset]
  }
  return out
}

/** Protobuf fields: numbers for varints, buffers for the rest. */
function* fields(buf: Buffer): Generator<[number, number | Buffer]> {
  const r = new Reader(buf)
  while (!r.done) {
    const key = r.varint()
    const field = Math.floor(key / 8)
    const type = key % 8
    if (type === 0) yield [field, r.varint()]
    else if (type === 1) yield [field, r.bytes(8)]
    else if (type === 2) yield [field, r.bytes(r.varint())]
    else if (type === 5) yield [field, r.bytes(4)]
    else throw new RangeError('bad field')
  }
}

/** Messages inside a packet are not aligned to bytes. */
class BitReader {
  private pos = 0
  constructor(private readonly buf: Buffer) {}
  get left(): number {
    return this.buf.length * 8 - this.pos
  }
  bits(count: number): number {
    let value = 0
    for (let got = 0; got < count; ) {
      const shift = this.pos & 7
      const n = Math.min(8 - shift, count - got)
      value |= ((this.buf[this.pos >> 3] >> shift) & ((1 << n) - 1)) << got
      got += n
      this.pos += n
    }
    return value >>> 0
  }
  messageType(): number {
    const v = this.bits(6)
    const more = [0, 4, 8, 28][v >> 4]
    return more ? ((v & 15) | (this.bits(more) << 4)) >>> 0 : v
  }
  varint(): number {
    let value = 0
    for (let shift = 0; shift < 35; shift += 7) {
      const byte = this.bits(8)
      value |= (byte & 127) << shift
      if (byte < 128) break
    }
    return value >>> 0
  }
  skip(bytes: number): void {
    this.pos += bytes * 8
  }
  bytes(count: number): Buffer {
    const out = Buffer.alloc(count)
    for (let i = 0; i < count; i++) out[i] = this.bits(8)
    return out
  }
}

/** Players (0-4 Radiant, 5-9 Dire) who doubled down, from the start of an unpacked replay. */
export function parseDoubleDowns(demo: Buffer): number[] {
  if (demo.toString('latin1', 0, 7) !== 'PBDEMS2') throw new Error('not a Dota 2 replay')
  const found = new Set<number>()
  const r = new Reader(demo)
  r.pos = 16
  try {
    while (!r.done) {
      const command = r.varint()
      r.varint() // tick
      const raw = r.bytes(r.varint())
      const kind = command & ~DEM_COMPRESSED
      if (kind !== DEM_SIGNON && kind !== DEM_PACKET) continue
      for (const [field, data] of fields(command & DEM_COMPRESSED ? unsnappy(raw) : raw)) {
        if (field !== 3 || typeof data === 'number') continue
        const packet = new BitReader(data)
        while (packet.left >= 16) {
          const type = packet.messageType()
          const size = packet.varint()
          if (size * 8 > packet.left) break
          if (type !== UM_CHAT_EVENT) {
            packet.skip(size)
            continue
          }
          const event = new Map(fields(packet.bytes(size)))
          const player = Number(event.get(3)) / 2 // zigzag encoding, never negative here
          if (event.get(1) === CHAT_RANK_WAGER && Number.isInteger(player) && player < 10) found.add(player)
        }
      }
    }
  } catch (e) {
    // Only a part of the file is loaded, so it ends in the middle of something.
    if (!(e instanceof RangeError)) throw e
  }
  return [...found]
}

/** Unpacks as much as the part of the file allows. */
function unzstd(part: Buffer): Promise<Buffer> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    let size = 0
    const stream = createZstdDecompress()
    const finish = (): void => {
      stream.destroy()
      resolve(Buffer.concat(chunks))
    }
    stream.on('data', (chunk: Buffer) => {
      chunks.push(chunk)
      size += chunk.length
      if (size > MAX_UNPACKED) finish()
    })
    // The cut end of the file is reported as an error after everything before it is unpacked.
    stream.on('error', finish)
    stream.on('end', finish)
    stream.end(part)
  })
}

/** null: Valve does not keep this replay anymore. */
export async function fetchDoubleDowns(replayUrl: string): Promise<number[] | null> {
  if (!/^https?:\/\/[a-z0-9-]+\.valve\.net\//.test(replayUrl)) throw new Error('unexpected replay address')
  const res = await fetch(replayUrl, {
    headers: { Range: `bytes=0-${PART - 1}` },
    signal: AbortSignal.timeout(60_000)
  })
  if (res.status !== 206) {
    // Never load a whole replay (up to 200 MB).
    await res.body?.cancel()
    if (res.status === 404 || res.status === 410) return null
    throw new Error(`replay server answered ${res.status}`)
  }
  return parseDoubleDowns(await unzstd(Buffer.from(await res.arrayBuffer())))
}
