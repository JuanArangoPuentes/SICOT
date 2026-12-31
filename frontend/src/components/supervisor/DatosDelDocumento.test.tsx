import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import DatosDelDocumento, {
  MAX_FILAS,
  NO_SE_REQUIRIO,
  celdasVacias,
  esRespuestaNegativa,
  guardarTablasDelContrato,
  leerTablasDelContrato,
  sinActividad,
  soloLoDelDocumento,
  tablasDelContrato,
} from './DatosDelDocumento'
import type { PlantillaDocumento, VerificacionSecopResponse } from '@/services/api/types'
import { verificarEnSecop } from '@/services/contratoService'
import { documento } from '@/test/dobles'

vi.mock('@/services/contratoService', () => ({ verificarEnSecop: vi.fn() }))

const campo = (
  clave: string,
  etiqueta: string,
  extra: Partial<PlantillaDocumento['campos'][number]> = {},
): PlantillaDocumento['campos'][number] => ({
  clave,
  etiqueta,
  ejemplo: 'x',
  opcional: false,
  dependeDe: null,
  porDocumento: false,
  ...extra,
})

const certificado: PlantillaDocumento = {
  tipo: 'CERTIFICACION_CUMPLIMIENTO',
  codigo: 'PENDIENTE_DE_DEFINIR',
  nombre: 'Certificación de cumplimiento',
  llevaObservaciones: false,
  campos: [
    campo('numeroFactura', 'Número de la factura', { porDocumento: true }),
    campo('banco', 'Banco'),
    campo('cedulaSupervisor', 'Cédula del supervisor'),
    campo('plazo', 'Plazo pactado del contrato', { opcional: true }),
  ],
}

const informe: PlantillaDocumento = {
  tipo: 'INFORME_SUPERVISION',
  codigo: 'GCCON-F-031',
  nombre: 'Informe de supervisión',
  llevaObservaciones: true,
  campos: [
    campo('adicion', 'Adición'),
    campo('valorActual', 'Valor actual del contrato', { opcional: true, dependeDe: 'adicion' }),
  ],
}

