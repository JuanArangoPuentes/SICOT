import { fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import CargaEnSecop, { ComoAbrirElContratoEnSecop, INGRESO_SECOP, numeroParaBuscar } from './CargaEnSecop'
import * as entorno from '@/services/entorno'

/**
 * Los pasos para cargar un documento en el SECOP II, tal como los documentó
 * Alex Zapata el 01-12-2026 (docs/producto/CARGAR_EN_SECOP.md). El Copiloto da
 * los mismos (CargaEnSecopTest en el backend).
 */
describe('CargaEnSecop', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('empieza plegada: los pasos no ocupan la pantalla hasta que se piden', () => {
    render(<CargaEnSecop numeroContrato="CO1.PCCNTR.10057820" />)

    expect(screen.getByRole('button', { name: /cómo cargar un documento firmado en el secop ii/i })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
  })

  it('al abrirla muestra los ocho pasos de Alex, en orden, dichos sobre la captura, con el número para copiar', () => {
    render(<CargaEnSecop numeroContrato=" CO1.PCCNTR.10057820 " />)
    fireEvent.click(screen.getByRole('button', { name: /cómo cargar un documento firmado en el secop ii/i }))

    const pasos = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(pasos.map((p) => p.textContent)).toEqual([
      expect.stringContaining(
        'Abra la página de ingreso del SECOP II. Arriba a la derecha, en el recuadro «Entrar», escriba su usuario y su contraseña y haga clic en el botón azul «Entrar».',
      ),
      'En la barra oscura de arriba, haga clic en «Contratos», el segundo botón (en el recuadro rojo).',
      expect.stringContaining(
        'En la caja «Buscar contrato» escriba 10057820, la parte de números del contrato CO1.PCCNTR.10057820, y haga clic en el botón azul «Buscar».',
      ),
      'En la fila del contrato que aparece debajo, al final a la derecha, haga clic en «Detalle».',
      'Se abre el contrato. En el menú numerado de la izquierda, haga clic en «Ejecución del contrato» (el número 7).',
      'Baje hasta «Documentos de ejecución del contrato» y, debajo de la lista, a la derecha, haga clic en «Cargar nuevo».',
      'Se abre la ventana «Anexar documento». Haga clic en «Buscar documento», arriba a la izquierda, y elija el PDF que descargó de SICOT.',
      'El archivo aparece en la tabla como «Pendiente anexar». Haga clic en «Anexar», a la derecha, junto a «Cerrar».',
    ])
    expect(within(pasos[2]).getByRole('button', { name: 'Copiar el número' })).toBeInTheDocument()
  })

  it('en el navegador enlaza el ingreso oficial al SECOP II; siempre deja copiarlo', () => {
    render(<CargaEnSecop numeroContrato="CO1.PCCNTR.1" />)
    fireEvent.click(screen.getByRole('button', { name: /cómo cargar un documento firmado en el secop ii/i }))

    expect(screen.getByRole('link', { name: 'Ingresar al SECOP II' })).toHaveAttribute('href', INGRESO_SECOP)
    expect(screen.getByRole('button', { name: 'Copiar enlace' })).toBeInTheDocument()
  })

  it('en la aplicación empaquetada no ofrece un enlace que no abriría nada, solo copiarlo', () => {
    vi.spyOn(entorno, 'enAplicacionEmpaquetada').mockReturnValue(true)
    render(<CargaEnSecop numeroContrato="CO1.PCCNTR.1" />)
    fireEvent.click(screen.getByRole('button', { name: /cómo cargar un documento firmado en el secop ii/i }))

    expect(screen.queryByRole('link')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Copiar enlace' })).toBeInTheDocument()
  })

  it('sin número de contrato no inventa uno ni ofrece copiar nada vacío', () => {
    render(<CargaEnSecop numeroContrato="  " />)
    fireEvent.click(screen.getByRole('button', { name: /cómo cargar un documento firmado en el secop ii/i }))

    expect(
      screen.getByText(
        'En la caja «Buscar contrato» escriba el número del contrato y haga clic en el botón azul «Buscar».',
      ),
    ).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Copiar el número' })).not.toBeInTheDocument()
  })

  it('cada paso trae su captura de pantalla', () => {
    render(<CargaEnSecop numeroContrato="CO1.PCCNTR.10057820" />)
    fireEvent.click(screen.getByRole('button', { name: /cómo cargar un documento firmado en el secop ii/i }))

    const pasos = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(pasos).toHaveLength(8)
    for (const p of pasos) {
      expect(within(p).getByRole('img')).toBeInTheDocument()
    }
  })

  it('al tocar una captura se abre de tamaño completo, y se puede cerrar', () => {
    render(<CargaEnSecop numeroContrato="CO1.PCCNTR.10057820" />)
    fireEvent.click(screen.getByRole('button', { name: /cómo cargar un documento firmado en el secop ii/i }))
    const pasos = within(screen.getByRole('list')).getAllByRole('listitem')

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    fireEvent.click(within(pasos[3]).getByRole('img')) // el paso de «Detalle»

    const dialogo = screen.getByRole('dialog')
    expect(within(dialogo).getByRole('img')).toHaveAttribute('alt', expect.stringContaining('«Detalle»'))

    fireEvent.keyDown(dialogo, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})

/**
 * En la búsqueda del paso 3, Alex escribió solo la parte de números del
 * contrato y el SECOP lo encontró (captura paso-3-buscar.png).
 */
describe('numeroParaBuscar', () => {
  it('de un número del SECOP II deja la parte de números', () => {
    expect(numeroParaBuscar('CO1.PCCNTR.10057820')).toBe('10057820')
    expect(numeroParaBuscar(' co1.pccntr.7788991 ')).toBe('7788991')
  })

  it('un número con otra forma se copia tal cual, sin espacios alrededor', () => {
    expect(numeroParaBuscar(' CTMA-2026-0184 ')).toBe('CTMA-2026-0184')
    expect(numeroParaBuscar('CO1.PCCNTR.')).toBe('CO1.PCCNTR.')
  })
})

/**
 * Reemplaza el enlace «Abrir el proceso en el SECOP II» (21-12-2026), que
 * llevaba al aviso del proceso de selección y no al contrato.
 */
describe('ComoAbrirElContratoEnSecop', () => {
  afterEach(() => {
    vi.restoreAllMocks()
  })

  it('empieza plegada y no trae ningún enlace al proceso', () => {
    render(<ComoAbrirElContratoEnSecop numeroContrato="CO1.PCCNTR.10057820" />)

    expect(screen.getByRole('button', { name: /cómo abrir este contrato en el secop ii/i })).toHaveAttribute(
      'aria-expanded',
      'false',
    )
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByRole('link')).not.toBeInTheDocument()
  })

  it('al abrirla da los cuatro pasos hasta el contrato, con captura, y solo enlaza el ingreso oficial', () => {
    render(<ComoAbrirElContratoEnSecop numeroContrato="CO1.PCCNTR.10057820" />)
    fireEvent.click(screen.getByRole('button', { name: /cómo abrir este contrato en el secop ii/i }))

    const pasos = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(pasos).toHaveLength(4)
    expect(pasos[3].textContent).toContain('haga clic en «Detalle»')
    for (const p of pasos) {
      expect(within(p).getByRole('img')).toBeInTheDocument()
    }
    expect(within(pasos[2]).getByRole('button', { name: 'Copiar el número' })).toBeInTheDocument()
    const enlaces = screen.getAllByRole('link')
    expect(enlaces).toHaveLength(1)
    expect(enlaces[0]).toHaveAttribute('href', INGRESO_SECOP)
    expect(screen.queryByText(/«Cargar nuevo»/)).not.toBeInTheDocument()
  })

  it('dice lo que sigue dentro del contrato cuando se le pide', () => {
    render(
      <ComoAbrirElContratoEnSecop numeroContrato="CO1.PCCNTR.1" despues="Ya dentro, busque la oferta económica." />,
    )
    fireEvent.click(screen.getByRole('button', { name: /cómo abrir este contrato en el secop ii/i }))

    expect(screen.getByText('Ya dentro, busque la oferta económica.')).toBeInTheDocument()
  })
})

describe('CargaEnSecop · número con otra forma', () => {
  it('lo deja tal cual en la búsqueda, sin hablar de «la parte de números»', () => {
    render(<CargaEnSecop numeroContrato="CTMA-2026-0184" />)
    fireEvent.click(screen.getByRole('button', { name: /cómo cargar un documento firmado en el secop ii/i }))

    const pasos = within(screen.getByRole('list')).getAllByRole('listitem')
    expect(pasos[2].textContent).toContain(
      'escriba el número del contrato, CTMA-2026-0184, y haga clic en el botón azul «Buscar».',
    )
    expect(pasos[2].textContent).not.toContain('parte de números')
  })
})
