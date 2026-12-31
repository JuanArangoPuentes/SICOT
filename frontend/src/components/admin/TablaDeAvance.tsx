// Una fila por contrato, de lo que más atención pide a lo que menos. Es la
// respuesta a «¿cómo vamos?» de una sola mirada; el detalle de cada contrato
// está en su tarjeta, más abajo, y pulsar la fila lleva a ella.
//
// Son `div` con papeles de tabla y no una `<table>`: por debajo de unos 880 px
// cada fila pasa a ser una ficha legible en un teléfono, y al cambiarle el
// `display` a una `<table>` los navegadores dejan de anunciarla como tabla.

import type { FilaDelAvance } from './filasDelAvance'
import { estadoDelContrato, pasoDelContrato, porcentajeDelProceso, sinMovimientoEnPalabras } from './filasDelAvance'

const COLUMNAS = [
  'Contrato y contratista',
  'Supervisor',
  'Etapa',
  'Avance',
  'Estado',
  'Sin movimiento',
  'Qué falta',
] as const

/** Id de la tarjeta de un contrato; la fila lleva allí y la tarjeta vuelve aquí. */
export const idDeLaTarjeta = (contratoId: number) => `avance-contrato-${contratoId}`
export const idDeLaFila = (contratoId: number) => `avance-fila-${contratoId}`

export function TablaDeAvance({ filas, onAbrir }: { filas: FilaDelAvance[]; onAbrir: (contratoId: number) => void }) {
  return (
    <div className="card tabla-avance" role="table" aria-label="Avance de cada contrato">
      <div role="row" className="fila-avance cabecera-avance">
        {COLUMNAS.map((c) => (
          <span key={c} role="columnheader">
            {c}
          </span>
        ))}
      </div>
      {filas.map(({ contrato: c, supervisor }) => {
        const estado = estadoDelContrato(c)
        const pct = porcentajeDelProceso(c)
        const [primero, ...resto] = c.queFalta
        return (
          <div role="row" key={c.id} className="fila-avance">
            <span role="cell" className="celda-contrato">
              {/* El botón es solo el número, para que el lector de pantalla no
                  recite la fila entera como nombre; su área cubre toda la fila
                  (index.css, .abrir-avance::after). */}
              <button type="button" id={idDeLaFila(c.id)} className="abrir-avance" onClick={() => onAbrir(c.id)}>
                {c.numeroContrato}
              </button>
              <span className="tenue-avance">{c.contratista ?? 'Contratista sin registrar'}</span>
            </span>
            <span role="cell" className="celda-supervisor">
              {supervisor ? supervisor.nombre : <span style={{ color: 'var(--alert-leve)' }}>Sin supervisor</span>}
            </span>
            <span role="cell" className="celda-etapa">
              {pasoDelContrato(c)}
            </span>
            <span role="cell" className="celda-avance">
              <span className="barra-avance" aria-hidden>
                <span style={{ width: `${pct}%` }} />
              </span>
              {pct}%
            </span>
            <span role="cell" className="celda-estado" style={{ color: estado.color }}>
              <span className="punto-avance" aria-hidden style={{ background: estado.color }} />
              {estado.label}
            </span>
            <span role="cell" className="celda-quieto">
              {sinMovimientoEnPalabras(c.diasSinMovimiento)}
              {c.diasSinMovimiento !== null && c.diasSinMovimiento > 0 && (
                <span className="rotulo-avance" aria-hidden>
                  {' '}
                  sin moverse
                </span>
              )}
            </span>
            <span role="cell" className="celda-falta">
              <span className="rotulo-avance" aria-hidden>
                Falta:{' '}
              </span>
              {primero ?? 'Nada pendiente'}
              {resto.length > 0 && <span className="tenue-avance"> y {resto.length} más</span>}
            </span>
          </div>
        )
      })}
    </div>
  )
}