// El certificado para el pago se firmaba sin factura ni cuenta porque nadie las
// preguntaba antes de firmar (28-09-2026): este formulario es esa pregunta.
describe('DatosDelDocumento', () => {
  it('pide cada dato que el formato necesita y cuenta los que quedarán pendientes', () => {
    render(<DatosDelDocumento plantilla={certificado} iniciales={{}} onConfirmar={() => {}} onCancelar={() => {}} />)

    expect(screen.getByLabelText('Número de la factura')).toBeTruthy()
    expect(screen.getByLabelText('Banco')).toBeTruthy()
    // El plazo se deduce de las fechas: que falte no deja nada pendiente.
    expect(screen.getByLabelText('Plazo pactado del contrato (opcional)')).toBeTruthy()
    expect(screen.getByText('3 de 3 datos obligatorios quedarán marcados como pendientes.')).toBeTruthy()
  })

  it('no muestra la marca interna de un formato sin código oficial', () => {
    render(<DatosDelDocumento plantilla={certificado} iniciales={{}} onConfirmar={() => {}} onCancelar={() => {}} />)

    expect(screen.getByRole('heading', { name: 'Datos para Certificación de cumplimiento' })).toBeTruthy()
    expect(screen.queryByText(/PENDIENTE_DE_DEFINIR/)).toBeNull()
  })

  it('con una adición, el valor actualizado pasa a ser obligatorio; con un «no», no', () => {
    render(<DatosDelDocumento plantilla={informe} iniciales={{}} onConfirmar={() => {}} onCancelar={() => {}} />)
    expect(screen.getByLabelText('Valor actual del contrato (opcional)')).toBeTruthy()
    expect(screen.getByText('1 de 1 datos obligatorios quedarán marcados como pendientes.')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Adición'), { target: { value: 'Otrosí 1 por $ 5.000.000' } })
    expect(screen.getByLabelText('Valor actual del contrato')).toBeTruthy()
    expect(screen.getByText('1 de 2 datos obligatorios quedarán marcados como pendientes.')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Adición'), { target: { value: 'Ningún' } })
    expect(screen.getByLabelText('Valor actual del contrato (opcional)')).toBeTruthy()
    expect(screen.getByText('Todos los datos del formato están completos.')).toBeTruthy()
  })

  it('trae lo ya escrito para otro documento del contrato y entrega solo lo diligenciado, sin espacios', () => {
    const onConfirmar = vi.fn()
    render(
      <DatosDelDocumento
        plantilla={certificado}
        iniciales={{ cedulaSupervisor: '43.512.887', otroCampo: 'no es de este formato' }}
        onConfirmar={onConfirmar}
        onCancelar={() => {}}
      />,
    )

    expect((screen.getByLabelText('Cédula del supervisor') as HTMLInputElement).value).toBe('43.512.887')
    fireEvent.change(screen.getByLabelText('Número de la factura'), { target: { value: '  FE 547  ' } })
    fireEvent.change(screen.getByLabelText('Banco'), { target: { value: '   ' } })
    fireEvent.click(screen.getByText('Generar y revisar'))

    expect(onConfirmar).toHaveBeenCalledWith({ numeroFactura: 'FE 547', cedulaSupervisor: '43.512.887' }, {})
  })

  it('cancelar no genera nada y devuelve lo escrito para no perderlo', () => {
    const onConfirmar = vi.fn()
    const onCancelar = vi.fn()
    render(
      <DatosDelDocumento plantilla={certificado} iniciales={{}} onConfirmar={onConfirmar} onCancelar={onCancelar} />,
    )

    fireEvent.change(screen.getByLabelText('Banco'), { target: { value: 'BANCOLOMBIA' } })
    fireEvent.click(screen.getByText('Cancelar'))

    expect(onCancelar).toHaveBeenCalledWith({ banco: 'BANCOLOMBIA' }, {})
    expect(onConfirmar).not.toHaveBeenCalled()
  })

  it('un toque fuera del formulario no lo cierra; Escape sí, sin perder lo escrito', () => {
    const onCancelar = vi.fn()
    render(<DatosDelDocumento plantilla={certificado} iniciales={{}} onConfirmar={() => {}} onCancelar={onCancelar} />)
    fireEvent.change(screen.getByLabelText('Banco'), { target: { value: 'BANCOLOMBIA' } })

    fireEvent.click(screen.getByRole('presentation'))
    expect(onCancelar).not.toHaveBeenCalled()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(onCancelar).toHaveBeenCalledWith({ banco: 'BANCOLOMBIA' }, {})
  })
})

// El Informe Final real (CO1.PCCNTR.8426076) relaciona treinta obligaciones,
// cada una con su cumplimiento y su evidencia; hasta el 30-09-2026 el
// formulario no tenía dónde escribirlas y salían como una fila pendiente.
const informeFinal: PlantillaDocumento = {
  tipo: 'INFORME_FINAL',
  codigo: 'GCCON-F-030',
  nombre: 'Informe Final de Supervisión',
  llevaObservaciones: true,
  campos: [campo('siga', 'Cumplimiento del SIGA', { largo: true, porDocumento: true })],
  tablas: [
    {
      clave: 'obligacionesGenerales',
      etiqueta: 'Obligaciones del contrato',
      ayuda: 'Una fila por obligación.',
      columnas: [
        { etiqueta: 'Obligación', ejemplo: 'Ejecutar el objeto del contrato', delContrato: true },
        { etiqueta: '¿Cumplió?', ejemplo: 'SI CUMPLIO', delContrato: false },
        { etiqueta: 'Producto o evidencia', ejemplo: 'Acta en SECOP II', delContrato: false },
      ],
    },
    {
      clave: 'ordenesDePago',
      etiqueta: 'Órdenes de pago',
      ayuda: 'Una fila por orden.',
      columnas: [
        { etiqueta: 'Número de orden de pago', ejemplo: '70614726', delContrato: false },
        { etiqueta: 'Fecha de pago', ejemplo: '11/03/2026', delContrato: false },
        { etiqueta: 'Valor de pago', ejemplo: '$16.798.000,00', delContrato: false },
      ],
    },
  ],
}

describe('DatosDelDocumento con tablas', () => {
  it('cada tabla abre con una fila, se agregan y se quitan filas, y solo se envían las escritas', () => {
    const onConfirmar = vi.fn()
    render(
      <DatosDelDocumento plantilla={informeFinal} iniciales={{}} onConfirmar={onConfirmar} onCancelar={() => {}} />,
    )

    expect(screen.getByRole('group', { name: 'Obligaciones del contrato, fila 1' })).toBeTruthy()
    // El párrafo del SIGA es un área de texto, no un dato de una línea.
    expect(screen.getByLabelText('Cumplimiento del SIGA').tagName).toBe('TEXTAREA')
    // Dos tablas vacías y el SIGA: tres pendientes.
    expect(screen.getByText('3 de 3 datos obligatorios quedarán marcados como pendientes.')).toBeTruthy()

    fireEvent.change(screen.getByLabelText('Obligación (fila 1) de Obligaciones del contrato'), {
      target: { value: ' Ejecutar el objeto ' },
    })
    fireEvent.change(screen.getByLabelText('¿Cumplió? (fila 1) de Obligaciones del contrato'), {
      target: { value: 'SI CUMPLIO' },
    })
    fireEvent.click(screen.getByText('+ Agregar fila a «Obligaciones del contrato»'))
    fireEvent.click(screen.getByText('+ Agregar fila a «Obligaciones del contrato»'))
    fireEvent.change(screen.getByLabelText('Obligación (fila 3) de Obligaciones del contrato'), {
      target: { value: 'Mantener los precios' },
    })
    fireEvent.click(screen.getByLabelText('Quitar la fila 2 de Obligaciones del contrato'))
    expect(screen.queryByRole('group', { name: 'Obligaciones del contrato, fila 3' })).toBeNull()
    // El SIGA y las órdenes de pago siguen vacíos; y en las filas escritas
    // quedan tres celdas sin llenar.
    expect(
      screen.getByText(
        /^2 de 3 datos obligatorios quedarán marcados como pendientes\. 3 celdas de las tablas están vacías/,
      ),
    ).toBeTruthy()

    fireEvent.click(screen.getByText('Generar y revisar'))

    expect(onConfirmar).toHaveBeenCalledWith(
      {},
      {
        obligacionesGenerales: [
          ['Ejecutar el objeto', 'SI CUMPLIO', ''],
          ['Mantener los precios', '', ''],
        ],
        ordenesDePago: [],
      },
    )
  })

  it('trae las filas ya escritas y las devuelve al cancelar para no perderlas', () => {
    const onCancelar = vi.fn()
    render(
      <DatosDelDocumento
        plantilla={informeFinal}
        iniciales={{}}
        tablasIniciales={{ obligacionesGenerales: [['Ejecutar el objeto', '', '']], otraTabla: [['no es de este']] }}
        onConfirmar={() => {}}
        onCancelar={onCancelar}
      />,
    )

    expect(
      (screen.getByLabelText('Obligación (fila 1) de Obligaciones del contrato') as HTMLTextAreaElement).value,
    ).toBe('Ejecutar el objeto')
    fireEvent.change(screen.getByLabelText('Número de orden de pago (fila 1) de Órdenes de pago'), {
      target: { value: '70614726' },
    })
    fireEvent.click(screen.getByText('Cancelar'))

    expect(onCancelar).toHaveBeenCalledWith(
      {},
      { obligacionesGenerales: [['Ejecutar el objeto', '', '']], ordenesDePago: [['70614726', '', '']] },
    )
  })
})

describe('DatosDelDocumento con tablas: lo que encontró la revisión del 01-10-2026', () => {
  it('avisa de las celdas vacías aunque cada tabla tenga una fila', () => {
    render(
      <DatosDelDocumento
        plantilla={{ ...informeFinal, campos: [] }}
        iniciales={{}}
        tablasIniciales={{
          obligacionesGenerales: [['Ejecutar el objeto', 'SI CUMPLIO', '']],
          ordenesDePago: [['70614726', '11/03/2026', '$16.798.000,00']],
        }}
        onConfirmar={() => {}}
        onCancelar={() => {}}
      />,
    )

    expect(screen.getByText(/Una celda de las tablas está vacía y saldrá como «dato pendiente»/)).toBeTruthy()
    expect(screen.queryByText('Todos los datos del formato están completos.')).toBeNull()
  })

  it('el segundo clic de un doble clic en «Quitar» no borra la fila siguiente', () => {
    render(
      <DatosDelDocumento
        plantilla={informeFinal}
        iniciales={{}}
        tablasIniciales={{
          obligacionesGenerales: [
            ['Primera', '', ''],
            ['Segunda', '', ''],
          ],
        }}
        onConfirmar={() => {}}
        onCancelar={() => {}}
      />,
    )

    const quitar = screen.getByLabelText('Quitar la fila 1 de Obligaciones del contrato')
    fireEvent.click(quitar, { detail: 1 })
    fireEvent.click(screen.getByLabelText('Quitar la fila 1 de Obligaciones del contrato'), { detail: 2 })

    expect(
      (screen.getByLabelText('Obligación (fila 1) de Obligaciones del contrato') as HTMLTextAreaElement).value,
    ).toBe('Segunda')
  })

  it('con las filas que admite el formato ya no ofrece agregar otra', () => {
    const llenas = Array.from({ length: MAX_FILAS }, (_, i) => [`Obligación ${i + 1}`, '', ''])
    render(
      <DatosDelDocumento
        plantilla={informeFinal}
        iniciales={{}}
        tablasIniciales={{ obligacionesGenerales: llenas }}
        onConfirmar={() => {}}
        onCancelar={() => {}}
      />,
    )

    expect(screen.queryByText('+ Agregar fila a «Obligaciones del contrato»')).toBeNull()
    expect(screen.getByText(`El formato admite hasta ${MAX_FILAS} filas en esta tabla.`)).toBeTruthy()
  })
})

describe('tablas del contrato guardadas en el equipo', () => {
  it('se leen tal como se guardaron, por contrato', () => {
    guardarTablasDelContrato(41, { obligacionesGenerales: [['Ejecutar el objeto', '', '']] })

    expect(leerTablasDelContrato(41)).toEqual({ obligacionesGenerales: [['Ejecutar el objeto', '', '']] })
    expect(leerTablasDelContrato(42)).toEqual({})
  })

  it('lo que no tiene la forma esperada se ignora', () => {
    localStorage.setItem('sicot.tablasDelContrato.43', '{"buena":[["a","b"]],"mala":[["a",3]],"otra":"x"}')
    localStorage.setItem('sicot.tablasDelContrato.44', 'no es json')

    expect(leerTablasDelContrato(43)).toEqual({ buena: [['a', 'b']] })
    expect(leerTablasDelContrato(44)).toEqual({})
  })
})

describe('tablasDelContrato', () => {
  // Arrastrar la evidencia del informe anterior al siguiente es invitar a
  // firmarla como si fuera de este periodo: solo se recuerda el texto de la
  // obligación, que es del contrato.
  it('recuerda solo las columnas del contrato y nunca las órdenes de pago', () => {
    expect(
      tablasDelContrato(informeFinal, {
        obligacionesGenerales: [
          ['Ejecutar el objeto', 'SI CUMPLIO', 'Acta del 15/09'],
          ['', 'NO', 'sin obligación escrita'],
        ],
        ordenesDePago: [['70614726', '11/03/2026', '$16.798.000,00']],
      }),
    ).toEqual({ obligacionesGenerales: [['Ejecutar el objeto', '', '']] })
  })

  it('si el supervisor vació la tabla, la olvida', () => {
    expect(tablasDelContrato(informeFinal, { obligacionesGenerales: [] })).toEqual({ obligacionesGenerales: [] })
  })
})

describe('soloLoDelDocumento', () => {
  // El borrador de un sub-paso guardaba también la fecha de suscripción; si
  // el supervisor la corregía después en otro documento, al volver le salía
  // la fecha vieja (revisión del 29-09-2026).
  it('del borrador solo guarda lo que es de ese documento, nunca lo del contrato', () => {
    expect(
      soloLoDelDocumento(certificado, {
        numeroFactura: ' FE 900 ',
        banco: 'BANCOLOMBIA',
        cedulaSupervisor: '43.512.887',
      }),
    ).toEqual({ numeroFactura: 'FE 900' })
  })
})

describe('esRespuestaNegativa', () => {
  it('lee el «no» igual que el backend, con o sin tilde', () => {
    for (const v of ['No', 'no.', 'N/A', 'No aplica', 'Ningún', 'ninguna', 'No hubo', 'No se presentaron'])
      expect(esRespuestaNegativa(v)).toBe(true)
    for (const v of ['Otrosí No. 1', '$ 5.000.000', '', undefined]) expect(esRespuestaNegativa(v)).toBe(false)
  })
})

// ── El informe periódico, más corto de llenar (31-12-2026) ────────────────

const generales = 'Obligaciones generales del contratista'
const f031: PlantillaDocumento = {
  tipo: 'INFORME_SUPERVISION',
  codigo: 'GCCON-F-031',
  nombre: 'Informe de Supervisión',
  llevaObservaciones: true,
  campos: [
    campo('formaDePago', 'Forma de pago'),
    campo('numeroFactura', 'Número de la factura', { porDocumento: true }),
    campo('multas', 'Multas o sanciones', { porDocumento: true }),
    campo('antecedentes', '¿Consultó los antecedentes del contratista?', { porDocumento: true, casilla: true }),
  ],
  tablas: [
    {
      clave: 'obligacionesGenerales',
      etiqueta: generales,
      ayuda: 'Una fila por obligación.',
      columnas: [
        { etiqueta: 'Obligación', ejemplo: 'Ejecutar', delContrato: true },
        { etiqueta: 'Actividades realizadas', ejemplo: 'Se revisó', delContrato: false },
        { etiqueta: 'Producto o evidencia', ejemplo: 'Acta', delContrato: false, admiteFotos: true },
      ],
      filasSugeridas: [
        ['Ejecutar el objeto', '', ''],
        ['Mantener los precios', '', ''],
        ['Obrar con lealtad', '', ''],
        ['Guardar la confidencialidad', '', ''],
      ],
      avisoDeSugeridas: 'Texto usual de los contratos de 2026; compárelo con el suyo.',
    },
    {
      clave: 'sigaAmbiental',
      etiqueta: 'Obligaciones ambientales',
      ayuda: 'Solo si su contrato las trae.',
      columnas: [{ etiqueta: 'Obligación', ejemplo: 'Residuos', delContrato: true }],
      opcional: true,
    },
  ],
}

describe('DatosDelDocumento: el informe periódico', () => {
  const montar = (props: Partial<React.ComponentProps<typeof DatosDelDocumento>> = {}) => {
    const m = { onConfirmar: vi.fn(), onCancelar: vi.fn() }
    render(<DatosDelDocumento plantilla={f031} iniciales={{}} {...m} {...props} />)
    return m
  }
  const fila = (n: number) => screen.getByRole('group', { name: `${generales}, fila ${n}` })
  const tablaEnviada = (m: { onConfirmar: ReturnType<typeof vi.fn> }) => {
    fireEvent.click(screen.getByText('Generar y revisar'))
    return m.onConfirmar.mock.calls[0][1].obligacionesGenerales as string[][]
  }

  it('trae escritas las obligaciones de siempre, solo su texto, y pide compararlas', () => {
    const m = montar()

    expect(screen.getByText('Texto usual de los contratos de 2026; compárelo con el suyo.')).toBeTruthy()
    // La primera abierta; las demás plegadas, con lo que les falta a la vista.
    expect(within(fila(1)).getByLabelText(`Obligación (fila 1) de ${generales}`)).toHaveValue('Ejecutar el objeto')
    expect(within(fila(2)).queryByLabelText(`Obligación (fila 2) de ${generales}`)).toBeNull()
    expect(within(fila(2)).getByRole('button', { name: /abrir la fila 2 .*: faltan 2/i })).toHaveTextContent(
      'Mantener los precios',
    )
    expect(screen.getByText(/8 celdas de las tablas están vacías/)).toBeTruthy()
    expect(tablaEnviada(m)).toHaveLength(4)
  })

  it('con las filas del contrato ya escritas no propone otras', () => {
    const m = montar({ tablasIniciales: { obligacionesGenerales: [['La de mi contrato', '', '']] } })
    expect(screen.queryByText(/texto usual/i)).toBeNull()
    expect(tablaEnviada(m)).toEqual([['La de mi contrato', '', '']])
  })

  it('«No se requirió en el periodo» llena la actividad de un toque y la evidencia deja de faltar', () => {
    const m = montar()
    fireEvent.click(screen.getByRole('button', { name: `No se requirió en el periodo: la fila 3 de ${generales}` }))

    expect(within(fila(3)).getByRole('button', { name: /abrir la fila 3 .*: completa/i })).toBeTruthy()
    expect(within(fila(3)).queryByText('No se requirió en el periodo')).toBeNull()
    expect(screen.getByText(/6 celdas de las tablas están vacías/)).toBeTruthy()
    expect(tablaEnviada(m)[2]).toEqual(['Obrar con lealtad', NO_SE_REQUIRIO, ''])
  })

  it('una fila plegada se abre para escribir en ella', () => {
    montar()
    fireEvent.click(within(fila(2)).getByRole('button', { name: /abrir la fila 2/i }))
    expect(within(fila(2)).getByLabelText(`Actividades realizadas (fila 2) de ${generales}`)).toBeTruthy()
  })

  it('una tabla opcional vacía no cuenta como pendiente', () => {
    montar()
    // Forma de pago, factura, multas y antecedentes; las generales ya tienen filas.
    expect(screen.getByText(/^4 de 5 datos obligatorios/)).toBeTruthy()
  })

  it('los antecedentes son una casilla y viajan como «SI»', () => {
    const m = montar()
    fireEvent.click(screen.getByRole('checkbox', { name: '¿Consultó los antecedentes del contratista?' }))
    fireEvent.click(screen.getByText('Generar y revisar'))
    expect(m.onConfirmar.mock.calls[0][0]).toEqual({ antecedentes: 'SI' })
  })

  it('si declara multas avisa que el informe certifica cumplimiento a cabalidad; con «NO», no', () => {
    montar()
    const multas = screen.getByLabelText('Multas o sanciones')
    fireEvent.change(multas, { target: { value: 'Multa por mora' } })
    expect(screen.getByText(/certifica que el contratista cumplió a cabalidad/)).toBeTruthy()
    fireEvent.change(multas, { target: { value: 'NO' } })
    expect(screen.queryByText(/a cabalidad/)).toBeNull()
  })

  it('lo del contrato ya escrito va plegado; si falta algo, va abierto y lo dice', () => {
    montar({ iniciales: { formaDePago: 'Pagos parciales' } })
    const grupo = screen.getByText(/^Del contrato/).closest('details')
    expect(grupo).not.toHaveAttribute('open')
    expect(grupo).toHaveTextContent('ya están escritos')
  })

  it('pide las observaciones solo cuando se le pasan, y las entrega aparte', () => {
    const m = montar({ notas: '' })
    expect(screen.getByText(/el apartado de observaciones saldrá como «dato pendiente»/)).toBeTruthy()
    fireEvent.change(screen.getByLabelText(/^Observaciones/), { target: { value: ' Sin novedades. ' } })
    fireEvent.click(screen.getByText('Generar y revisar'))
    expect(m.onConfirmar.mock.calls[0][2]).toBe('Sin novedades.')
  })

  // ── Fotos en la evidencia ────────────────────────────────────────────────

  const fotos = [1, 2, 3].map((id) => documento({ id, tipo: 'IMAGEN', nombre: `bodega-${id}.jpg` }))
  const agregarFoto = (nombre: RegExp) => {
    fireEvent.click(screen.getByRole('button', { name: `Agregar foto de la entrega a la fila 1 de ${generales}` }))
    fireEvent.click(
      within(screen.getByRole('list', { name: 'Fotos cargadas en el contrato' })).getByRole('button', { name: nombre }),
    )
  }

  it('pone fotos ya cargadas en la evidencia, hasta dos por fila, sin mostrar nunca la marca', () => {
    const m = montar({ fotos })
    agregarFoto(/bodega-2/)
    agregarFoto(/bodega-3/)
    expect(screen.queryByRole('button', { name: /agregar foto de la entrega a la fila 1/i })).toBeNull()

    const evidencia = screen.getByLabelText(`Producto o evidencia (fila 1) de ${generales}`)
    fireEvent.change(evidencia, { target: { value: 'Nota de entrada 196130' } })
    expect(evidencia).toHaveValue('Nota de entrada 196130')
    fireEvent.click(screen.getByRole('button', { name: /quitar la foto bodega-2/i }))

    expect(document.body.textContent).not.toContain('[[')
    expect(tablaEnviada(m)[0][2]).toBe('[[foto:3]]Nota de entrada 196130')
  })

  it('sin fotos cargadas dice dónde cargarlas, y una que ya no está se puede quitar', () => {
    montar({ tablasIniciales: { obligacionesGenerales: [['Ejecutar', 'Se revisó', '[[foto:99]]']] } })
    expect(screen.getByText(/cárguelas primero en el sub-paso 3.2/)).toBeTruthy()
    expect(screen.getByText(/esta foto ya no está en el contrato/i)).toBeTruthy()
    expect(screen.getByRole('button', { name: /quitar la foto/i })).toBeTruthy()
  })

  it('con ocho fotos en el informe no deja agregar más', () => {
    montar({
      fotos,
      tablasIniciales: {
        obligacionesGenerales: ['a', 'b', 'c', 'd', 'e'].map((o, i) => [o, 'x', i < 4 ? '[[foto:1]][[foto:2]]' : '']),
      },
    })
    fireEvent.click(within(fila(5)).getByRole('button', { name: /(abrir|plegar) la fila 5/i }))
    expect(screen.queryByRole('button', { name: /agregar foto de la entrega/i })).toBeNull()
  })

  // ── El borrador del equipo ───────────────────────────────────────────────

  describe('borrador', () => {
    beforeEach(() => void vi.useFakeTimers())
    afterEach(() => void vi.useRealTimers())

    it('se guarda solo un segundo después de escribir, y lo dice', () => {
      const onGuardarBorrador = vi.fn(() => true)
      montar({ onGuardarBorrador })
      act(() => void vi.advanceTimersByTime(3000))
      expect(onGuardarBorrador).not.toHaveBeenCalled()

      fireEvent.change(screen.getByLabelText('Número de la factura'), { target: { value: 'FE' } })
      act(() => void vi.advanceTimersByTime(500))
      fireEvent.change(screen.getByLabelText('Número de la factura'), { target: { value: 'FE 1' } })
      act(() => void vi.advanceTimersByTime(1000))

      expect(onGuardarBorrador).toHaveBeenCalledTimes(1)
      expect(onGuardarBorrador).toHaveBeenCalledWith(expect.objectContaining({ datos: { numeroFactura: 'FE 1' } }))
      expect(screen.getByText('Borrador guardado en este equipo.')).toBeTruthy()
    })

    it('si el equipo no deja guardar, no dice que guardó', () => {
      montar({ onGuardarBorrador: () => false })
      fireEvent.change(screen.getByLabelText('Número de la factura'), { target: { value: 'FE' } })
      act(() => void vi.advanceTimersByTime(1000))
      expect(screen.queryByText(/borrador guardado/i)).toBeNull()
    })
  })

  it('al volver dice de cuándo es lo recuperado y deja empezar de nuevo', () => {
    montar({
      iniciales: { formaDePago: 'Pagos parciales', numeroFactura: 'FE 1' },
      tablasIniciales: { obligacionesGenerales: [['Ejecutar', 'A medias', '']] },
      recuperado: {
        borrador: { datos: {}, tablas: {}, guardadoEn: '2026-12-31T15:04:00Z' },
        sinEl: { datos: { formaDePago: 'Pagos parciales' }, tablas: {} },
      },
    })
    expect(screen.getByText(/lo que dejó escrito el 31\/12\/2026/)).toBeTruthy()

    fireEvent.click(screen.getByRole('button', { name: 'Empezar de nuevo' }))
    expect(screen.getByLabelText('Número de la factura')).toHaveValue('')
    expect(screen.getByLabelText('Forma de pago')).toHaveValue('Pagos parciales')
    expect(screen.getByLabelText(`Obligación (fila 1) de ${generales}`)).toHaveValue('Ejecutar el objeto')
    expect(screen.queryByText(/lo que dejó escrito/)).toBeNull()
  })
})

describe('DatosDelDocumento: lo que publica el SECOP II', () => {
  const conPoliza: PlantillaDocumento = {
    ...certificado,
    campos: [campo('fechaSuscripcion', 'Fecha de suscripción'), campo('numeroPoliza', 'Número de la póliza')],
  }
  const respuesta = {
    disponible: true,
    ficha: { fechaFirma: '2026-10-14' },
    garantias: [{ aseguradora: 'SEGUROS DEL ESTADO S.A.', numero: '14-44-1' }],
  } as unknown as VerificacionSecopResponse

  it('llena lo vacío diciendo de dónde salió, sin tocar lo ya escrito', async () => {
    vi.mocked(verificarEnSecop).mockResolvedValue(respuesta)
    render(
      <DatosDelDocumento
        plantilla={conPoliza}
        contratoId={7}
        iniciales={{ numeroPoliza: 'LA-MIA' }}
        onConfirmar={() => {}}
        onCancelar={() => {}}
      />,
    )
    await act(async () => {})

    expect(screen.getByLabelText('Fecha de suscripción')).toHaveValue('14/10/2026')
    expect(screen.getByLabelText('Número de la póliza')).toHaveValue('LA-MIA')
    expect(screen.getAllByText('Según el SECOP II; compárelo con su soporte.')).toHaveLength(1)
    fireEvent.change(screen.getByLabelText('Fecha de suscripción'), { target: { value: '15/10/2026' } })
    expect(screen.queryByText(/según el secop/i)).toBeNull()
  })

  it('si el SECOP II no responde, el formulario sigue igual', async () => {
    vi.mocked(verificarEnSecop).mockRejectedValue(new TypeError('sin red'))
    render(
      <DatosDelDocumento
        plantilla={conPoliza}
        contratoId={7}
        iniciales={{}}
        onConfirmar={() => {}}
        onCancelar={() => {}}
      />,
    )
    await act(async () => {})
    expect(screen.getByLabelText('Fecha de suscripción')).toHaveValue('')
  })
})

describe('celdasVacias y sinActividad', () => {
  it('leen «no hubo actividad» igual que el backend', () => {
    for (const v of [
      NO_SE_REQUIRIO,
      'No aplica para el periodo',
      'N/A',
      'No se presentaron devoluciones.',
      'no requerida',
    ])
      expect(sinActividad(v)).toBe(true)
    for (const v of ['No aplicable', 'Se revisó; no aplica descuento', '', undefined])
      expect(sinActividad(v)).toBe(false)
  })

  it('la evidencia vacía de una obligación que no se requirió no falta; la de una cumplida, sí', () => {
    expect(celdasVacias([['a', NO_SE_REQUIRIO, '']], 3, 2)).toBe(0)
    expect(celdasVacias([['a', 'Se revisó', '']], 3, 2)).toBe(1)
    // Sin columna de evidencia, una celda vacía siempre cuenta.
    expect(celdasVacias([['a', NO_SE_REQUIRIO, '']], 3)).toBe(1)
  })
})
