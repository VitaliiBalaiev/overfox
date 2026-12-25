const PATHS = {
  refresh: 'M20 11a8 8 0 1 0-2.300 6.300M20 5v6h-6',
  down: 'M6 9l6 6 6-6',
  download: 'M12 4v11M7 10.500l5 5 5-5M5 20h14',
  game: 'M7 7h10a4 4 0 0 1 4 4v3a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4v-3a4 4 0 0 1 4-4zM8 10.500v4M6 12.500h4M15.500 11.500h.01M17.500 13.500h.01',
  plug: 'M9 3v5M15 3v5M6 8h12v3a6 6 0 0 1-12 0zM12 17v4',
  pulse: 'M3 12h4l3-7 4 14 3-7h4',
  file: 'M6 3h8l4 4v14H6zM9 12h6M9 16h6',
  key: 'M12 15a4 4 0 1 1-8 0 4 4 0 0 1 8 0zM11 12l8-8M16 7l3 3',
  check: 'M5 12.500l4.500 4.500L19 7.500',
  screen: 'M5 4h14a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2zM9 20h6M12 16v4',
  copy: 'M10 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-8a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2zM16 8V4H4v12h4'
}
export type IconName = keyof typeof PATHS

export function Icon({ name, title }: { name: IconName; title?: string }) {
  return (
    <svg className="icon" viewBox="0 0 24 24" aria-hidden={!title}>
      {title && <title>{title}</title>}
      <path d={PATHS[name]} />
    </svg>
  )
}
