type Point = [number, number]

/** Left half of the fox head (viewBox 64, mirrored around x = 32): points, color on the left, color on the right. */
const HALF: [Point[], string, string][] = [
  [[[9, 4], [10, 29], [25, 19]], '#ff8a35', '#f2701f'], // ear
  [[[12.5, 11], [13.5, 25], [21.5, 19.5]], '#4a1d10', '#3a150b'], // inside of the ear
  [[[25, 19], [32, 22], [32, 41], [19, 32]], '#ffa14d', '#ff8630'], // forehead
  [[[10, 29], [25, 19], [19, 32], [5, 39]], '#ff7a2a', '#e8601a'], // temple
  [[[5, 39], [19, 32], [27, 47], [19, 51]], '#fff3e6', '#f0dccb'], // cheek
  [[[19, 32], [32, 41], [32, 53], [27, 47]], '#e9601c', '#cf4d12'], // nose bridge
  [[[27, 47], [32, 53], [32, 61], [19, 51]], '#ffe2cb', '#dcc0aa'], // chin
  [[[27.5, 51], [32, 51], [32, 57]], '#1a0f0c', '#1a0f0c'], // nose
  [[[16.5, 33.5], [26.5, 40.5], [19.5, 40]], '#1a0f0c', '#1a0f0c'] // eye
]

/** Used by FoxLogo and by scripts/make-icon.mjs, so the logo and the app icon are the same. */
export const FOX_SHAPES: { points: Point[]; color: string }[] = HALF.flatMap(([points, left, right]) => [
  { points, color: left },
  { points: points.map(([x, y]): Point => [64 - x, y]), color: right }
])
