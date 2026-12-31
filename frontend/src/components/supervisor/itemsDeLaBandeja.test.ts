import { describe, expect, it, vi } from 'vitest'
import type { AlertaResponse, DocumentoResponse, PrioridadAlerta } from '@/services/api/types'
import type { Step, SubStep } from '@/types/domain'
import { type AccionesDeLaBandeja, type DatosDeLaBandeja, itemsDeLaBandeja } from './itemsDeLaBandeja'

const SIN_NADA: DatosDeLaBandeja = {
  alertaCronograma: null,
  alertasApi: [],
  descartadas: new Set(),
  tieneFirma: true,
  pasoEnCurso: undefined,
  documentos: [],
  errorDocumentos: false,
}

const acciones = (): AccionesDeLaBandeja => ({
  irADestino: vi.fn(),
  descartar: vi.fn(),
  irAlSubPaso: vi.fn(),
  recargarDocumentos: vi.fn(),
})

const bandeja = (datos: Partial<DatosDeLaBandeja>, acc: AccionesDeLaBandeja = acciones()) =>
  itemsDeLaBandeja({ ...SIN_NADA, ...datos }, acc)

const alerta = (p: Partial<AlertaResponse> = {}): AlertaResponse => ({
  id: 1,
  contratoId: 7,
  tipo: 'CRONOGRAMA',
  prioridad: 'ALTA',
  mensaje: 'El paso 3 lleva dos semanas abierto.',
  leida: false,
  fechaCreacion: '2026-12-01T10:00:00',
  ...p,
})

const subPaso = (p: Partial<SubStep> = {}): SubStep => ({
  id: '3.1',
  label: 'Verificación física en bodega',
  responsible: 'Supervisor',
  document: 'Acta de inspección',
  completed: false,
  ...p,
})

const paso = (p: Partial<Step> = {}): Step => ({
  id: 3,
  title: 'INSPECCIÓN — Monitoreo y Ejecución',
  status: 'active',
  subSteps: [subPaso()],
  ...p,
})

const documento = (p: Partial<DocumentoResponse> = {}): DocumentoResponse => ({
  id: 10,
  contratoId: 7,
  subetapaId: null,
  formatoId: null,
  formatoCodigo: null,
  formatoNombre: null,
  nombre: 'Informe de Supervisión - contrato 7.pdf',
  tipo: 'PDF',
  estado: 'PENDIENTE',
  tamanioBytes: 1024,
  generadoPorIa: true,
  firmaId: null,
  fechaFirma: null,
  firmaHashSha256: null,
  firmadoPorNombre: null,
  subidoPorNombre: 'SICOT',
  fechaSubida: '2026-12-01T10:00:00',
  capturaFecha: null,
  capturaLatitud: null,
  capturaLongitud: null,
  ...p,
})

describe('cuando no hay nada pendiente', () => {
  it('la bandeja sale vacía, sin inventarse un «todo en orden»', () => {
    expect(bandeja({})).toEqual([])
  })
})

describe('la alerta de cronograma', () => {
  it.each([
    ['critica', 'critica', 'El paso en curso está atrasado'],
    ['leve', 'leve', 'El paso en curso está atrasado'],
    ['ok', 'ok', 'El paso en curso va a tiempo'],
  ] as const)('severidad %s → %s, y el título lo dice', (severity, severidad, titulo) => {
    const [item] = bandeja({ alertaCronograma: { id: 'crono-1', severity, text: 'detalle' } })
    expect(item.severidad).toBe(severidad)
    expect(item.titulo).toBe(titulo)
    expect(item.categoria).toBe('Cronograma')
  })

  it('una que el supervisor ya descartó no vuelve a aparecer', () => {
    expect(
      bandeja({
        alertaCronograma: { id: 'crono-1', severity: 'critica', text: 'detalle' },
        descartadas: new Set(['crono-1']),
      }),
    ).toEqual([])
  })

  it('descartarla llama a descartar con su propio id', () => {
    const acc = acciones()
    const [item] = bandeja({ alertaCronograma: { id: 'crono-1', severity: 'critica', text: 'd' } }, acc)
    item.onDescartar?.()
    expect(acc.descartar).toHaveBeenCalledWith('crono-1')
  })
})

