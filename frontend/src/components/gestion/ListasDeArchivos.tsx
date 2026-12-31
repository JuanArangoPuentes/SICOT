// Las dos listas de archivos de la carga: qué se encontró en cada uno, y cuáles
// se van a guardar con el contrato.

import type { TipoDeDocumentoLeido } from '@/services/api/types'
import { explicacionDe, type ArchivoDeCarga } from './archivosDeLaCarga'

/** Una línea por archivo: qué documento es y si sirvió. */
export function DocumentosLeidos({ archivos }: { archivos: ArchivoDeCarga[] }) {
  const algunoSirve = archivos.some((a) => a.leido?.aportaDatos)
  return (
    <ul style={{ listStyle: 'none', display: 'grid', gap: 8, margin: 0, padding: 0 }}>
      {archivos.map((a, i) => {
        if (!a.leido) return null
        const { sirve, texto } = explicacionDe(a.leido, algunoSirve)
        return (
          <li key={`${a.archivo.name}-${i}`} style={{ display: 'flex', gap: 8, fontSize: 13, lineHeight: 1.45 }}>
            <span aria-hidden style={{ color: sirve ? 'var(--accent)' : 'var(--alert-leve)', fontWeight: 700 }}>
              {sirve ? '✓' : '⚠'}
            </span>
            <span style={{ minWidth: 0 }}>
              <strong style={{ color: 'var(--text-primary)', overflowWrap: 'anywhere' }}>{texto}</strong>
              <span
                style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', overflowWrap: 'anywhere' }}
              >
                {a.archivo.name}
              </span>
            </span>
          </li>
        )
      })}
    </ul>
  )
}

/** Los archivos que quedarán guardados con el contrato, con opción de quitar alguno. */
export function ArchivosPorGuardar({
  archivos,
  onCambiar,
}: {
  archivos: ArchivoDeCarga[]
  onCambiar: (archivos: ArchivoDeCarga[]) => void
}) {
  return (
    <section aria-label="Archivos que se guardan">
      <h3 style={{ fontSize: 12, fontWeight: 700, color: 'var(--text-secondary)', margin: '0 0 6px' }}>
        {archivos.length === 0 ? 'No se guardará ningún archivo.' : 'Se guardarán con el contrato:'}
      </h3>
      <ul style={{ listStyle: 'none', display: 'grid', gap: 6, margin: 0, padding: 0 }}>
        {archivos.map((a, i) => (
          <li
            key={`${a.archivo.name}-${i}`}
            style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap', fontSize: 12.5 }}
          >
            <span style={{ flex: '1 1 160px', minWidth: 0, overflowWrap: 'anywhere', color: 'var(--text-primary)' }}>
              {a.archivo.name}
            </span>
            {/* Lo más común es que el acta firmada sea un escaneo: SICOT no la
                puede reconocer, y sin decirlo el supervisor no la encontraría en
                su paso del acta. */}
            {!a.leido?.leido && (
              <select
                aria-label={`¿Qué documento es ${a.archivo.name}?`}
                value={a.dichoPorGestion ?? ''}
                onChange={(e) =>
                  onCambiar(
                    archivos.map((x, j) =>
                      j === i ? { ...x, dichoPorGestion: (e.target.value || undefined) as TipoDeDocumentoLeido } : x,
                    ),
                  )
                }
                style={{ flex: '1 1 170px', width: 'auto' }}
              >
                <option value="">¿Qué documento es?</option>
                <option value="ACTA_INICIO">Es el Acta de Inicio</option>
                <option value="DESIGNACION">Es la Designación</option>
                <option value="NO_RECONOCIDO">Es otro documento</option>
              </select>
            )}
            <button
              type="button"
              className="btn-ghost"
              aria-label={`Quitar ${a.archivo.name}`}
              title="Quitar de la carga"
              onClick={() => onCambiar(archivos.filter((_, j) => j !== i))}
              style={{ padding: '4px 11px', fontSize: 14, minWidth: 34 }}
            >
              ×
            </button>
          </li>
        ))}
      </ul>
    </section>
  )
}
