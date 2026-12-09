import { describe, expect, it } from 'vitest'
import type { Tab } from '@/types/domain'
import {
  DETALLE_PASO,
  TITULO_VISTA,
  claveDePaso,
  etiquetaCorta,
  etiquetaDeCola,
  etiquetasDeBarra,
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
    ).toEqual(['Estudios y Suscripción', 'Acta de Inicio', 'Inspección'])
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
