/** Games won and lost as two numbers with a bar between them, without words. */
export function Score({ win, lose, title }: { win: number; lose: number; title?: string }) {
  return (
    <span className="score" title={title}>
      {win > 0 && <b className="score-win">{win}</b>}
      <span className="score-bar">
        {win > 0 && <i style={{ flexGrow: win, background: 'var(--great)' }} />}
        {lose > 0 && <i style={{ flexGrow: lose, background: 'var(--bad)' }} />}
      </span>
      {lose > 0 && <b className="score-loss">{lose}</b>}
    </span>
  )
}
