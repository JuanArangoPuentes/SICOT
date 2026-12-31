// Un sub-paso del recorrido: una fila que se abre para ver qué hay que hacer.
//
// POR QUÉ UNA FILA QUE SE ABRE. Hasta el 31-12-2026 el paso mostraba sus
// sub-pasos enteros, uno debajo de otro: en el Paso 2 eran cuatro formularios y
// los 37 archivos del SECOP II seguidos, y el botón para cerrar cada sub-paso
// iba arriba, antes de lo que había que hacer, y solo aparecía si el tutorial
// estaba en esa fila. Quien abría el contrato no veía por dónde seguir.
//
// Ahora se ve la lista corta de lo que hay que hacer, abierto solo lo que toca,
// y el cuerpo va en el orden en que se trabaja: qué es, dónde se consigue lo
// que pide, las herramientas y, al final, el botón que lo cierra.
//
// La explicación la escribe el servidor (ExplicacionDelSubpaso), la misma que da
// el Copiloto si se le pregunta: aquí no hay otra versión de ese texto.

import { useState, type ReactNode } from 'react'
import CuerpoPlegable from '@/components/supervisor/CuerpoPlegable'
import type { SubStep } from '@/types/domain'

export const idDeLaFila = (codigo: string) => `sub-paso-${codigo}`

export default function FilaDeSubPaso({
  sub,
  abierto,
  esElSiguiente,
  aviso,
  documentoFormal,
  etiquetaAccion,
  ocupado,
  fallo,
  onAlternar,
  onAccion,
  onCorregir,
  children,
}: {
  sub: SubStep
  abierto: boolean
  /** Lo que toca ahora: el primer sub-paso sin cerrar del paso en curso. */
  esElSiguiente: boolean
  /** Algo que conviene saber antes de hacerlo (por ejemplo, que es de un paso al que todavía no llega). */
  aviso?: string
  /** El documento que SICOT arma y el supervisor firma en este sub-paso, si lo hay. */
  documentoFormal?: { nombre: string }
  etiquetaAccion: string
  ocupado: boolean
  /** Por qué no se pudo cerrar la última vez que se intentó. */
  fallo?: string
  onAlternar: () => void
  onAccion: () => void
  /** Volver a abrir un sub-paso cerrado por error. Sin él, no se puede corregir. */
  onCorregir?: () => void
  /** Las herramientas del sub-paso: fotos, correos, fechas… */
  children?: ReactNode
}) {
  const idFila = idDeLaFila(sub.id)
  const idCuerpo = `${idFila}-cuerpo`
  const [verParaQue, setVerParaQue] = useState(false)
  const queEs = sub.explicacion?.queEs ?? sub.description
  const estado = sub.completed ? 'cerrado' : esElSiguiente ? 'siguiente' : 'pendiente'

  return (
    <div
      id={idFila}
      className={`substep-row substep-${estado}${abierto ? ' substep-abierto' : ''}${
        abierto && !sub.completed ? ' active-tutorial' : ''
      }`}
    >
      <button
        type="button"
        className="substep-cabecera"
        aria-expanded={abierto}
        aria-controls={idCuerpo}
        onClick={onAlternar}
      >
        <span className="substep-marca" aria-hidden="true">
          {sub.completed ? '✓' : ''}
        </span>
        <span className="substep-nombre">
          <span className="substep-codigo">{sub.id}</span>
          <span>{sub.label}</span>
        </span>
        <span className="substep-etiquetas">
          {esElSiguiente && <span className="substep-etiqueta substep-etiqueta-siguiente">Siguiente</span>}
          {documentoFormal && !sub.completed && <span className="substep-etiqueta">SICOT lo arma</span>}
          {/* El «tercer estado» de ADR-015: hecho en este equipo, todavía sin
              aceptar por el servidor. Sin el rótulo, un cierre guardado sin red
              se veía igual que uno que ya está en el expediente. */}
          {sub.pendienteDeEnviar && (
            <span
              className="substep-etiqueta substep-etiqueta-aviso"
              title="Hecho sin conexión. Se envía al servidor cuando vuelva la red."
            >
              Pendiente de enviar
            </span>
          )}
          {/* «Firmado» y «Completado» no son lo mismo, y esa diferencia importa. */}
          {sub.completed && (
            <span className="substep-etiqueta substep-etiqueta-hecho">
              {documentoFormal ? 'Firmado' : 'Completado'}
            </span>
          )}
        </span>
        <span className="substep-flecha" aria-hidden="true">
          ▼
        </span>
      </button>

      <CuerpoPlegable id={idCuerpo} abierto={abierto} className="substep-cuerpo">
        {aviso && <p className="substep-aviso">{aviso}</p>}
        {queEs && <p className="substep-que-es">{queEs}</p>}
        {sub.explicacion?.deDondeSale && (
          <p>
            <strong>Dónde se consigue:</strong> {sub.explicacion.deDondeSale}
          </p>
        )}
        {sub.explicacion?.paraQue && (
          <div>
            <button
              type="button"
              className="enlace-plegable"
              aria-expanded={verParaQue}
              aria-controls={`${idFila}-para-que`}
              onClick={() => setVerParaQue((v) => !v)}
            >
              ¿Para qué sirve?
            </button>
            <p id={`${idFila}-para-que`} hidden={!verParaQue} style={{ marginTop: 4 }}>
              {sub.explicacion.paraQue}
            </p>
          </div>
        )}
        <p className="substep-responsable">
          Responsable: {sub.responsible}
          {sub.document && <> · Documento: {sub.document}</>}
        </p>

        {children}

        {fallo && (
          <p role="alert" className="substep-aviso substep-fallo">
            {fallo}
          </p>
        )}
        {!sub.completed && (
          <div className="substep-accion">
            <button type="button" className="btn-green" onClick={onAccion} disabled={ocupado}>
              {etiquetaAccion}
            </button>
            {documentoFormal && (
              <span className="substep-nota">
                SICOT arma «{documentoFormal.nombre}» con los datos del contrato y se lo muestra; usted lo revisa y lo
                firma al final.
              </span>
            )}
          </div>
        )}
        {sub.completed && onCorregir && (
          <div className="substep-accion">
            <button type="button" className="btn-ghost" onClick={onCorregir}>
              Corregir
            </button>
            <span className="substep-nota">Si lo cerró por error, ábralo otra vez. No se borra nada.</span>
          </div>
        )}
      </CuerpoPlegable>
    </div>
  )
}
