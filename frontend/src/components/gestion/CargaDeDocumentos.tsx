// La ventana con que Gestión carga los documentos de un contrato: para
// registrarlo, o para completar uno que ya existe.
//
// SICOT dice qué documento es cada archivo y propone los datos que leyó. Nada
// se guarda sin que la persona lo confirme.

import { useEffect, useRef, useState } from 'react'
import { Modal } from '@/components/ui'
import { IconCheckCircle, IconLoader } from '@/components/icons'
import type { UploadState } from '@/types/domain'
import type { ContratoResponse, ExtraccionContratoResponse } from '@/services/api/types'
import { ApiError } from '@/services/api/client'
import { motivoDelServidor } from '@/services/api/errores'
import { actualizarContrato, crearContrato } from '@/services/contratoService'
import { extraerDatosContrato, getFormatos, subirDocumento } from '@/services/documentoService'
import Aviso from './Aviso'
import CamposDelContrato from './CamposDelContrato'
import CompletarContrato from './CompletarContrato'
import { ArchivosPorGuardar, DocumentosLeidos } from './ListasDeArchivos'
import ZonaDeArchivos from './ZonaDeArchivos'
import { motivoParaNoCargar, opcionesDeSubida, type ArchivoDeCarga } from './archivosDeLaCarga'
import {
  camposQueFaltan,
  cuerpoDelContrato,
  cuerpoDeLaCorreccion,
  enumerar,
  FORMULARIO_VACIO,
  legible,
  mismoNumero,
  propuestaDe,
  revisarFormulario,
  type Campo,
  type FormularioDeContrato,
  type Propuesta,
} from './formularioDelContrato'
import { mismaPersona } from './lecturaDeLaFicha'

export interface SupervisorOption {
  id: number
  nombre: string
}

export const estaCerrado = (c: ContratoResponse) => c.estado === 'FINALIZADO' || c.estado === 'CANCELADO'

const SIN_LEER_AL_COMPLETAR =
  'No se pudieron leer los documentos. Puede guardarlos así, o volver a elegirlos en unos minutos.'

const plural = (n: number, uno: string, varios: string) => `${n} ${n === 1 ? uno : varios}`

