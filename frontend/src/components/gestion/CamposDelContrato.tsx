// Los datos generales del contrato, agrupados. Lo usan el alta y la corrección.
//
// Al venir de un documento, cada campo dice de dónde salió su dato: leído, del
// SECOP II o que no venía. Hasta el 31-12-2026 eran diecinueve campos seguidos
// sin distinguirlos, y quien revisaba no sabía qué comparar con el papel.

import { useEffect, useId, useState, type ReactNode, type Ref } from 'react'
import { getDatosDelSecop } from '@/services/documentoService'
import { motivoDelServidor } from '@/services/api/errores'
import { formatCOP } from '@/services/format'
import { parseValor } from './lecturaDeLaFicha'
import {
  CENTROS_COSTO,
  CONTRACT_TYPES,
  enumerar,
  legible,
  mismoDato,
  propuestaDe,
  type Campo,
  type Diferencia,
  type FormularioDeContrato,
  type Propuesta,
} from './formularioDelContrato'

interface Definicion {
  campo: Campo
  label: string
  tipo?: 'date' | 'largo'
  mono?: boolean
  opciones?: readonly string[]
}

// En el orden en que los busca quien compara el registro contra el documento.
const GRUPOS: { titulo: string; campos: Definicion[] }[] = [
  {
    titulo: 'Obligatorios',
    campos: [
      { campo: 'numeroContrato', label: 'Número de contrato', mono: true },
      { campo: 'objeto', label: 'Objeto', tipo: 'largo' },
      { campo: 'valor', label: 'Valor', mono: true },
    ],
  },
  {
    titulo: 'Contratista',
    campos: [
      { campo: 'contratista', label: 'Contratista' },
      { campo: 'contratistaNit', label: 'NIT o CC del contratista', mono: true },
      { campo: 'representanteLegal', label: 'Representante legal' },
      { campo: 'correoContratista', label: 'Correo del contratista' },
      { campo: 'telefonoContratista', label: 'Teléfono del contratista', mono: true },
    ],
  },
  {
    titulo: 'Fechas y presupuesto',
    campos: [
      { campo: 'fechaInicio', label: 'Inicio de la vigencia', tipo: 'date' },
      { campo: 'fechaFin', label: 'Fin de la vigencia', tipo: 'date' },
      { campo: 'plazo', label: 'Plazo de ejecución' },
      { campo: 'numeroRegistroPresupuestal', label: 'Número de registro presupuestal', mono: true },
      { campo: 'fechaRegistroPresupuestal', label: 'Fecha del registro presupuestal', tipo: 'date' },
      { campo: 'fechaAprobacionGarantias', label: 'Fecha de aprobación de las garantías', tipo: 'date' },
      { campo: 'centroCosto', label: 'Centro de costo', opciones: CENTROS_COSTO },
    ],
  },
  {
    titulo: 'Ejecución y supervisión',
    campos: [
      { campo: 'tipoContrato', label: 'Tipo de contrato', opciones: CONTRACT_TYPES },
      { campo: 'lugarEjecucion', label: 'Lugar de ejecución' },
      { campo: 'enlaceSecop', label: 'Enlace del proceso en SECOP II', mono: true },
      { campo: 'fechaDesignacion', label: 'Fecha de la designación', tipo: 'date' },
      { campo: 'apoyoSupervision', label: 'Apoyo a la supervisión' },
    ],
  },
]

// El valor guardado puede no estar en la lista de opciones: lo escribió otro
// contrato, otra versión de la lista o la extracción con IA. Se añade como
// opción en vez de descartarlo, porque un <select> que no contiene su propio
// valor lo pierde al guardar sin que nadie lo note.
const opcionesCon = (opciones: readonly string[], valor: string): string[] =>
  valor && !opciones.includes(valor) ? [valor, ...opciones] : [...opciones]

// Lo que el SECOP II no publica en sus datos abiertos aunque el contrato esté.
const NO_LOS_PUBLICA: Campo[] = [
  'fechaInicio',
  'numeroRegistroPresupuestal',
  'fechaRegistroPresupuestal',
  'fechaAprobacionGarantias',
  'lugarEjecucion',
]

type Origen = { texto: string; color: string }

