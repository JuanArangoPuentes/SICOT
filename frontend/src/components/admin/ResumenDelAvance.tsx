// Lo primero que ve el Administrador: cuántos contratos van bien y qué hay que
// atender, en una frase con su fecha y unas cifras que al pulsarlas dejan en la
// vista solo esos contratos.
//
// Las cifras las cuenta el servidor (`datos.resumen`) y no esta pantalla, para
// que sean las mismas del informe en PDF que se lleva a la reunión.

import type { ResumenDelSeguimiento } from '@/services/api/types'
import type { FiltroDelAvance } from './filasDelAvance'

function Cifra({
  valor,
  label,
  color,
  activa,
  onPulsar,
}: {
  valor: number
  label: string
  color: string
  activa: boolean
  onPulsar: () => void
}) {
  const contenido = (
    <>
      <span className="cifra-avance-valor" style={{ color: valor > 0 ? color : undefined }}>
        {valor}
      </span>
      <span className="cifra-avance-rotulo">{label}</span>
    </>
  )
  // Un cero no se pulsa: llevaría a una lista vacía, que es un botón muerto.
  if (valor === 0) {
    return (
      <div className="cifra-avance" style={{ borderLeftColor: 'var(--border)' }}>
        {contenido}
      </div>
    )
  }
  return (
    <button
      type="button"
      className="cifra-avance"
      style={{ borderLeftColor: color }}
      aria-pressed={activa}
      onClick={onPulsar}
    >
      {contenido}
    </button>
  )
}

export function ResumenDelAvance({
  resumen: r,
  filtro,
  onFiltrar,
}: {
  resumen: ResumenDelSeguimiento
  filtro: FiltroDelAvance
  onFiltrar: (f: FiltroDelAvance) => void
}) {
  // Pulsar otra vez lo que ya filtra lo quita: es lo que se espera de un botón
  // que se ve hundido.
  const alternar = (f: FiltroDelAvance) => onFiltrar(filtro === f ? null : f)
  const cifras: { id: FiltroDelAvance; label: string; valor: number; color: string; siempre?: boolean }[] = [
    { id: 'ROJO', label: 'Atrasados', valor: r.atrasados, color: 'var(--alert-critica)', siempre: true },
    { id: 'AMARILLO', label: 'En riesgo', valor: r.enRiesgo, color: 'var(--alert-leve)', siempre: true },
    { id: 'VERDE', label: 'A tiempo', valor: r.aTiempo, color: 'var(--accent)', siempre: true },
    { id: 'SIN_DATOS', label: 'Sin datos de plazo', valor: r.sinDatos, color: 'var(--text-secondary)' },
    { id: 'SUSPENDIDO', label: 'Suspendidos', valor: r.suspendidos, color: 'var(--text-secondary)' },
    { id: 'BORRADOR', label: 'En borrador', valor: r.borradores, color: 'var(--text-secondary)' },
  ]
  const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`
  const avisos: { id: FiltroDelAvance; texto: string }[] = []
  if (r.sinSupervisor > 0)
    avisos.push({
      id: 'SIN_SUPERVISOR',
      texto: `${plural(r.sinSupervisor, 'contrato abierto', 'contratos abiertos')} sin supervisor`,
    })
  if (r.supervisoresSinFirma > 0)
    avisos.push({
      id: 'SIN_FIRMA',
      texto: `${plural(r.supervisoresSinFirma, 'supervisor', 'supervisores')} con contratos y sin firma electrónica`,
    })
  if (r.pasosSinDocumento > 0)
    avisos.push({
      id: 'SIN_DOCUMENTO',
      texto: `${plural(r.pasosSinDocumento, 'paso cerrado', 'pasos cerrados')} sin su documento`,
    })
  const hayContratos = r.activos + r.suspendidos + r.borradores > 0

  return (
    <section className="card" aria-label="Resumen del avance" style={{ padding: '18px 20px' }}>
      <h2 className="frase-avance">{r.frase}</h2>
      {hayContratos && (
        <>
          <div className="cifras-avance">
            {cifras
              .filter((c) => c.siempre || c.valor > 0)
              .map((c) => (
                <Cifra
                  key={c.id}
                  valor={c.valor}
                  label={c.label}
                  color={c.color}
                  activa={filtro === c.id}
                  onPulsar={() => alternar(c.id)}
                />
              ))}
          </div>
          {avisos.length > 0 ? (
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, alignItems: 'center', marginTop: 14 }}>
              <span style={{ fontSize: 12.5, color: 'var(--text-secondary)' }}>Por resolver:</span>
              {avisos.map((a) => (
                <button
                  key={a.id}
                  type="button"
                  className="aviso-avance"
                  aria-pressed={filtro === a.id}
                  onClick={() => alternar(a.id)}
                >
                  {a.texto}
                </button>
              ))}
            </div>
          ) : (
            <div style={{ marginTop: 14, fontSize: 12.5, color: 'var(--text-secondary)' }}>
              Todos los contratos abiertos tienen supervisor, y todos los supervisores con contratos tienen firma.
            </div>
          )}
        </>
      )}
    </section>
  )
}
