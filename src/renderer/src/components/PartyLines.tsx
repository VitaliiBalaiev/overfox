import type { LineSegment } from '../../../shared/party'

/**
 * Lines on the left that join the players of a likely party. Every row draws only its own piece,
 * so the lines stay whole whatever the height of a row is.
 */
export function PartyLines({ segments }: { segments: (LineSegment | null)[] }) {
  return segments.map((s, lane) => s && <i key={lane} className={`party-seg lane-${lane} seg-${s}`} />)
}

/** The same lines next to the expanded part of a player. */
export function PartyLinesBelow({ segments }: { segments: (LineSegment | null)[] }) {
  return segments.map((s, lane) => s && s !== 'end' && <i key={lane} className={`party-seg lane-${lane} seg-pass`} />)
}
