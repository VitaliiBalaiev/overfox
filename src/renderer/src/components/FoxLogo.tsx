export function FoxLogo({ size = 28 }: { size?: number }): React.JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id="fx" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff9a3c" />
          <stop offset="1" stopColor="#e8551f" />
        </linearGradient>
      </defs>
      <path d="M6 6 L24 20 L40 20 L58 6 L54 34 Q50 52 32 60 Q14 52 10 34 Z" fill="url(#fx)" />
      <path d="M32 60 Q22 54 18 44 L32 50 L46 44 Q42 54 32 60 Z" fill="#fff4e8" />
      <circle cx="23" cy="34" r="3.2" fill="#1a1a1a" />
      <circle cx="41" cy="34" r="3.2" fill="#1a1a1a" />
    </svg>
  )
}
