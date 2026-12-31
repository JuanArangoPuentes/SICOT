// Agregarle a un contrato que ya existe lo que trae un documento nuevo: casi
// siempre el Acta de Inicio, que llega días después de la designación con la
// que se registró. Hasta el 31-12-2026 esa acta no tenía por dónde entrar:
// Gestión copiaba los datos a mano en la corrección y el archivo no quedaba.
//
// Nada cambia sin que la persona lo acepte: lo que está vacío se propone
// marcado, y lo que ya tenía un dato distinto se queda como está hasta que ella
// elija el otro.

import { useId, useState } from 'react'
import type { ContratoResponse, ExtraccionContratoResponse } from '@/services/api/types'
import Aviso from './Aviso'
import type { ArchivoDeCarga } from './archivosDeLaCarga'
import { ArchivosPorGuardar, DocumentosLeidos } from './ListasDeArchivos'
import {
  CAMPOS,
  formularioDe,
  legible,
  mismoDato,
  mismoNumero,
  NOMBRE_DEL_CAMPO,
  type Campo,
  type FormularioDeContrato,
  type Propuesta,
} from './formularioDelContrato'

const enMayuscula = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

const QUIEN_LO_DICE: Record<string, string> = {
  'del acta': 'El acta dice',
  'del contrato': 'El documento del contrato dice',
  'de la designación': 'La designación dice',
  'de la notificación': 'La notificación dice',
}