describe('las alertas del backend', () => {
  it.each([
    ['ALTA', 'critica'],
    ['MEDIA', 'leve'],
    ['BAJA', 'info'],
  ] as const)('prioridad %s → severidad %s', (prioridad: PrioridadAlerta, severidad) => {
    const [item] = bandeja({ alertasApi: [alerta({ prioridad })] })
    expect(item.severidad).toBe(severidad)
  })

  // El id se prefija para que una alerta del backend con id 1 y una alerta de
  // cronograma con id '1' no se descarten entre sí.
  it('su id va prefijado, para no colisionar con la de cronograma', () => {
    const [item] = bandeja({ alertasApi: [alerta({ id: 1 })] })
    expect(item.id).toBe('api-1')
  })

  it('una descartada no vuelve a aparecer', () => {
    expect(bandeja({ alertasApi: [alerta({ id: 1 })], descartadas: new Set(['api-1']) })).toEqual([])
  })

  it('el tipo se vuelve un título legible', () => {
    const [item] = bandeja({ alertasApi: [alerta({ tipo: 'RECORDATORIO' })] })
    expect(item.titulo).toBe('Recordatorio')
  })

  // LÍMITE CONOCIDO, no un acierto: la misma regla convierte la sigla «IA» en
  // «Ia». Hoy no se nota porque el backend no emite ese tipo (ver
  // destinoDeAlerta.test.ts); si algún día lo emite, hay que tratarla aparte.
  it('la sigla IA sale mal escrita, y queda anotado', () => {
    const [item] = bandeja({ alertasApi: [alerta({ tipo: 'IA' })] })
    expect(item.titulo).toBe('Ia')
  })

  // Cortar el instante daba la fecha de UTC: una alerta de las 9 de la noche
  // en Colombia salía con la fecha del día siguiente (22-12-2026).
  it('la fecha de la alerta es la del Centro, también de noche', () => {
    const [item] = bandeja({ alertasApi: [alerta({ fechaCreacion: '2026-12-02T02:00:00Z' })] })
    expect(item.fecha).toBe('01/12/2026')
  })
})

describe('la firma electrónica', () => {
  it('sin firma es crítico: sin ella no se puede firmar nada', () => {
    const [item] = bandeja({ tieneFirma: false })
    expect(item).toMatchObject({ id: 'firma-pendiente', severidad: 'critica', categoria: 'Firma' })
  })

  // EL FALLO QUE VIGILA: `null` es «todavía no se sabe», no «no tiene». Decir
  // «falta su firma» mientras la consulta no ha respondido es afirmar algo que
  // nadie comprobó, y es el peor error de esta pantalla.
  it('mientras no se sabe, NO se afirma que falte', () => {
    expect(bandeja({ tieneFirma: null })).toEqual([])
  })

  it('con firma no dice nada', () => {
    expect(bandeja({ tieneFirma: true })).toEqual([])
  })
})

describe('los sub-pasos del paso en curso', () => {
  it('solo aparecen los que faltan', () => {
    const items = bandeja({
      pasoEnCurso: paso({
        subSteps: [subPaso({ id: '3.1', completed: true }), subPaso({ id: '3.2', completed: false })],
      }),
    })
    expect(items.map((i) => i.id)).toEqual(['sub-3.2'])
  })

  // Los de AI_GENERATED_DOCS los redacta el Copiloto: al supervisor le falta
  // FIRMAR, no completar. Decirle «complete» le manda a escribir algo que ya
  // está escrito.
  it('un documento que redacta el Copiloto dice «firmar», no «completar»', () => {
    const [item] = bandeja({ pasoEnCurso: paso({ subSteps: [subPaso({ id: '3.4' })] }) })
    expect(item.titulo).toContain('Falta firmar')
    expect(item.accionLabel).toBe('Ir a firmar')
  })

  it('uno que llena el supervisor dice «completar»', () => {
    const [item] = bandeja({ pasoEnCurso: paso({ subSteps: [subPaso({ id: '3.1' })] }) })
    expect(item.titulo).toContain('Falta completar')
    expect(item.accionLabel).toBe('Abrir sub-paso')
  })

  it('su botón lleva al sub-paso, con su paso', () => {
    const acc = acciones()
    const [item] = bandeja({ pasoEnCurso: paso({ id: 3, subSteps: [subPaso({ id: '3.2' })] }) }, acc)
    item.onAccion?.()
    expect(acc.irAlSubPaso).toHaveBeenCalledWith('3.2', 3)
  })

  it('sin paso en curso no se inventa ninguna tarea', () => {
    expect(bandeja({ pasoEnCurso: undefined })).toEqual([])
  })
})

