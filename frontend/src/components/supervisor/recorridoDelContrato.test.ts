import { describe, expect, it } from 'vitest'
import type { Step, Tab } from '@/types/domain'
import {
  DETALLE_PASO,
  TITULO_VISTA,
  bienvenidaDelContrato,
  claveDePaso,
  etiquetaCorta,
  etiquetaDeCola,
  etiquetasDeBarra,
  loQueSigue,
  pasoDeClave,
} from './recorridoDelContrato'

describe('etiquetaCorta', () => {
  it('se queda con la cabeza y la deja en capital inicial', () => {
    expect(etiquetaCorta('INSPECCIÓN — Monitoreo y Ejecución')).toBe('Inspección')
  })

  it('un título sin raya se devuelve entero', () => {
    expect(etiquetaCorta('REGISTRO')).toBe('Registro')
  })

  // Si el título empieza por la raya no hay cabeza, y devolver '' dejaría un
  // segmento de la barra sin rótulo. Se cae al título completo.
  it('sin cabeza se cae al título completo en vez de quedarse vacía', () => {
    expect(etiquetaCorta('— Acta de Inicio')).toBe('— acta de inicio')
  })
})

describe('etiquetaDeCola', () => {
  it('quita el código de formato entre paréntesis', () => {
    expect(etiquetaDeCola('INICIO — Acta de Inicio (GCCON-F-018)')).toBe('Acta de Inicio')
  })

  // La cola se rearma con las rayas que traía: cortar por la primera y
  // quedarse solo con el trozo siguiente perdería texto del título.
  it('conserva las rayas que haya dentro de la cola', () => {
    expect(etiquetaDeCola('A — B — C')).toBe('B — C')
  })

  it('un título sin cola da cadena vacía', () => {
    expect(etiquetaDeCola('SIN COLA')).toBe('')
  })
})

describe('etiquetasDeBarra', () => {
  // EL FALLO QUE VIGILA: el GCCON-P-010 llama "INICIO" a sus dos primeros
  // pasos, así que quedarse con la cabeza ponía dos segmentos rotulados
  // «Inicio» uno al lado del otro. En una barra cuyo trabajo es responder «¿en
  // cuál voy?», dos rótulos idénticos son justo el fallo que no puede tener.
  it('cuando la cabeza se repite usa la cola, que es lo que de verdad distingue', () => {
    expect(
      etiquetasDeBarra([
        'INICIO — Estudios y Suscripción',
        'INICIO — Acta de Inicio (GCCON-F-018)',
        'INSPECCIÓN — Monitoreo y Ejecución',
      ]),
    ).toEqual(['Estudios', 'Acta de Inicio', 'Inspección'])
  })

  // Los nombres que tienen los pasos desde el 15-10-2026. Enteros no caben en
  // el segmento ni a dos renglones: se leían «Designación de la…» y «Acta de
  // Inicio y…» (visto el 31-12-2026).
  it('recorta la cola a la parte que distingue', () => {
    expect(
      etiquetasDeBarra([
        'INICIO — Designación de la supervisión (GCCON-F-032)',
        'INICIO — Acta de Inicio y arranque (GCCON-F-018)',
      ]),
    ).toEqual(['Designación', 'Acta de Inicio'])
  })

  it('si al recortar quedan iguales, las deja enteras', () => {
    expect(etiquetasDeBarra(['INICIO — Acta de Inicio y arranque', 'INICIO — Acta de Inicio y cierre'])).toEqual([
      'Acta de Inicio y arranque',
      'Acta de Inicio y cierre',
    ])
  })

  it('las etiquetas de los seis pasos reales del proceso son todas distintas', () => {
    const titulos = [
      'INICIO — Estudios y Suscripción',
      'INICIO — Acta de Inicio (GCCON-F-018)',
      'INSPECCIÓN — Monitoreo y Ejecución',
      'RECIBO — Acta de Recibo a Satisfacción (GIL-F-010)',
      'PAGO — Certificación de Cumplimiento',
      'LIQUIDACIÓN — Informe Final (GCCON-F-030)',
    ]
    const etiquetas = etiquetasDeBarra(titulos)
    expect(new Set(etiquetas).size).toBe(titulos.length)
  })

  it('una cabeza que no se repite se queda tal cual', () => {
    expect(etiquetasDeBarra(['PAGO — Certificación'])).toEqual(['Pago'])
  })

  // Límite conocido y aceptado: si la cabeza se repite y NO hay cola de la que
  // tirar, no hay nada con lo que distinguirlos y se repiten. El nombre
  // completo sigue en el título grande y al pasar el ratón por el segmento.
  it('sin cola de la que tirar, dos cabezas iguales se repiten', () => {
    expect(etiquetasDeBarra(['INICIO', 'INICIO'])).toEqual(['Inicio', 'Inicio'])
  })

  it('una lista vacía no falla', () => {
    expect(etiquetasDeBarra([])).toEqual([])
  })
})

