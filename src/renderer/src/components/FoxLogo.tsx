import { FOX_SHAPES } from './foxShapes'

export function FoxLogo({ size = 28 }: { size?: number }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="4 3 56 59" aria-hidden="true">
      {/* The thin stroke hides the gaps between neighbouring shapes. */}
      {FOX_SHAPES.map(({ points, color }, i) => (
        <polygon key={i} points={points.join(' ')} fill={color} stroke={color} strokeWidth={0.25} strokeLinejoin="round" />
      ))}
    </svg>
  )
}
