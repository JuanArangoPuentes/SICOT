// Los dos indicadores pequeños del acordeón de etapas: el círculo con el
// número de paso y la barra fina de avance. Son presentación y nada más —ni
// estado, ni lógica, ni datos—, y estaban en medio de SupervisorPanel.tsx.
//
// La barra GRANDE del recorrido es otra cosa y vive en components/ui.tsx
// (`StageJourney`). Estos dos son propios de este panel, de ahí que no suban
// a ui.tsx: lo que no se comparte, no se pone en el cajón de lo común.

export function StepCircle({ n, status }: { n: number; status: 'completed' | 'active' | 'pending' }) {
  if (status === 'completed')
    return (
      <div
        style={{
          width: 26,
          height: 26,
          borderRadius: '50%',
          flexShrink: 0,
          background: 'var(--accent)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <svg width="13" height="10" viewBox="0 0 13 10" fill="none">
          <path
            d="M1 5L5 9L12 1"
            stroke="var(--on-accent)"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    )
  if (status === 'active')
    return (
      <div
        style={{
          width: 26,
          height: 26,
          borderRadius: '50%',
          flexShrink: 0,
          border: '2px solid var(--accent)',
          background: 'var(--accent-soft)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: 12,
          fontWeight: 600,
          color: 'var(--accent)',
        }}
      >
        {n}
      </div>
    )
  return (
    <div
      style={{
        width: 26,
        height: 26,
        borderRadius: '50%',
        flexShrink: 0,
        border: '2px solid var(--step-pending)',
        background: 'transparent',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        fontSize: 12,
        fontWeight: 600,
        color: 'var(--text-muted)',
      }}
    >
      {n}
    </div>
  )
}

export function ProgressBar({ pct }: { pct: number }) {
  return (
    <div style={{ height: 4, background: 'var(--bg-elevated)', borderRadius: 2, overflow: 'hidden', flexGrow: 1 }}>
      <div
        style={{
          height: '100%',
          width: `${pct}%`,
          background: pct === 100 ? 'var(--accent)' : 'var(--accent-dim)',
          borderRadius: 2,
          transition: 'width 0.4s',
        }}
      />
    </div>
  )
}
