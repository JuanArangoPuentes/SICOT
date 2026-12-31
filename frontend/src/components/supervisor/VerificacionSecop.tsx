// Paso 2.3 del proceso real: verificar el contrato en el SECOP II.
//
// El supervisor tenía que entrar al SECOP, buscar el contrato y comparar a ojo
// cifra por cifra. El sitio no se deja leer por un programa (responde con un
// reCAPTCHA), pero la misma información se publica como datos abiertos, y el
// backend la trae (GET /api/contratos/{id}/secop). Aquí se muestra lo que no
// coincide con SICOT y los datos clave, para que la verificación —que sigue
// siendo del supervisor— no sea transcripción a ciegas.
//
// El índice de documentos del expediente se muestra cuando los datos abiertos
// lo publican, que pasa días después de la ficha (el Lote 4: nada el 16-10,
// 110 archivos el 23-10). Cuando todavía no hay índice se dice por qué y se
// dice cómo llegar al contrato en el SECOP II con el usuario del supervisor,
// que es la vía para abrir la oferta económica y el estudio previo. Antes la
// sección desaparecía sin más, y el paso 2.4 pedía copiar las cantidades de un
// documento que nunca se mostraba.
//
// Hasta el 21-12-2026 aquí iba el enlace «Abrir el proceso en el SECOP II».
// Abría el aviso público del proceso de selección, de meses antes, y no el
// contrato, así que se quitó y en su lugar van los pasos con las capturas de
// Alex (CargaEnSecop.tsx). El backend sigue mandando enlaceProceso; no se usa.

import { useCallback, useEffect, useState } from 'react'
import { verificarEnSecop } from '@/services/contratoService'
import { motivoDelServidor } from '@/services/api/errores'
import { fechaDelCentro, formatBytes, formatCOP, formatFecha } from '@/services/format'
import type { FichaSecop, VerificacionSecopResponse } from '@/services/api/types'
import { ComoAbrirElContratoEnSecop } from './CargaEnSecop'
import { BOTON, BOTON_SECUNDARIO, EnlaceExterno } from './enlacesExternos'

type Estado =
  | { fase: 'consultando' }
  | { fase: 'lista'; datos: VerificacionSecopResponse }
  | { fase: 'error'; mensaje: string }

/** Lo que se busca ya dentro del contrato, en el menú de la captura del paso 5 de Alex. */
export const DENTRO_DEL_CONTRATO =
  'Ya dentro del contrato, en el menú numerado de la izquierda están «Documentos del Proveedor» y «Documentos del ' +
  'contrato»: busque ahí la oferta económica, con las cantidades, y el estudio previo, con las especificaciones y ' +
  'los contactos de SST y ambiental.'

