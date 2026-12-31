// Qué le falta al supervisor ahora mismo: las reglas de la bandeja de entrada.
//
// La bandeja es la pantalla a la que cae el supervisor al iniciar sesión, y
// decide QUÉ aparece, con QUÉ severidad y en QUÉ orden. Esas reglas vivían
// dentro de SupervisorPanel.tsx, en una función anónima que se ejecutaba sola
// en medio del render, así que la única forma de ejercitarlas era montar el
// panel entero con sus veintisiete piezas de estado. No tenían ninguna prueba.
//
// Cada elemento sale de un dato REAL: la alerta de cronograma calculada con las
// fechas del contrato, las alertas no leídas del backend, la firma electrónica
// de la cuenta, los sub-pasos pendientes de la etapa en curso y los documentos
// que el Copiloto ya redactó pero siguen sin firma. Nada se inventa, y cuando
// un dato no se pudo consultar se dice (ver `errorDocumentos` abajo).
//
// Lo que NO está aquí: a dónde lleva cada botón. Eso son callbacks que el panel
// pasa, porque navegar es suyo. Aquí solo se decide qué se ofrece.

import type { AlertaResponse, DocumentoResponse, TipoAlerta } from '@/services/api/types'
import type { LiveAlert } from '@/components/ui'
import type { Step } from '@/types/domain'
import { AI_GENERATED_DOCS, FORMAL_DOCS } from '@/data/contractFlow'
import { fechaDelCentro } from '@/services/format'
import type { ItemBandeja } from './Bandeja'
import { type DestinoDeAlerta, destinoDeAlerta } from './destinoDeAlerta'

/** Lo que se sabe del contrato en este momento. */
export interface DatosDeLaBandeja {
  /** La alerta de cronograma que calcula el backend, o null si no hay. */
  alertaCronograma: LiveAlert | null
  /** Las alertas no leídas que trae la API. */
  alertasApi: AlertaResponse[]
  /** Los identificadores que el supervisor ya descartó en esta sesión. */
  descartadas: ReadonlySet<string>
  /**
   * Si la cuenta tiene firma electrónica activa. `null` mientras no se sabe:
   * decir «falta su firma» cuando la consulta todavía no respondió sería
   * afirmar algo que no se ha comprobado.
   */
  tieneFirma: boolean | null
  /** El paso del contrato en curso, si hay uno activo. */
  pasoEnCurso: Step | undefined
  /** Los documentos del contrato que trajo la API. */
  documentos: DocumentoResponse[]
  /** Si la consulta de documentos falló. */
  errorDocumentos: boolean
}

/** A dónde lleva cada botón. Navegar es del panel, no de estas reglas. */
export interface AccionesDeLaBandeja {
  irADestino: (destino: DestinoDeAlerta) => void
  descartar: (id: string) => void
  irAlSubPaso: (subPasoId: string, pasoId: number) => void
  recargarDocumentos: () => void
}

/**
 * El orden en que se muestran. Lo crítico primero: la bandeja responde «¿qué
 * tengo que hacer ya?», y un «va a tiempo» por encima de «falta su firma»
 * contestaría otra pregunta.
 */
const ORDEN: Record<ItemBandeja['severidad'], number> = { critica: 0, leve: 1, info: 2, ok: 3 }