/** Pasos con sus sub-pasos: «2.1 ✓» es uno cerrado. */
const recorrido = (...pasos: Array<{ id: number; status: Step['status']; subs: string[] }>): Step[] =>
  pasos.map((p) => ({
    id: p.id,
    title: `Título del ${p.id}`,
    status: p.status,
    subSteps: p.subs.map((s) => ({
      id: s.split(' ')[0],
      label: `Sub-paso ${s.split(' ')[0]}`,
      responsible: 'Supervisor',
      document: '',
      completed: s.endsWith('✓'),
    })),
  }))

describe('loQueSigue', () => {
  it('es el primer sub-paso sin cerrar del paso en curso', () => {
    const sigue = loQueSigue(
      recorrido(
        { id: 1, status: 'completed', subs: ['1.1 ✓'] },
        { id: 2, status: 'active', subs: ['2.1 ✓', '2.2', '2.3'] },
      ),
    )
    expect([sigue?.paso.id, sigue?.sub.id]).toEqual([2, '2.2'])
  })

  // El supervisor puede cerrar el 3.4 antes que el 3.1: lo que sigue es lo que
  // falta, no el de después del último que cerró.
  it('vuelve atrás si quedó uno sin cerrar antes de otros cerrados', () => {
    const sigue = loQueSigue(recorrido({ id: 3, status: 'active', subs: ['3.1', '3.2 ✓', '3.4 ✓'] }))
    expect(sigue?.sub.id).toBe('3.1')
  })

  it('sin un paso en curso, o con el que hay ya completo, el primero al que le falte algo', () => {
    expect(loQueSigue(recorrido({ id: 1, status: 'pending', subs: ['1.1'] }))?.sub.id).toBe('1.1')
    expect(
      loQueSigue(
        recorrido({ id: 2, status: 'active', subs: ['2.1 ✓'] }, { id: 3, status: 'pending', subs: ['3.1', '3.2'] }),
      )?.sub.id,
    ).toBe('3.1')
  })

  it('con todo cerrado, o sin etapas, no sigue nada', () => {
    expect(loQueSigue(recorrido({ id: 6, status: 'completed', subs: ['6.4 ✓'] }))).toBeNull()
    expect(loQueSigue([])).toBeNull()
  })
})

describe('bienvenidaDelContrato', () => {
  it('dice en qué paso va y qué sigue', () => {
    const texto = bienvenidaDelContrato(
      recorrido({ id: 1, status: 'completed', subs: ['1.1 ✓'] }, { id: 2, status: 'active', subs: ['2.1 ✓', '2.2'] }),
    )
    expect(texto).toContain('Su contrato va en el Paso 2 de 2: Título del 2.')
    expect(texto).toContain('Lo siguiente es el 2.2, Sub-paso 2.2.')
  })

  it('con el contrato terminado no ofrece nada por hacer', () => {
    const texto = bienvenidaDelContrato(recorrido({ id: 6, status: 'completed', subs: ['6.4 ✓'] }))
    expect(texto).toContain('están completos')
    expect(texto).not.toContain('Lo siguiente')
  })
})

describe('claveDePaso y pasoDeClave', () => {
  it('ida y vuelta devuelve el mismo paso', () => {
    expect(pasoDeClave(claveDePaso(4))).toBe(4)
  })

  it('la clave lleva el número del paso REAL del contrato', () => {
    expect(claveDePaso(2)).toBe('paso-2')
  })

  // Lo que llega del acordeón abierto puede ser cualquier cosa (una clave de
  // otra versión, una cadena vacía). Caer al paso 1 es mejor que un NaN
  // paseándose por los cálculos de avance.
  it.each(['', 'paso-', 'cualquier-cosa', 'paso-0'])('«%s» cae al paso 1 en vez de dar NaN', (clave) => {
    expect(pasoDeClave(clave)).toBe(1)
  })
})

describe('los textos fijos', () => {
  it('DETALLE_PASO cubre los seis pasos del GCCON-P-010', () => {
    expect(Object.keys(DETALLE_PASO).map(Number)).toEqual([1, 2, 3, 4, 5, 6])
    for (const texto of Object.values(DETALLE_PASO)) expect(texto.length).toBeGreaterThan(0)
  })

  // Si se añade una vista al panel y no se le pone título aquí, la cabecera
  // sale vacía. TypeScript lo exige en el tipo; esto lo comprueba al correr.
  it('TITULO_VISTA tiene título y subtítulo para cada vista', () => {
    const vistas: Tab[] = ['bandeja', 'contrato', 'alertas', 'documentos', 'registros']
    expect(Object.keys(TITULO_VISTA).sort()).toEqual([...vistas].sort())
    for (const v of vistas) {
      expect(TITULO_VISTA[v].titulo.length).toBeGreaterThan(0)
      expect(TITULO_VISTA[v].sub.length).toBeGreaterThan(0)
    }
  })
})