describe('los documentos que el Copiloto redactó y siguen sin firma', () => {
  it('aparece el generado por IA que no está aprobado', () => {
    const [item] = bandeja({ documentos: [documento({ generadoPorIa: true, estado: 'PENDIENTE' })] })
    expect(item).toMatchObject({ id: 'doc-10', categoria: 'Documento', severidad: 'leve' })
    expect(item.titulo).toContain('Documento sin firmar')
  })

  it.each([
    [{ generadoPorIa: false, estado: 'PENDIENTE' as const }, 'no lo redactó el Copiloto'],
    [{ generadoPorIa: true, estado: 'APROBADO' as const }, 'ya está aprobado'],
  ])('no aparece si %o (%s)', (p, porque) => {
    expect(bandeja({ documentos: [documento(p)] }), porque).toEqual([])
  })

  // Cuando el nombre corresponde a un formato institucional se dice su código
  // y en qué sub-paso se genera, y se ofrece ir a firmarlo.
  it('si es un formato oficial, dice su código y ofrece ir a firmar', () => {
    const acc = acciones()
    const [item] = bandeja({ documentos: [documento({ nombre: 'Informe de Supervisión - c7.pdf' })] }, acc)
    expect(item.detalle).toContain('GCCON-F-031')
    expect(item.detalle).toContain('3.4')
    expect(item.accionLabel).toBe('Ir a firmar')
    item.onAccion?.()
    expect(acc.irAlSubPaso).toHaveBeenCalledWith('3.4', 3)
  })

  it('si no corresponde a ningún formato, no ofrece un botón que no sabría a dónde ir', () => {
    const [item] = bandeja({ documentos: [documento({ nombre: 'notas sueltas.pdf' })] })
    expect(item.accionLabel).toBeUndefined()
    expect(item.onAccion).toBeUndefined()
  })
})

describe('cuando no se pudieron consultar los documentos', () => {
  // Callarlo daría a entender que no queda ninguno sin firmar, que es
  // justamente lo que no se sabe.
  it('se dice, en vez de dejar la bandeja aparentemente limpia', () => {
    const acc = acciones()
    const [item] = bandeja({ errorDocumentos: true }, acc)
    expect(item.id).toBe('documentos-sin-consultar')
    expect(item.accionLabel).toBe('Reintentar')
    item.onAccion?.()
    expect(acc.recargarDocumentos).toHaveBeenCalled()
  })
})

describe('el orden', () => {
  // La bandeja responde «¿qué tengo que hacer YA?». Un «va a tiempo» por
  // encima de «falta su firma» contestaría otra pregunta.
  it('lo crítico primero, y lo que va bien al final', () => {
    const items = bandeja({
      alertaCronograma: { id: 'crono', severity: 'ok', text: 'va a tiempo' },
      alertasApi: [alerta({ id: 1, prioridad: 'BAJA' }), alerta({ id: 2, prioridad: 'MEDIA' })],
      tieneFirma: false,
    })
    expect(items.map((i) => i.severidad)).toEqual(['critica', 'leve', 'info', 'ok'])
  })

  it('no pierde ni duplica elementos al ordenar', () => {
    const items = bandeja({
      alertaCronograma: { id: 'crono', severity: 'leve', text: 'x' },
      alertasApi: [alerta({ id: 1 }), alerta({ id: 2 })],
      tieneFirma: false,
      pasoEnCurso: paso(),
      documentos: [documento()],
      errorDocumentos: true,
    })
    expect(items).toHaveLength(7)
    expect(new Set(items.map((i) => i.id)).size).toBe(7)
  })

  it('un sub-paso que no pide documento no deja la palabra «Documento» sin nada detrás', () => {
    const [sinDocumento] = bandeja({ pasoEnCurso: paso({ subSteps: [subPaso({ document: '' })] }) })
    expect(sinDocumento.detalle).toBe('Paso 3 — INSPECCIÓN — Monitoreo y Ejecución. Responsable: Supervisor.')

    const [conDocumento] = bandeja({ pasoEnCurso: paso() })
    expect(conDocumento.detalle).toContain('Responsable: Supervisor · Documento: Acta de inspección.')
  })
})