export default function CamposDelContrato({
  form,
  onCambio,
  propuesta,
  errores = {},
  children,
  ref,
}: {
  form: FormularioDeContrato
  onCambio: (cambios: Partial<FormularioDeContrato>) => void
  /** Lo leído de los documentos. Sin ella no se dice de dónde salió cada dato. */
  propuesta?: Propuesta
  /** Se anuncian y se enfoca el primero cada vez que cambian (al intentar guardar). */
  errores?: Partial<Record<Campo, string>>
  /** Campos propios de quien lo usa (el supervisor, al crear). */
  children?: ReactNode
  ref?: Ref<HTMLDivElement>
}) {
  const base = useId()
  const [consultando, setConsultando] = useState(false)
  const [avisoSecop, setAvisoSecop] = useState('')
  // Lo que trajo el botón del SECOP, para marcarlo igual que lo de la lectura.
  const [traido, setTraido] = useState<Partial<FormularioDeContrato>>({})
  const [diferenciasTraidas, setDiferenciasTraidas] = useState<Diferencia[]>([])

  useEffect(() => {
    const primero = GRUPOS.flatMap((g) => g.campos).find((c) => errores[c.campo])
    if (primero) document.getElementById(`${base}-${primero.campo}`)?.focus()
  }, [errores, base])

  const traerDelSecop = async () => {
    if (!form.numeroContrato.trim()) {
      setAvisoSecop('Escriba primero el número del contrato, como aparece en el SECOP II (CO1.PCCNTR.…).')
      return
    }
    setConsultando(true)
    setAvisoSecop('')
    try {
      const respuesta = await getDatosDelSecop(form.numeroContrato.trim())
      if (respuesta.consultaSecop === 'SIN_CONEXION') {
        setAvisoSecop('No hubo conexión con el SECOP II. Intente de nuevo en unos minutos o escriba los datos a mano.')
        return
      }
      if (respuesta.consultaSecop !== 'CONSULTADO') {
        setAvisoSecop(
          'El SECOP II todavía no publica ese contrato en sus datos abiertos; suele tardar unos días. ' +
            'Revise el número o escriba los datos a mano.',
        )
        return
      }
      const encontrados = propuestaDe(respuesta).valores
      delete encontrados.numeroContrato // es el que se consultó
      const pares = Object.entries(encontrados) as [Campo, string][]
      const nuevos = pares.filter(([campo]) => !form[campo].trim())
      setTraido(encontrados)
      setDiferenciasTraidas(
        pares
          .filter(
            ([campo, secop]) =>
              form[campo].trim() && COMPARABLES.includes(campo) && !mismoDato(campo, form[campo], secop),
          )
          .map(([campo, secop]) => ({ campo, aqui: form[campo], secop })),
      )
      if (nuevos.length > 0) onCambio(Object.fromEntries(nuevos))
      const faltan = NO_LOS_PUBLICA.filter((c) => !form[c].trim())
      setAvisoSecop(
        (nuevos.length > 0
          ? `Del SECOP II se llenó: ${enumerar(nuevos.map(([campo]) => campo))}. Lo que ya estaba escrito no cambió.`
          : 'El SECOP II no tiene datos que falten aquí. Lo que ya estaba escrito no cambió.') +
          (faltan.length > 0 ? ` El SECOP II no publica: ${enumerar(faltan)}. Eso se escribe a mano.` : ''),
      )
    } catch (e) {
      setAvisoSecop(motivoDelServidor(e, 'No se pudo consultar el SECOP II. Revise la conexión e intente de nuevo.'))
    } finally {
      setConsultando(false)
    }
  }

  const origenDe = (campo: Campo): Origen | null => {
    const actual = form[campo].trim()
    if (actual && actual === traido[campo]) return DEL_SECOP
    if (!propuesta) return null
    const leido = propuesta.valores[campo]
    if (!leido) return actual ? null : NO_VENIA
    if (actual !== leido) return CORREGIDO
    return propuesta.delSecop.includes(campo)
      ? DEL_SECOP
      : { texto: `leído ${propuesta.procedencia}`, color: 'var(--accent)' }
  }

  const diferencias = [...(propuesta?.diferencias ?? []), ...diferenciasTraidas]

  const pintar = (d: Definicion) => {
    const id = `${base}-${d.campo}`
    const obligatorio = GRUPOS[0].campos.includes(d)
    const origen = origenDe(d.campo)
    const error = errores[d.campo]
    const diferencia = diferencias.find((x) => x.campo === d.campo)
    const comun = {
      id,
      'data-campo': d.campo,
      value: form[d.campo],
      'aria-required': obligatorio || undefined,
      'aria-invalid': error ? true : undefined,
      'aria-describedby': [origen && `${id}-origen`, error && `${id}-error`].filter(Boolean).join(' ') || undefined,
      onChange: (e: { target: { value: string } }) => onCambio({ [d.campo]: e.target.value }),
    }
    const estilo = {
      width: '100%',
      padding: '8px 12px',
      fontFamily: d.mono || d.tipo === 'date' ? 'var(--font-mono)' : 'inherit',
      fontSize: 13,
      ...(error ? { borderColor: 'var(--chip-red)' } : {}),
    }
    const pesos = d.campo === 'valor' ? parseValor(form.valor) : null
    return (
      <div key={d.campo} style={{ gridColumn: d.tipo === 'largo' ? '1 / -1' : undefined, minWidth: 0 }}>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'baseline', marginBottom: 4 }}>
          <label htmlFor={id} style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>
            {d.label}
          </label>
          {/* Fuera de la etiqueta: el lector de pantalla ya lo dice con aria-required. */}
          {obligatorio && (
            <span aria-hidden style={{ color: 'var(--alert-leve)', marginLeft: -5 }}>
              *
            </span>
          )}
          {origen && (
            <span id={`${id}-origen`} style={{ marginLeft: 'auto', fontSize: 11, color: origen.color }}>
              {origen.texto}
            </span>
          )}
        </div>
        {d.opciones ? (
          <select {...comun}>
            <option value="">— Sin especificar —</option>
            {opcionesCon(d.opciones, form[d.campo]).map((o) => (
              <option key={o} value={o}>
                {o}
              </option>
            ))}
          </select>
        ) : d.tipo === 'largo' ? (
          <textarea {...comun} rows={3} style={{ ...estilo, resize: 'vertical' }} />
        ) : (
          <input {...comun} type={d.tipo === 'date' ? 'date' : 'text'} style={estilo} />
        )}
        {pesos !== null && (
          <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-secondary)', marginTop: 3 }}>
            Son {formatCOP(pesos)}
          </span>
        )}
        {error && (
          <span
            id={`${id}-error`}
            role="alert"
            style={{ display: 'block', fontSize: 12, color: 'var(--chip-red)', marginTop: 3 }}
          >
            {error}
          </span>
        )}
        {diferencia && (
          <EleccionDeFuente
            diferencia={diferencia}
            quien={propuesta?.diferencias.includes(diferencia) ? 'El documento dice' : 'Aquí decía'}
            actual={form[d.campo]}
            onElegir={(valor) => onCambio({ [d.campo]: valor })}
          />
        )}
      </div>
    )
  }

  return (
    <div ref={ref} style={{ display: 'grid', gap: 18 }}>
      <p style={{ fontSize: 12, color: 'var(--text-secondary)', margin: 0 }}>
        Los campos con * son obligatorios. Los demás se pueden completar después.
      </p>
      {GRUPOS.map((g, i) => (
        <fieldset key={g.titulo} style={{ border: 'none', margin: 0, padding: 0, minWidth: 0 }}>
          <legend
            style={{ fontSize: 12.5, fontWeight: 700, color: 'var(--text-primary)', padding: 0, marginBottom: 8 }}
          >
            {g.titulo}
          </legend>
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fit, minmax(min(200px, 100%), 1fr))',
              gap: 12,
            }}
          >
            {g.campos.map((d) => [
              pintar(d),
              d.campo === 'numeroContrato' && (
                <div key="secop" style={{ alignSelf: 'start', paddingTop: 20 }}>
                  <button
                    type="button"
                    className="btn-ghost"
                    onClick={traerDelSecop}
                    disabled={consultando}
                    style={{ width: '100%', padding: '8px 12px', fontSize: 12.5 }}
                  >
                    {consultando ? 'Consultando el SECOP II…' : 'Traer los datos del SECOP'}
                  </button>
                </div>
              ),
            ])}
            {i === 0 && (
              <div role="status" style={{ gridColumn: '1 / -1', fontSize: 12.5, color: 'var(--text-secondary)' }}>
                {avisoSecop}
              </div>
            )}
          </div>
        </fieldset>
      ))}
      {children}
    </div>
  )
}