export default function VerificacionSecop({
  contratoId,
  numeroContrato,
}: {
  contratoId: number
  numeroContrato: string | null | undefined
}) {
  const [estado, setEstado] = useState<Estado>({ fase: 'consultando' })

  const consultar = useCallback(() => {
    setEstado({ fase: 'consultando' })
    verificarEnSecop(contratoId)
      .then((datos) => setEstado({ fase: 'lista', datos }))
      .catch((e) =>
        setEstado({ fase: 'error', mensaje: motivoDelServidor(e, 'No se pudo consultar la verificación.') }),
      )
  }, [contratoId])

  useEffect(() => {
    consultar()
  }, [consultar])

  const caja: React.CSSProperties = { paddingLeft: 26, display: 'flex', flexDirection: 'column', gap: 8, marginTop: 6 }

  if (estado.fase === 'consultando') {
    return (
      <div style={caja}>
        <span style={{ fontSize: 11.5, color: 'var(--text-muted)' }}>Consultando lo que publica el SECOP II…</span>
      </div>
    )
  }
  if (estado.fase === 'error') {
    return (
      <div style={caja}>
        <span style={{ fontSize: 11.5, color: 'var(--alert-critica)' }}>{estado.mensaje}</span>
        <button type="button" style={{ ...BOTON, ...BOTON_SECUNDARIO, alignSelf: 'flex-start' }} onClick={consultar}>
          Volver a consultar
        </button>
      </div>
    )
  }

  const { datos } = estado
  const f = datos.ficha
  const { comparados, sinPublicar } = f ? queSeComparo(f) : { comparados: [], sinPublicar: [] }
  return (
    <div style={caja}>
      <ComoAbrirElContratoEnSecop numeroContrato={numeroContrato} despues={DENTRO_DEL_CONTRATO} />

      {!datos.disponible || !f ? (
        <span style={{ fontSize: 11.5, color: 'var(--alert-leve)' }}>{datos.motivo}</span>
      ) : (
        <>
          <span style={{ fontSize: 11, color: 'var(--text-muted)' }}>
            Publicado en los datos abiertos del SECOP II · contrato {f.estado?.toLowerCase() ?? 'sin estado'} ·
            consultado {fechaDelCentro(datos.consultadoEn)}
          </span>

          {datos.diferencias.length === 0 ? (
            comparados.length > 0 && (
              <span style={{ fontSize: 12, color: 'var(--accent)' }}>
                Lo registrado en SICOT coincide con lo publicado: {enumerar(comparados)}.
              </span>
            )
          ) : (
            <div>
              <span style={{ fontSize: 12, color: 'var(--alert-leve)' }}>
                {datos.diferencias.length === 1
                  ? 'Un dato no coincide con lo publicado:'
                  : `${datos.diferencias.length} datos no coinciden con lo publicado:`}
              </span>
              <table style={TABLA}>
                <thead>
                  <tr>
                    <th style={TH}>Dato</th>
                    <th style={TH}>En SICOT</th>
                    <th style={TH}>En el SECOP II</th>
                  </tr>
                </thead>
                <tbody>
                  {datos.diferencias.map((d) => (
                    <tr key={d.campo}>
                      <td style={TD}>{d.campo}</td>
                      <td style={TD}>{d.enSicot}</td>
                      <td style={TD}>{d.enSecop}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {/* El backend no compara lo que el SECOP no publica, y hasta el
              24-12-2026 la pantalla decía igual que todo coincidía «valor,
              fecha de terminación, contratista, NIT, representante legal y
              supervisor»: un visto bueno sobre datos que nadie había mirado. */}
          {sinPublicar.length > 0 && (
            <span style={{ fontSize: 11.5, color: 'var(--alert-leve)' }}>
              {comparados.length === 0
                ? `El SECOP II no publica ninguno de los datos que SICOT compara (${enumerar(sinPublicar)}): verifíquelos usted en el contrato.`
                : `El SECOP II no publica ${enumerar(sinPublicar)}: no se ${sinPublicar.length === 1 ? 'comparó' : 'compararon'}, verifíque${sinPublicar.length === 1 ? 'lo' : 'los'} usted en el contrato.`}
            </span>
          )}

          <div style={{ display: 'grid', gridTemplateColumns: 'auto 1fr', gap: '2px 12px', fontSize: 11.5 }}>
            <span style={ETIQUETA}>Valor</span>
            <span>{formatCOP(f.valor)}</span>
            <span style={ETIQUETA}>Plazo</span>
            <span>{f.duracion ?? '—'}</span>
            <span style={ETIQUETA}>Firma / terminación</span>
            <span>
              {formatFecha(f.fechaFirma)} / {formatFecha(f.fechaFin)}
            </span>
            {(f.inicioLiquidacion || f.finLiquidacion) && (
              <>
                <span style={ETIQUETA}>Liquidación</span>
                <span>
                  del {formatFecha(f.inicioLiquidacion)} al {formatFecha(f.finLiquidacion)}
                </span>
              </>
            )}
            {f.obligacionAmbiental != null && (
              <>
                <span style={ETIQUETA}>Obligación ambiental</span>
                <span>{f.obligacionAmbiental ? 'Sí — tenga en cuenta al profesional ambiental (paso 2.2)' : 'No'}</span>
              </>
            )}
            {f.valorPagado != null && (
              <>
                <span style={ETIQUETA}>Pagado / pendiente</span>
                <span>
                  {formatCOP(f.valorPagado)} / {formatCOP(f.valorPendienteDePago)}
                </span>
              </>
            )}
            {/* El registro de proveedores: de ahí sale el teléfono que el acta
                no trae (paso 5 de la hoja de Alex). Solo teléfono y correo. */}
            {datos.contactoProveedor && (
              <>
                <span style={ETIQUETA}>Contratista en el registro de proveedores</span>
                <span>
                  {[
                    datos.contactoProveedor.telefono ? `tel. ${datos.contactoProveedor.telefono}` : null,
                    datos.contactoProveedor.correo,
                  ]
                    .filter(Boolean)
                    .join(' · ') || 'sin teléfono ni correo utilizables publicados'}
                </span>
              </>
            )}
          </div>

          {datos.documentos.length > 0 ? (
            <DocumentosDelExpediente documentos={datos.documentos} />
          ) : (
            datos.avisoDocumentos && (
              <span style={{ fontSize: 11.5, color: 'var(--alert-leve)' }}>{datos.avisoDocumentos}</span>
            )
          )}

          {datos.garantias.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 3 }}>
              <span style={{ fontSize: 11.5, color: 'var(--text-secondary)' }}>Garantías registradas</span>
              {datos.garantias.map((g) => (
                <span key={`${g.numero}-${g.valor}-${g.vigenteHasta}`} style={{ fontSize: 11.5 }}>
                  {g.aseguradora ?? 'Aseguradora sin dato'} · póliza {g.numero ?? 'sin número'} · {formatCOP(g.valor)} ·
                  vigente hasta {formatFecha(g.vigenteHasta)} · {g.estado?.toLowerCase() ?? 'sin estado'}
                </span>
              ))}
            </div>
          )}
        </>
      )}

      <button type="button" style={{ ...BOTON, ...BOTON_SECUNDARIO, alignSelf: 'flex-start' }} onClick={consultar}>
        Volver a consultar
      </button>
    </div>
  )
}

/**
 * Los datos que el backend compara (VerificacionSecopService.comparar), en el
 * mismo orden. Solo compara los que el SECOP publica: «no publicado» no es una
 * diferencia, pero tampoco es una coincidencia.
 */
/** Lo que se abre para revisar el 2.3 y pedir el 2.4, por su nombre en el expediente. */
const LO_QUE_SE_REVISA =
  /oferta|econ[oó]mic|estudio|previo|ficha|t[eé]cnic|especificaci|anexo|contrato|minuta|p[oó]liza|garant[ií]a/i

type DocumentoSecop = VerificacionSecopResponse['documentos'][number]

/** Los que se muestran sin pulsar nada. */
const A_LA_VISTA = 6

/**
 * Los documentos del expediente, los que sirven para este paso primero.
 *
 * El expediente del Lote 4 trae 110 archivos y salían todos, en el orden del
 * SECOP: la oferta económica y el estudio previo, que son los que hay que mirar,
 * quedaban perdidos en una lista de varias pantallas (revisión del 31-12-2026).
 */
function DocumentosDelExpediente({ documentos }: { documentos: DocumentoSecop[] }) {
  const [todos, setTodos] = useState(false)
  const sirve = (d: DocumentoSecop) => LO_QUE_SE_REVISA.test(d.nombre)
  const ordenados = [...documentos.filter(sirve), ...documentos.filter((d) => !sirve(d))]
  const visibles = todos ? ordenados : ordenados.slice(0, A_LA_VISTA)
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
      <span style={{ fontSize: 12, color: 'var(--text-secondary)' }}>
        Documentos del expediente ({documentos.length}). Las cantidades y especificaciones están en la oferta económica
        y el estudio previo:
      </span>
      {visibles.map((d) => (
        <span key={`${d.nombre}-${d.url}`} style={{ fontSize: 12, overflowWrap: 'anywhere' }}>
          {d.url ? <EnlaceExterno href={d.url}>{d.nombre}</EnlaceExterno> : d.nombre}
          <span style={{ color: 'var(--text-muted)' }}>
            {' '}
            · {d.tamanoBytes != null ? formatBytes(d.tamanoBytes) : 'tamaño sin dato'}
            {d.fechaCarga ? ` · ${formatFecha(d.fechaCarga)}` : ''}
          </span>
        </span>
      ))}
      {ordenados.length > A_LA_VISTA && (
        <button
          type="button"
          aria-expanded={todos}
          onClick={() => setTodos((antes) => !antes)}
          style={{ ...BOTON, ...BOTON_SECUNDARIO, alignSelf: 'flex-start' }}
        >
          {todos ? 'Ver menos documentos' : `Ver los ${ordenados.length} documentos`}
        </button>
      )}
    </div>
  )
}

export function queSeComparo(f: FichaSecop): { comparados: string[]; sinPublicar: string[] } {
  const campos: [string, unknown][] = [
    ['valor', f.valor],
    ['fecha de terminación', f.fechaFin],
    ['contratista', f.proveedor],
    ['NIT', f.documentoProveedor],
    ['representante legal', f.representanteLegal],
    ['supervisor', f.supervisor],
  ]
  const publicado = (v: unknown) => v != null && !(typeof v === 'string' && v.trim() === '')
  return {
    comparados: campos.filter(([, v]) => publicado(v)).map(([n]) => n),
    sinPublicar: campos.filter(([, v]) => !publicado(v)).map(([n]) => n),
  }
}

/** «a», «a y b», «a, b y c». */
const enumerar = (nombres: string[]) =>
  nombres.length <= 1 ? (nombres[0] ?? '') : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`

const TABLA: React.CSSProperties = { borderCollapse: 'collapse', fontSize: 11.5, marginTop: 4 }
const TH: React.CSSProperties = {
  textAlign: 'left',
  padding: '3px 10px 3px 0',
  color: 'var(--text-muted)',
  fontWeight: 600,
  borderBottom: '1px solid var(--border)',
}
const TD: React.CSSProperties = { padding: '3px 10px 3px 0', color: 'var(--text-primary)' }
const ETIQUETA: React.CSSProperties = { color: 'var(--text-muted)' }
