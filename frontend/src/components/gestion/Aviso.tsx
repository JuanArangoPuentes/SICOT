import type { ReactNode } from 'react'

const COLOR = { error: 'red', atencion: 'blue', bien: 'green' } as const

/** Un mensaje dentro de un formulario. El de error lo anuncia el lector de pantalla al aparecer. */
export default function Aviso({ tono, children }: { tono: keyof typeof COLOR; children: ReactNode }) {
  return (
    <div
      role={tono === 'error' ? 'alert' : undefined}
      style={{
        padding: '10px 14px',
        border: `1px solid var(--chip-${COLOR[tono]})`,
        background: `var(--chip-${COLOR[tono]}-bg)`,
        borderRadius: 8,
        fontSize: 13,
        lineHeight: 1.5,
        color: 'var(--text-primary)',
      }}
    >
      {children}
    </div>
  )
}