const DEL_SECOP: Origen = { texto: 'del SECOP II', color: 'var(--chip-blue)' }
const NO_VENIA: Origen = { texto: 'no venía en los documentos', color: 'var(--alert-leve)' }
const CORREGIDO: Origen = { texto: 'cambiado por usted', color: 'var(--text-secondary)' }

// Los datos en que una diferencia con el SECOP dice algo. El objeto y los
// nombres se escriben de tantas formas que casi todo saldría distinto.
const COMPARABLES: Campo[] = ['valor', 'contratistaNit', 'fechaFin', 'tipoContrato']

/** El documento dice una cosa y el SECOP II otra: se enseñan las dos y elige la persona. */
function EleccionDeFuente({
  diferencia,
  quien,
  actual,
  onElegir,
}: {
  diferencia: Diferencia
  quien: string
  actual: string
  onElegir: (valor: string) => void
}) {
  const { campo, aqui, secop } = diferencia
  const usaElSecop = mismoDato(campo, actual, secop)
  return (
    <div style={{ marginTop: 6, fontSize: 12, lineHeight: 1.5, color: 'var(--text-secondary)' }}>
      <span style={{ color: 'var(--alert-leve)', fontWeight: 600 }}>No coinciden.</span> {quien}{' '}
      <strong style={{ color: 'var(--text-primary)' }}>{legible(campo, aqui)}</strong> y el SECOP II publica{' '}
      <strong style={{ color: 'var(--text-primary)' }}>{legible(campo, secop)}</strong>.{' '}
      <button
        type="button"
        className="btn-ghost"
        onClick={() => onElegir(usaElSecop ? aqui : secop)}
        style={{ padding: '3px 10px', fontSize: 12, marginTop: 4 }}
      >
        {usaElSecop ? 'Volver al anterior' : 'Usar el del SECOP II'}
      </button>
    </div>
  )
}