export default function CargaDeDocumentos({
  contrato = null,
  contratos,
  supervisores,
  supervisoresConsultados,
  onCerrar,
  onCreado,
  onCompletado,
  onAsignar,
}: {
  /** El contrato que se va a completar; null para registrar uno nuevo. */
  contrato?: ContratoResponse | null
  contratos: ContratoResponse[]
  supervisores: SupervisorOption[]
  supervisoresConsultados: boolean
  onCerrar: () => void
  onCreado: (contrato: ContratoResponse, supervisor: string | null) => Promise<void>
  onCompletado: (contrato: ContratoResponse) => Promise<void>
  /** Cierra esta ventana y abre la de asignar, con el nombre que trae la designación. */
  onAsignar: (contrato: ContratoResponse, nombre: string) => void
}) {
  // Puede cambiar en el camino: si lo que se cargó es de un contrato que ya
  // está en SICOT, se ofrece completarlo en vez de crearlo dos veces.
  const [destino, setDestino] = useState(contrato)
  const [paso, setPaso] = useState<UploadState>('idle')
  const [archivos, setArchivos] = useState<ArchivoDeCarga[]>([])
  const [lectura, setLectura] = useState<ExtraccionContratoResponse | null>(null)
  const [propuesta, setPropuesta] = useState<Propuesta | null>(null)
  const [errorLectura, setErrorLectura] = useState('')
  // Sin valor por defecto en ningún campo: un tipo o un centro que nadie eligió
  // se guardaba como si fuera un dato real del contrato.
  const [form, setForm] = useState<FormularioDeContrato>(FORMULARIO_VACIO)
  const [editado, setEditado] = useState(false)
  const [supervisor, setSupervisor] = useState('')
  const [errores, setErrores] = useState<Partial<Record<Campo, string>>>({})
  const [errorGuardar, setErrorGuardar] = useState('')
  const [guardando, setGuardando] = useState(false)
  const [confirmarReinicio, setConfirmarReinicio] = useState(false)
  // El resultado: el contrato guardado y los archivos que no entraron.
  const [guardado, setGuardado] = useState<ContratoResponse | null>(null)
  const [datosCambiados, setDatosCambiados] = useState(0)
  const [fallidos, setFallidos] = useState<ArchivoDeCarga[]>([])
  const campos = useRef<HTMLDivElement>(null)
  // Cada lectura lleva su número: si se canceló o se eligió otro archivo, la
  // respuesta que llegue tarde es de un intento que ya no cuenta.
  const intento = useRef(0)

  const empezarDeNuevo = () => {
    intento.current++
    setPaso('idle')
    setArchivos([])
    setLectura(null)
    setPropuesta(null)
    setErrorLectura('')
    setForm(FORMULARIO_VACIO)
    setEditado(false)
    setSupervisor('')
    setErrores({})
    setErrorGuardar('')
    setConfirmarReinicio(false)
    setDestino(contrato)
  }

  const leer = async (elegidos: File[]) => {
    const motivo = motivoParaNoCargar(elegidos)
    if (motivo) {
      setErrorLectura(motivo)
      return
    }
    // Todo lo que dejó escrito la ficha anterior se borra antes de leer: si la
    // lectura fallaba, el formulario aparecía con el correo del contratista y el
    // enlace del SECOP del contrato anterior, y se guardaban en el nuevo.
    empezarDeNuevo()
    const este = intento.current
    setArchivos(elegidos.map((archivo) => ({ archivo })))
    setPaso('analyzing')
    try {
      const resultado = await extraerDatosContrato(elegidos)
      if (este !== intento.current) return
      const leido = propuestaDe(resultado)
      setArchivos(elegidos.map((archivo, i) => ({ archivo, leido: resultado.documentos?.[i] })))
      setLectura(resultado)
      setPropuesta(leido)
      setForm({ ...FORMULARIO_VACIO, ...leido.valores })
      // La designación nombra al supervisor: si es un usuario de SICOT, queda
      // preseleccionado. Si no lo es, no se adivina: Gestión elige.
      const designado = resultado.supervisorDesignado
      const coincide = designado ? supervisores.find((s) => mismaPersona(s.nombre, designado)) : undefined
      if (coincide) setSupervisor(String(coincide.id))
      setPaso('detect')
    } catch (e) {
      if (este !== intento.current) return
      // Un 4xx es algo de los archivos (dañado, de dos contratos distintos): se
      // vuelve a elegir. Lo demás es del servidor o de la red, y no puede
      // impedir registrar el contrato: los datos se escriben a mano.
      if (e instanceof ApiError && e.status >= 400 && e.status < 500) {
        setArchivos([])
        setPaso('idle')
        setErrorLectura(motivoDelServidor(e, ''))
        return
      }
      setErrorLectura(
        destino
          ? SIN_LEER_AL_COMPLETAR
          : 'No se pudieron leer los documentos. Diligencie los datos a mano: los archivos se guardan igual con el contrato.',
      )
      setPaso(destino ? 'detect' : 'review')
    }
  }

  // Devuelve los que no entraron. Se cuentan los que de verdad quedaron
  // guardados: antes se tragaban los fallos y se informaba «N documentos
  // adjuntos» con el número de archivos ELEGIDOS.
  const subir = async (contratoId: number, lista: ArchivoDeCarga[]): Promise<ArchivoDeCarga[]> => {
    // El catálogo solo sirve para etiquetar: sin él, el archivo se guarda igual.
    const formatos = lista.some((a) => opcionesDeSubida(a, [])) ? await getFormatos().catch(() => []) : []
    const entraron = await Promise.all(
      lista.map((a) =>
        subirDocumento(contratoId, a.archivo, opcionesDeSubida(a, formatos)).then(
          () => true,
          () => false,
        ),
      ),
    )
    return lista.filter((_, i) => !entraron[i])
  }

  const crear = async () => {
    if (guardando) return
    const faltantes = revisarFormulario(form, campos.current)
    setErrores(faltantes)
    if (Object.keys(faltantes).length > 0) return
    setGuardando(true)
    setErrorGuardar('')
    try {
      const creado = await crearContrato({
        ...cuerpoDelContrato(form),
        supervisorId: supervisor ? Number(supervisor) : null,
        correoContratista: form.correoContratista.trim() || null,
        telefonoContratista: form.telefonoContratista.trim() || null,
      })
      // El contrato ya está creado: que falle un archivo no es motivo para
      // abortar, pero sí para decirlo.
      setFallidos(await subir(creado.id, archivos))
      setGuardado(creado)
      await onCreado(creado, supervisores.find((s) => String(s.id) === supervisor)?.nombre ?? null)
      setPaso('done')
    } catch (e) {
      setErrorGuardar(motivoDelServidor(e, 'No se pudo crear el contrato. Revise la conexión e intente de nuevo.'))
    } finally {
      setGuardando(false)
    }
  }

  const completar = async (nuevo: FormularioDeContrato | null, cambios: number) => {
    if (guardando || !destino) return
    setGuardando(true)
    setErrorGuardar('')
    try {
      const actualizado = nuevo ? await actualizarContrato(destino.id, cuerpoDeLaCorreccion(nuevo, destino)) : destino
      setFallidos(await subir(destino.id, archivos))
      setDatosCambiados(cambios)
      setGuardado(actualizado)
      await onCompletado(actualizado)
      setPaso('done')
    } catch (e) {
      setErrorGuardar(motivoDelServidor(e, 'No se pudo guardar en el contrato. Revise la conexión e intente de nuevo.'))
    } finally {
      setGuardando(false)
    }
  }

  const reintentar = async () => {
    if (guardando || !guardado) return
    setGuardando(true)
    try {
      setFallidos(await subir(guardado.id, fallidos))
    } finally {
      setGuardando(false)
    }
  }

  // La designación nombra a alguien que todavía no tiene cuenta: el paso
  // siguiente es invitarlo, así que se abre la invitación con su nombre en vez
  // de dejar a Gestión buscando «Asignar supervisor» en la tabla. Si eligió a
  // otro de la lista, o a nadie habiendo cuenta, no se insiste. Si la lista no
  // se pudo consultar, tampoco: vacía no dice que no tenga cuenta.
  const designado = lectura?.supervisorDesignado?.trim()
  const sinCuenta =
    designado && supervisoresConsultados && !supervisores.some((s) => mismaPersona(s.nombre, designado))
      ? designado
      : null
  const porInvitar = !destino && !supervisor ? sinCuenta : null

  // Creado y con todo adjunto, la ventana se quita sola. Si algún archivo no
  // entró se queda abierta con el aviso, y al completar un contrato también:
  // ahí lo que se lee es qué cambió.
  const seCierraSola = paso === 'done' && !destino && fallidos.length === 0
  useEffect(() => {
    if (!seCierraSola || !guardado) return
    if (porInvitar) {
      onAsignar(guardado, porInvitar)
      return
    }
    const cierre = setTimeout(onCerrar, 1200)
    return () => clearTimeout(cierre)
    // Solo al llegar al final: los manejadores cambian en cada render del panel
    // y con ellos aquí el cierre se reiniciaría sin fin.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [seCierraSola])

  const cerrar = () => {
    if (paso === 'done' && guardado && porInvitar) onAsignar(guardado, porInvitar)
    else onCerrar()
  }

  const yaExiste =
    destino || paso === 'done' ? undefined : contratos.find((c) => mismoNumero(c.numeroContrato, form.numeroContrato))
  const nadaSirve = !!lectura?.documentos && !lectura.documentos.some((d) => d.aportaDatos)
  const hayIlegibles = archivos.some((a) => a.leido && !a.leido.leido)
  const faltan = camposQueFaltan(form)

  const avisoDeRepetido = yaExiste && (
    <Aviso tono="atencion">
      El contrato <strong>{yaExiste.numeroContrato}</strong> ya está en SICOT
      {estaCerrado(yaExiste) ? (
        ' y está cerrado: no admite documentos nuevos.'
      ) : archivos.length === 0 ? (
        '. Para cambiar sus datos, cierre esta ventana y use «Editar» en la lista.'
      ) : (
        <>
          . ¿Agregar estos documentos y completar sus datos?
          <button
            type="button"
            className="btn-green"
            onClick={() => {
              setDestino(yaExiste)
              if (errorLectura) setErrorLectura(SIN_LEER_AL_COMPLETAR)
              setPaso('detect')
            }}
            style={{ display: 'block', padding: '8px 14px', fontSize: 13, marginTop: 8 }}
          >
            Sí, agregarlos a ese contrato
          </button>
        </>
      )}
    </Aviso>
  )

  return (
    <Modal
      title={destino ? `Cargar documentos de ${destino.numeroContrato}` : 'Cargar nueva ficha de contrato'}
      onClose={cerrar}
      width={600}
      // La revisión tiene veinte campos: un toque fuera borraba todo lo
      // corregido a mano. Se sigue cerrando con «×» y con Escape.
      cerrarAlTocarFuera={false}
      // Se esconde la «×» solo mientras la ventana se va a cerrar sola.
      hideClose={seCierraSola}
    >
      {paso === 'idle' && (
        <div style={{ display: 'grid', gap: 14 }}>
          <ZonaDeArchivos onElegidos={leer} />
          {errorLectura && <Aviso tono="error">{errorLectura}</Aviso>}
          <p style={PARRAFO}>
            {destino
              ? 'Cargue el Acta de Inicio firmada u otro documento de este contrato. SICOT le muestra qué datos trae y usted decide cuáles guardar.'
              : 'Cargue el Acta de Inicio firmada y, si la tiene, la Designación (GCCON-F-032). SICOT reconoce cada documento y lee sus datos; usted los revisa antes de crear el contrato.'}{' '}
            Los archivos quedan guardados con el contrato.
          </p>
          <p style={PARRAFO}>
            Si el acta es una foto o un escaneo, SICOT todavía no la puede leer
            {destino ? ', pero sí guardarla.' : ': escriba los datos a mano o tráigalos del SECOP II con el número.'}
          </p>
          {!destino && (
            <button
              type="button"
              className="btn-ghost"
              onClick={() => {
                setErrorLectura('')
                setPaso('review')
              }}
              style={{ padding: '10px 0', fontSize: 13 }}
            >
              Escribir los datos a mano
            </button>
          )}
        </div>
      )}

      {paso === 'analyzing' && <Espera archivos={archivos} onCancelar={empezarDeNuevo} />}

      {paso === 'detect' && destino && (
        <CompletarContrato
          contrato={destino}
          lectura={lectura}
          propuesta={propuesta}
          archivos={archivos}
          onArchivos={setArchivos}
          errorLectura={errorLectura}
          guardando={guardando}
          error={errorGuardar}
          onGuardar={completar}
          onElegirOtro={empezarDeNuevo}
        />
      )}

      {paso === 'detect' && !destino && lectura && propuesta && (
        <div style={{ display: 'grid', gap: 16 }}>
          {nadaSirve && (
            <Aviso tono="atencion">
              {propuesta.delSecop.length > 0 ? (
                <>
                  Ningún archivo trae los datos del contrato, pero sí su número. Con él se trajo del SECOP II:{' '}
                  {enumerar(propuesta.delSecop)}.
                </>
              ) : (
                'Ningún archivo trae los datos del contrato.'
              )}
            </Aviso>
          )}
          <DocumentosLeidos archivos={archivos} />
          {Object.keys(propuesta.valores).length > 0 && (
            <dl style={{ display: 'grid', gap: 6, margin: 0 }}>
              {(
                [
                  ['Contrato', 'numeroContrato'],
                  ['Contratista', 'contratista'],
                  ['Valor', 'valor'],
                  ['Inicio', 'fechaInicio'],
                  ['Terminación', 'fechaFin'],
                ] as [string, Campo][]
              ).map(([nombre, campo]) => (
                <div key={campo} style={{ display: 'flex', gap: 12, justifyContent: 'space-between', fontSize: 13 }}>
                  <dt style={{ color: 'var(--text-secondary)' }}>{nombre}</dt>
                  <dd style={{ margin: 0, textAlign: 'right', color: 'var(--text-primary)', overflowWrap: 'anywhere' }}>
                    {propuesta.valores[campo] ? legible(campo, propuesta.valores[campo]) : 'no venía'}
                  </dd>
                </div>
              ))}
            </dl>
          )}
          {!nadaSirve && propuesta.delSecop.length > 0 && (
            <p style={PARRAFO}>Los documentos no traían y se tomó del SECOP II: {enumerar(propuesta.delSecop)}.</p>
          )}
          {propuesta.diferencias.length > 0 && (
            <p style={PARRAFO}>
              Hay datos que no coinciden con el SECOP II ({enumerar(propuesta.diferencias.map((d) => d.campo))}): en el
              paso siguiente elige cuál queda.
            </p>
          )}
          {lectura.consultaSecop === 'SIN_CONEXION' && (
            <p style={PARRAFO}>
              No hubo conexión con el SECOP II para completar lo que falta. En el paso siguiente puede volver a
              intentarlo.
            </p>
          )}
          {hayIlegibles && faltan.length > 0 && (
            <p style={PARRAFO}>
              <strong style={{ color: 'var(--text-primary)' }}>Por escribir a mano:</strong> {enumerar(faltan)}.
            </p>
          )}
          {avisoDeRepetido}
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button
              type="button"
              className={nadaSirve ? 'btn-green' : 'btn-ghost'}
              onClick={empezarDeNuevo}
              style={{ flex: 1, padding: '10px 0', fontSize: 13, minWidth: 150 }}
            >
              Elegir otro archivo
            </button>
            <button
              type="button"
              className={nadaSirve || yaExiste ? 'btn-ghost' : 'btn-green'}
              onClick={() => setPaso('review')}
              style={{ flex: 1, padding: '10px 0', fontSize: 13, minWidth: 150 }}
            >
              {Object.keys(propuesta.valores).length === 0 ? 'Escribir los datos a mano' : 'Revisar los datos'}
            </button>
          </div>
        </div>
      )}

      {paso === 'review' && (
        <div style={{ display: 'grid', gap: 18 }}>
          {errorLectura ? (
            <Aviso tono="error">{errorLectura}</Aviso>
          ) : (
            <p style={PARRAFO}>
              {lectura
                ? 'Compare con el documento y corrija lo que haga falta. Nada se guarda hasta que oprima «Crear el contrato».'
                : 'Escriba los datos del contrato. Con el número puede traer del SECOP II los que ya estén publicados.'}
            </p>
          )}
          {avisoDeRepetido}
          <CamposDelContrato
            ref={campos}
            form={form}
            onCambio={(cambios) => {
              setEditado(true)
              setForm((antes) => ({ ...antes, ...cambios }))
            }}
            propuesta={propuesta ?? undefined}
            errores={errores}
          >
            <div>
              <label style={{ display: 'block' }}>
                <span style={{ display: 'block', fontSize: 11.5, color: 'var(--text-secondary)', marginBottom: 4 }}>
                  Supervisor asignado
                </span>
                <select
                  value={supervisor}
                  onChange={(e) => {
                    setEditado(true)
                    setSupervisor(e.target.value)
                  }}
                >
                  <option value="">{supervisores.length === 0 ? '— Sin asignar —' : '— Elija el supervisor —'}</option>
                  {supervisores.map((s) => (
                    <option key={s.id} value={String(s.id)}>
                      {s.nombre}
                    </option>
                  ))}
                </select>
              </label>
              {designado && (
                <p style={{ ...PARRAFO, marginTop: 5 }}>
                  El documento nombra como supervisor a{' '}
                  <strong style={{ color: 'var(--text-primary)' }}>{designado}</strong>
                  {sinCuenta &&
                    ' — no coincide con ningún supervisor activo de SICOT. Si ya tiene cuenta, elíjalo de la lista. Si no, déjelo sin elegir: al crear el contrato se abre la invitación por correo con su nombre.'}
                </p>
              )}
            </div>
          </CamposDelContrato>

          {archivos.length > 0 && <ArchivosPorGuardar archivos={archivos} onCambiar={setArchivos} />}

          {errorGuardar && <Aviso tono="error">{errorGuardar}</Aviso>}

          {confirmarReinicio ? (
            <Aviso tono="atencion">
              Se borra lo que ya escribió. ¿Empezar de nuevo?
              <div style={{ display: 'flex', gap: 10, marginTop: 8, flexWrap: 'wrap' }}>
                <button type="button" className="btn-ghost" onClick={empezarDeNuevo} style={BOTON_CORTO}>
                  Sí, empezar de nuevo
                </button>
                <button
                  type="button"
                  className="btn-green"
                  onClick={() => setConfirmarReinicio(false)}
                  style={BOTON_CORTO}
                >
                  Seguir con este
                </button>
              </div>
            </Aviso>
          ) : (
            <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn-ghost"
                onClick={() => (editado ? setConfirmarReinicio(true) : empezarDeNuevo())}
                disabled={guardando}
                style={{ flex: 1, padding: '10px 8px', fontSize: 13, minWidth: 200 }}
              >
                {archivos.length > 0 ? 'Empezar de nuevo con otros archivos' : 'Volver a elegir archivos'}
              </button>
              <button
                type="button"
                className="btn-green"
                onClick={crear}
                disabled={guardando}
                style={{ flex: 1, padding: '10px 8px', fontSize: 13, minWidth: 170 }}
              >
                {guardando ? 'Guardando…' : 'Crear el contrato'}
              </button>
            </div>
          )}
        </div>
      )}

      {paso === 'done' && guardado && (
        <div role="status" style={{ textAlign: 'center', padding: '24px 0' }}>
          <IconCheckCircle size={44} style={{ color: 'var(--accent)', margin: '0 auto 12px' }} />
          <p style={{ color: 'var(--accent)', fontSize: 15, fontWeight: 600, margin: 0 }}>
            {!destino ? 'Contrato creado.' : datosCambiados > 0 ? 'Contrato actualizado.' : 'Documentos guardados.'}
          </p>
          {/* No se dice "ha sido notificado": SICOT no envía ningún aviso al
              crear un contrato — solo escribe un registro de auditoría. Prometer
              una notificación inexistente haría que el supervisor no se
              enterara y nadie lo supiera. */}
          <p style={{ color: 'var(--text-secondary)', fontSize: 13, marginTop: 8 }}>
            {destino
              ? datosCambiados > 0 && `${plural(datosCambiados, 'dato guardado', 'datos guardados')}.`
              : [guardado.tipoContrato, `Supervisor: ${guardado.supervisorNombre ?? '— Sin asignar —'}`]
                  .filter(Boolean)
                  .join(' · ')}
          </p>
          {archivos.length > 0 && (
            <p
              style={{
                color: fallidos.length > 0 ? 'var(--chip-red)' : 'var(--text-secondary)',
                fontSize: 12.5,
                marginTop: 6,
              }}
            >
              {fallidos.length === 0
                ? `${plural(archivos.length, 'documento adjunto', 'documentos adjuntos')} al contrato.`
                : `Se adjuntaron ${archivos.length - fallidos.length} de ${archivos.length} documentos. ` +
                  `${destino ? 'Los datos quedaron guardados' : 'El contrato quedó creado'}; no se ${fallidos.length === 1 ? 'pudo' : 'pudieron'} cargar: ` +
                  `${fallidos.map((a) => a.archivo.name).join(', ')}.`}
            </p>
          )}
          {!seCierraSola && (
            <div style={{ display: 'flex', gap: 10, justifyContent: 'center', flexWrap: 'wrap', marginTop: 16 }}>
              {fallidos.length > 0 && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={reintentar}
                  disabled={guardando}
                  style={BOTON_CORTO}
                >
                  {guardando ? 'Cargando…' : 'Reintentar'}
                </button>
              )}
              {destino && designado && !guardado.supervisorId && (
                <button
                  type="button"
                  className="btn-ghost"
                  onClick={() => onAsignar(guardado, designado)}
                  style={BOTON_CORTO}
                >
                  Asignar a {designado}
                </button>
              )}
              <button type="button" className="btn-green" onClick={cerrar} style={BOTON_CORTO}>
                {porInvitar ? `Invitar a ${porInvitar}` : 'Cerrar'}
              </button>
            </div>
          )}
        </div>
      )}
    </Modal>
  )
}

const PARRAFO = { fontSize: 12.5, color: 'var(--text-secondary)', margin: 0, lineHeight: 1.5 } as const
const BOTON_CORTO = { padding: '8px 16px', fontSize: 13 } as const

/**
 * La espera de la lectura. La subida y la lectura van en la misma petición y no
 * hay forma de medir cuánto falta: se dice cuánto lleva, no un porcentaje
 * inventado, y se puede cancelar.
 */
function Espera({ archivos, onCancelar }: { archivos: ArchivoDeCarga[]; onCancelar: () => void }) {
  const [segundos, setSegundos] = useState(0)
  useEffect(() => {
    const desde = Date.now()
    const reloj = setInterval(() => setSegundos(Math.round((Date.now() - desde) / 1000)), 1000)
    return () => clearInterval(reloj)
  }, [])
  return (
    <div style={{ textAlign: 'center', padding: '28px 0' }}>
      <IconLoader size={30} style={{ color: 'var(--accent)', margin: '0 auto 16px' }} />
      <p role="status" style={{ color: 'var(--accent)', fontSize: 14, fontWeight: 600 }}>
        Analizando {plural(archivos.length, 'documento', 'documentos')}…
      </p>
      <p style={{ ...PARRAFO, marginTop: 6 }}>
        Casi siempre toma unos segundos. Si el documento no dice claramente el objeto o el tipo de contrato, puede
        tardar hasta un minuto y medio.
      </p>
      {/* Fuera del «status»: el lector de pantalla no tiene que leer cada segundo. */}
      <p aria-hidden style={{ ...PARRAFO, marginTop: 6 }}>
        Lleva {segundos} s
      </p>
      <ul
        style={{ listStyle: 'none', padding: 0, margin: '10px 0 16px', fontSize: 12, color: 'var(--text-secondary)' }}
      >
        {archivos.map((a, i) => (
          <li key={`${a.archivo.name}-${i}`} style={{ overflowWrap: 'anywhere' }}>
            {a.archivo.name}
          </li>
        ))}
      </ul>
      <button type="button" className="btn-ghost" onClick={onCancelar} style={BOTON_CORTO}>
        Cancelar
      </button>
    </div>
  )
}
