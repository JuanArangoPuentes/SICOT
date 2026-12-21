import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { CLAVE_SERVIDOR } from './api/client'
import { cambiosDeLaCola, enviarOEncolar, reiniciarLaColaParaPruebas } from './colaDeCambios'
import { clearSession, getSession, olvidarSesionVencida, saveSession } from './session'
import type { AuthResponse } from './api/types'

/**
 * La sesión vive en localStorage y decide si la persona entra o vuelve al
 * login. Un fallo aquí no rompe una pantalla: expulsa a todo el mundo, o deja
 * dentro a quien ya no debería estar.
 */
describe('session', () => {
  beforeEach(() => {
    localStorage.clear()
  })

  /** Construye un JWT con la fecha de expiración pedida. Solo el payload importa. */
  function tokenQueExpiraEn(segundosDesdeAhora: number): string {
    const exp = Math.floor(Date.now() / 1000) + segundosDesdeAhora
    const payload = btoa(JSON.stringify({ sub: 'supervisor@soy.sena.edu.co', exp }))
      .replace(/\+/g, '-')
      .replace(/\//g, '_')
    return `cabecera.${payload}.firma`
  }

  function sesion(token: string): AuthResponse {
    return {
      token,
      usuarioId: 3,
      nombre: 'Alex Fernando Zapata',
      email: 'supervisor@soy.sena.edu.co',
      rol: 'SUPERVISOR',
    }
  }

  it('guarda y recupera una sesión vigente', () => {
    saveSession(sesion(tokenQueExpiraEn(3600)))

    expect(getSession()?.email).toBe('supervisor@soy.sena.edu.co')
  })

  /**
   * Sin esto, al recargar con un token vencido la aplicación pintaba el panel,
   * lanzaba peticiones que morían en 401 y solo entonces devolvía al login.
   */
  it('descarta una sesión con el token ya vencido', () => {
    saveSession(sesion(tokenQueExpiraEn(-60)))

    expect(getSession()).toBeNull()
    expect(localStorage.getItem('sicot.session')).toBeNull()
  })

  it('no hay sesión cuando no se ha guardado nada', () => {
    expect(getSession()).toBeNull()
  })

  it('un contenido corrupto en localStorage no rompe el arranque', () => {
    // Puede pasar por una versión anterior del formato o por edición manual.
    // Debe comportarse como "no hay sesión", nunca lanzar durante el render.
    localStorage.setItem('sicot.session', 'no-es-json{{{')

    expect(() => getSession()).not.toThrow()
    expect(getSession()).toBeNull()
  })

  it('un token sin fecha de expiración se acepta y lo valida el backend', () => {
    const payload = btoa(JSON.stringify({ sub: 'x@y.co' }))
    saveSession(sesion(`cabecera.${payload}.firma`))

    // La comprobación local es solo una optimización de experiencia de uso; la
    // autoridad sobre la validez del token siempre es el backend.
    expect(getSession()).not.toBeNull()
  })

  /**
   * Revisión del 15-12-2026: la cola de cambios sin enviar se guardaba solo
   * por `usuarioId`. SICOT permite apuntar la misma instalación a otro
   * Centro sin cerrar sesión primero (ADR-016; `Settings` cierra la sesión
   * pero conserva la cola, que es trabajo sin enviar). Si luego entraba una
   * cuenta con el mismo id en el servidor nuevo, esa cola se reenviaba contra
   * el servidor equivocado. La cola tiene que verse solo con el servidor con
   * el que se hizo, y seguir intacta — sin perderse — cuando se vuelve a él.
   */
  describe('la cola de cambios sin enviar es de cada servidor, no solo de cada cuenta', () => {
    afterEach(() => {
      vi.unstubAllGlobals()
    })

    it('no se mezcla entre servidores y sigue intacta al volver al suyo', async () => {
      await reiniciarLaColaParaPruebas()
      // Sin red hacia ninguna parte: todo lo que se intente enviar se encola.
      vi.stubGlobal(
        'fetch',
        vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
      )

      saveSession(sesion(tokenQueExpiraEn(3600))) // servidor A: el de compilación
      await enviarOEncolar({
        tipo: 'estado-subetapa',
        contratoId: 1,
        subetapaId: 22,
        codigo: '2.2',
        estado: 'COMPLETADA',
      })
      await vi.waitFor(() => expect(cambiosDeLaCola()).toHaveLength(1))

      localStorage.setItem(CLAVE_SERVIDOR, 'https://otro-centro.example.org')
      saveSession(sesion(tokenQueExpiraEn(3600))) // mismo usuarioId, servidor B
      await vi.waitFor(() => expect(cambiosDeLaCola()).toHaveLength(0))

      localStorage.removeItem(CLAVE_SERVIDOR)
      saveSession(sesion(tokenQueExpiraEn(3600))) // de vuelta al servidor A
      await vi.waitFor(() => expect(cambiosDeLaCola()).toHaveLength(1))
    })
  })

  it('cerrar sesión la borra de localStorage', () => {
    saveSession(sesion(tokenQueExpiraEn(3600)))

    clearSession()

    expect(getSession()).toBeNull()
  })

  /**
   * Vencer no es cerrar. El 401 del token de 8 horas llamaba al mismo cierre
   * que el botón y se llevaba la copia local y el acceso sin red, justo lo que
   * el supervisor necesita cuando la sesión le vence en campo.
   */
  describe('sesión vencida frente a cerrar sesión', () => {
    function conAccesoSinRedYCopia() {
      saveSession(sesion(tokenQueExpiraEn(3600)))
      // Lo que dejan en el equipo accesoSinRed.ts y copiaLocal.ts; aquí basta
      // con su huella en localStorage, que es lo que el cierre borraría.
      localStorage.setItem('sicot.acceso-sin-red', '{"usuarioId":3}')
      localStorage.setItem('sicot.copia-local.de', '3')
    }

    it('la sesión vencida suelta la sesión y conserva el acceso sin red y la copia', () => {
      conAccesoSinRedYCopia()

      olvidarSesionVencida()

      expect(localStorage.getItem('sicot.session')).toBeNull()
      expect(getSession()).toBeNull()
      expect(localStorage.getItem('sicot.acceso-sin-red')).not.toBeNull()
      expect(localStorage.getItem('sicot.copia-local.de')).toBe('3')
    })

    it('cerrar sesión sí olvida el acceso sin red', () => {
      conAccesoSinRedYCopia()

      clearSession()

      expect(localStorage.getItem('sicot.acceso-sin-red')).toBeNull()
    })
  })
})
