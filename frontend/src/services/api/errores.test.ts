import { describe, expect, it } from 'vitest'
import { ApiError } from './client'
import { campoQueFalla, motivoDelServidor } from './errores'

describe('campoQueFalla', () => {
  // EL FALLO QUE VIGILA: en un 400 de validación el mensaje general es «Error
  // de validación en los datos enviados.», que no dice nada. Unas notas de más
  // de 4000 caracteres fallaban sin que nada indicara que el problema era su
  // largo (auditoría del 02-10-2026).
  it('el campo que falla manda sobre el mensaje general', () => {
    const e = new ApiError(400, 'Error de validación en los datos enviados.', {
      fieldErrors: { notas: 'Las notas no pueden pasar de 4000 caracteres.' },
    } as never)
    expect(campoQueFalla(e)).toBe('Las notas no pueden pasar de 4000 caracteres.')
  })

  it('con varios campos se dice el primero, para no abrumar con una lista', () => {
    const e = new ApiError(400, 'Error de validación en los datos enviados.', {
      fieldErrors: { objeto: 'El objeto es obligatorio.', valor: 'El valor debe ser mayor que cero.' },
    } as never)
    expect(campoQueFalla(e)).toBe('El objeto es obligatorio.')
  })

  it('sin detalle por campo se usa el mensaje del servidor', () => {
    expect(campoQueFalla(new ApiError(409, 'Ese contrato ya tiene supervisor asignado.'))).toBe(
      'Ese contrato ya tiene supervisor asignado.',
    )
  })

  it('un detalle sin fieldErrors tampoco deja el mensaje vacío', () => {
    const e = new ApiError(500, 'Error interno del servidor.', {} as never)
    expect(campoQueFalla(e)).toBe('Error interno del servidor.')
  })
})

describe('motivoDelServidor', () => {
  it('para un error de la API dice lo mismo que campoQueFalla', () => {
    const e = new ApiError(400, 'Error de validación en los datos enviados.', {
      fieldErrors: { nit: 'El NIT no es válido.' },
    } as never)
    expect(motivoDelServidor(e, 'No se pudo crear el contrato.')).toBe('El NIT no es válido.')
  })

  // Lo que NO viene de la API no se adivina: un TypeError de la red o un fallo
  // del navegador no tiene un mensaje que sirva a quien está usando SICOT, así
  // que habla quien hizo la llamada, que sabe qué estaba intentando.
  it.each([new TypeError('Failed to fetch'), new Error('algo raro'), 'una cadena', null, undefined])(
    'lo que no es de la API usa el texto de reserva (%s)',
    (e) => {
      expect(motivoDelServidor(e, 'No se pudo asignar el supervisor.')).toBe('No se pudo asignar el supervisor.')
    },
  )
})