export function itemsDeLaBandeja(datos: DatosDeLaBandeja, acciones: AccionesDeLaBandeja): ItemBandeja[] {
  const { alertaCronograma, alertasApi, descartadas, tieneFirma, pasoEnCurso, documentos, errorDocumentos } = datos
  const { irADestino, descartar, irAlSubPaso, recargarDocumentos } = acciones
  const destinoDe = (tipo: TipoAlerta) => destinoDeAlerta(tipo, pasoEnCurso?.id ?? null)

  const items: ItemBandeja[] = []

  if (alertaCronograma && !descartadas.has(alertaCronograma.id)) {
    const destino = destinoDe('CRONOGRAMA')
    items.push({
      id: alertaCronograma.id,
      severidad:
        alertaCronograma.severity === 'critica' ? 'critica' : alertaCronograma.severity === 'leve' ? 'leve' : 'ok',
      categoria: 'Cronograma',
      titulo: alertaCronograma.severity === 'ok' ? 'El paso en curso va a tiempo' : 'El paso en curso está atrasado',
      detalle: alertaCronograma.text,
      accionLabel: destino?.etiqueta,
      onAccion: destino ? () => irADestino(destino) : undefined,
      onDescartar: () => descartar(alertaCronograma.id),
    })
  }

  for (const a of alertasApi) {
    const id = 'api-' + a.id
    if (descartadas.has(id)) continue
    const destino = destinoDe(a.tipo)
    items.push({
      id,
      severidad: a.prioridad === 'ALTA' ? 'critica' : a.prioridad === 'MEDIA' ? 'leve' : 'info',
      categoria: 'Alerta',
      titulo: a.tipo.charAt(0) + a.tipo.slice(1).toLowerCase().replace(/_/g, ' '),
      detalle: a.mensaje,
      fecha: fechaDelCentro(a.fechaCreacion),
      accionLabel: destino?.etiqueta,
      onAccion: destino ? () => irADestino(destino) : undefined,
      onDescartar: () => descartar(id),
    })
  }

  // Solo con un `false` explícito. Con `null` todavía no se sabe.
  if (tieneFirma === false) {
    items.push({
      id: 'firma-pendiente',
      severidad: 'critica',
      categoria: 'Firma',
      titulo: 'Falta su firma electrónica',
      detalle:
        'Todavía no se le ha asignado una firma electrónica activa. Sin ella no puede firmar los documentos formales del contrato: solicítela al Administrador.',
    })
  }

  if (pasoEnCurso) {
    for (const ss of pasoEnCurso.subSteps.filter((s) => !s.completed)) {
      const esDocIa = AI_GENERATED_DOCS.has(ss.id)
      items.push({
        id: 'sub-' + ss.id,
        severidad: 'leve',
        categoria: 'Tarea',
        titulo: `Falta ${esDocIa ? 'firmar' : 'completar'}: ${ss.id} ${ss.label}`,
        // La mitad de los sub-pasos no pide ningún documento, y «· Documento: .»
        // parecía un dato que se había perdido.
        detalle:
          `Paso ${pasoEnCurso.id} — ${pasoEnCurso.title}. Responsable: ${ss.responsible}` +
          `${ss.document ? ` · Documento: ${ss.document}` : ''}.`,
        accionLabel: esDocIa ? 'Ir a firmar' : 'Abrir sub-paso',
        onAccion: () => irAlSubPaso(ss.id, pasoEnCurso.id),
      })
    }
  }

  for (const doc of documentos.filter((d) => d.generadoPorIa && d.estado !== 'APROBADO')) {
    const formal = FORMAL_DOCS.find((f) => doc.nombre.startsWith(f.name))
    items.push({
      id: 'doc-' + doc.id,
      severidad: 'leve',
      categoria: 'Documento',
      titulo: `Documento sin firmar: ${doc.nombre}`,
      detalle: formal
        ? `${formal.code === 'PENDIENTE_DE_DEFINIR' ? 'Código pendiente de definir' : formal.code} · generado por SICOT en el sub-paso ${formal.subStepId}.`
        : 'Documento generado por SICOT que todavía no tiene firma registrada.',
      fecha: fechaDelCentro(doc.fechaSubida),
      accionLabel: formal ? 'Ir a firmar' : undefined,
      onAccion: formal ? () => irAlSubPaso(formal.subStepId, formal.step) : undefined,
    })
  }

  // Sin la lista, la bandeja no puede decir qué borradores siguen sin firmar:
  // callarlo sería dar a entender que no queda ninguno.
  if (errorDocumentos) {
    items.push({
      id: 'documentos-sin-consultar',
      severidad: 'leve',
      categoria: 'Documento',
      titulo: 'No se pudieron consultar los documentos del contrato',
      detalle: 'Hasta que el servidor responda, esta bandeja no puede mostrar los documentos que siguen sin firmar.',
      accionLabel: 'Reintentar',
      onAccion: recargarDocumentos,
    })
  }

  return items.sort((a, b) => ORDEN[a.severidad] - ORDEN[b.severidad])
}