export default function CompletarContrato({
  contrato,
  lectura,
  propuesta,
  archivos,
  onArchivos,
  errorLectura,
  guardando,
  error,
  onGuardar,
  onElegirOtro,
}: {
  contrato: ContratoResponse
  /** null si no se pudo leer nada: los archivos se guardan igual. */
  lectura: ExtraccionContratoResponse | null
  propuesta: Propuesta | null
  archivos: ArchivoDeCarga[]
  onArchivos: (archivos: ArchivoDeCarga[]) => void
  errorLectura: string
  guardando: boolean
  error: string
  /** `form` va en null si no se aceptó ningún cambio: solo se guardan los archivos. */
  onGuardar: (form: FormularioDeContrato | null, cambios: number) => void
  onElegirOtro: () => void
}) {
  const base = useId()
  const actual = formularioDe(contrato)
  const valores = propuesta?.valores ?? {}
  // El número no se propone: si no es el mismo, el documento es de otro contrato.
  const propuestos = CAMPOS.filter((c) => c !== 'numeroContrato' && valores[c])
  const nuevos = propuestos.filter((c) => !actual[c].trim())
  const distintos = propuestos.filter((c) => actual[c].trim() && !mismoDato(c, actual[c], valores[c]!))
  const iguales = propuestos.length - nuevos.length - distintos.length

  const [elegido, setElegido] = useState<Partial<FormularioDeContrato>>(() =>
    Object.fromEntries(nuevos.map((c) => [c, valores[c]!])),
  )
  const cambios = Object.keys(elegido).length

  const elegir = (campo: Campo, valor: string | null) =>
    setElegido((antes) => {
      const despues = { ...antes }
      if (valor === null) delete despues[campo]
      else despues[campo] = valor
      return despues
    })

  const numeroLeido = lectura?.idContrato
  if (numeroLeido && !mismoNumero(numeroLeido, contrato.numeroContrato)) {
    return (
      <div style={{ display: 'grid', gap: 14 }}>
        <Aviso tono="error">
          Estos documentos son del contrato <strong>{numeroLeido}</strong>, no del{' '}
          <strong>{contrato.numeroContrato}</strong>. No se guardó nada.
        </Aviso>
        <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 }}>
          Elija el documento de este contrato. Si el que está mal es el número registrado en SICOT, corríjalo primero
          con «Editar».
        </p>
        <button type="button" className="btn-green" onClick={onElegirOtro} style={{ padding: '10px 0', fontSize: 13 }}>
          Elegir otro archivo
        </button>
      </div>
    )
  }

  const quienLoDice = (campo: Campo) =>
    propuesta?.delSecop.includes(campo)
      ? 'El SECOP II publica'
      : (QUIEN_LO_DICE[propuesta?.procedencia ?? ''] ?? 'Los documentos dicen')

  // Los dos o tres datos entre los que se elige, sin repetir el mismo.
  const opcionesDe = (campo: Campo) => {
    const opciones = [
      { quien: 'Hoy', valor: actual[campo], hoy: true },
      { quien: quienLoDice(campo), valor: valores[campo]!, hoy: false },
    ]
    const secop = propuesta?.diferencias.find((d) => d.campo === campo)?.secop
    if (secop && !opciones.some((o) => mismoDato(campo, o.valor, secop))) {
      opciones.push({ quien: 'El SECOP II publica', valor: secop, hoy: false })
    }
    return opciones
  }

  return (
    <div style={{ display: 'grid', gap: 18 }}>
      {errorLectura ? <Aviso tono="error">{errorLectura}</Aviso> : <DocumentosLeidos archivos={archivos} />}
      {!numeroLeido && (
        <Aviso tono="atencion">
          SICOT no encontró el número del contrato en estos archivos. Compruebe usted que sean del{' '}
          <strong>{contrato.numeroContrato}</strong> antes de guardarlos.
        </Aviso>
      )}

      {nuevos.length > 0 && (
        <fieldset style={{ border: 'none', margin: 0, padding: 0, minWidth: 0 }}>
          <legend style={TITULO}>Datos que el contrato no tenía</legend>
          <div style={{ display: 'grid', gap: 8 }}>
            {nuevos.map((c) => {
              const secop = propuesta?.diferencias.find((d) => d.campo === c)?.secop
              return (
                <label key={c} style={OPCION}>
                  <input
                    type="checkbox"
                    checked={c in elegido}
                    onChange={(e) => elegir(c, e.target.checked ? valores[c]! : null)}
                  />
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                    {enMayuscula(NOMBRE_DEL_CAMPO[c])}: <strong>{legible(c, valores[c]!)}</strong>{' '}
                    <span style={{ color: 'var(--text-secondary)', fontSize: 12 }}>
                      ({propuesta?.delSecop.includes(c) ? 'del SECOP II' : `leído ${propuesta?.procedencia}`}
                      {secop && `; el SECOP II publica ${legible(c, secop)}`})
                    </span>
                  </span>
                </label>
              )
            })}
          </div>
        </fieldset>
      )}

      {distintos.length > 0 && (
        <section aria-label="Datos distintos" style={{ display: 'grid', gap: 12 }}>
          <h3 style={{ ...TITULO, marginBottom: 0 }}>Datos que no coinciden: elija cuál queda</h3>
          {distintos.map((c) => (
            <fieldset key={c} style={{ border: 'none', margin: 0, padding: 0, minWidth: 0 }}>
              <legend style={{ fontSize: 12.5, color: 'var(--text-secondary)', padding: 0, marginBottom: 4 }}>
                {enMayuscula(NOMBRE_DEL_CAMPO[c])}
              </legend>
              {opcionesDe(c).map((o) => (
                <label key={o.quien} style={OPCION}>
                  <input
                    type="radio"
                    name={`${base}-${c}`}
                    checked={o.hoy ? !(c in elegido) : elegido[c] === o.valor}
                    onChange={() => elegir(c, o.hoy ? null : o.valor)}
                  />
                  <span style={{ minWidth: 0, overflowWrap: 'anywhere' }}>
                    {o.quien}: <strong>{legible(c, o.valor)}</strong>
                  </span>
                </label>
              ))}
            </fieldset>
          ))}
        </section>
      )}

      {iguales > 0 && (
        <p style={{ fontSize: 12.5, color: 'var(--text-secondary)', margin: 0 }}>
          {iguales === 1 ? 'Otro dato ya coincide' : `Otros ${iguales} datos ya coinciden`} con lo registrado.
        </p>
      )}

      <ArchivosPorGuardar archivos={archivos} onCambiar={onArchivos} />

      {error && <Aviso tono="error">{error}</Aviso>}

      <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
        <button
          type="button"
          className="btn-ghost"
          onClick={onElegirOtro}
          disabled={guardando}
          style={{ flex: 1, padding: '10px 0', fontSize: 13, minWidth: 140 }}
        >
          Elegir otro archivo
        </button>
        <button
          type="button"
          className="btn-green"
          onClick={() => onGuardar(cambios > 0 ? { ...actual, ...elegido } : null, cambios)}
          disabled={guardando || (cambios === 0 && archivos.length === 0)}
          style={{ flex: 2, padding: '10px 0', fontSize: 13, minWidth: 170 }}
        >
          {guardando ? 'Guardando…' : cambios > 0 ? 'Guardar en el contrato' : 'Guardar solo los archivos'}
        </button>
      </div>
    </div>
  )
}

const TITULO = { fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)', padding: 0, margin: '0 0 8px' } as const

const OPCION = {
  display: 'flex',
  gap: 10,
  alignItems: 'baseline',
  padding: '4px 0',
  fontSize: 13,
  lineHeight: 1.45,
  color: 'var(--text-primary)',
  cursor: 'pointer',
} as const
