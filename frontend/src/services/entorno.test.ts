import { afterEach, describe, expect, it, vi } from 'vitest'
import {
  avisoTraficoSinCifrar,
  clienteQueSeConecta,
  enAndroid,
  enAplicacionEmpaquetada,
  esDireccionLocalOPrivada,
  mensajeSinConexion,
  queUsaLaDireccionVacia,
} from './entorno'

/** Simula estar dentro del APK: marca de Tauri + agente de usuario de Android. */
function simularApkAndroid() {
  ;(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}
  vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
    'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
  )
}

afterEach(() => {
  delete (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__
  delete (window as unknown as Record<string, unknown>).SicotCompilacion
  vi.restoreAllMocks()
})

describe('avisoTraficoSinCifrar', () => {
  it('avisa cuando el APK de Android apunta a una dirección http://', () => {
    simularApkAndroid()
    expect(avisoTraficoSinCifrar('http://192.168.1.50:8080')).toContain('Android bloquea')
  })

  it('no avisa en el APK de pruebas, que sí acepta http://', () => {
    simularApkAndroid()
    ;(window as unknown as Record<string, unknown>).SicotCompilacion = { aceptaHttp: () => true }
    expect(avisoTraficoSinCifrar('http://192.168.1.50:8080')).toBeNull()
  })

  it('sigue avisando en el APK oficial, que lo dice el puente', () => {
    simularApkAndroid()
    ;(window as unknown as Record<string, unknown>).SicotCompilacion = { aceptaHttp: () => false }
    expect(avisoTraficoSinCifrar('http://192.168.1.50:8080')).toContain('Android bloquea')
  })

  it('si el puente falla, avisa: es la respuesta que no deja el fallo mudo', () => {
    simularApkAndroid()
    ;(window as unknown as Record<string, unknown>).SicotCompilacion = {
      aceptaHttp: () => {
        throw new Error('puente roto')
      },
    }
    expect(avisoTraficoSinCifrar('http://192.168.1.50:8080')).toContain('Android bloquea')
  })

  it('no avisa si la dirección ya es https://', () => {
    simularApkAndroid()
    expect(avisoTraficoSinCifrar('https://sicot.centro.sena.edu.co')).toBeNull()
  })

  it('no avisa en el navegador, donde http:// funciona', () => {
    // Sin la marca de Tauri: es la aplicación web, y ahí no hay nada que Android
    // bloquee. Avisar aquí sería alarmar a quien no tiene el problema.
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Linux; Android 15; Pixel 7) AppleWebKit/537.36 Chrome/131.0.0.0 Mobile Safari/537.36',
    )
    expect(avisoTraficoSinCifrar('http://192.168.1.50:8080')).toBeNull()
  })

  it('no avisa en el instalador de escritorio, donde http:// tampoco se bloquea', () => {
    ;(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    )
    expect(avisoTraficoSinCifrar('http://192.168.1.50:8080')).toBeNull()
  })

  it('no avisa con la dirección vacía: lo que significa vacío lo explica queUsaLaDireccionVacia', () => {
    simularApkAndroid()
    expect(avisoTraficoSinCifrar('')).toBeNull()
  })

  // Hallazgo M11: fuera de Android el http:// sí sale, y sale sin cifrar. Se
  // avisa en todas partes si no es este equipo ni una red privada.
  it('en el escritorio avisa de un http:// a un servidor público, sin bloquear', () => {
    ;(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
    )
    const aviso = avisoTraficoSinCifrar('http://sicot.medialab-sena.com')
    expect(aviso).toContain('NO va cifrada')
    expect(aviso).toContain('contraseña')
    expect(aviso).not.toContain('Android')
  })

  it('en el navegador también avisa de un http:// público', () => {
    expect(avisoTraficoSinCifrar('http://200.10.20.30:8080')).toContain('NO va cifrada')
  })

  it('en el APK de pruebas avisa de un http:// público como en el escritorio', () => {
    simularApkAndroid()
    ;(window as unknown as Record<string, unknown>).SicotCompilacion = { aceptaHttp: () => true }
    expect(avisoTraficoSinCifrar('http://sicot.ejemplo.com')).toContain('NO va cifrada')
  })

  it('el APK oficial sigue diciendo que Android lo bloquea, también en una red privada', () => {
    simularApkAndroid()
    expect(avisoTraficoSinCifrar('http://sicot.ejemplo.com')).toContain('Android bloquea')
    expect(avisoTraficoSinCifrar('http://10.0.0.5')).toContain('Android bloquea')
  })

  it.each([
    'http://localhost:8080',
    'http://127.0.0.1:8080',
    'http://[::1]:8080',
    'http://10.1.2.3',
    'http://172.16.0.1',
    'http://172.31.255.1',
    'http://192.168.0.10',
  ])('fuera de Android no avisa de %s: es este equipo o una red privada', (direccion) => {
    expect(avisoTraficoSinCifrar(direccion)).toBeNull()
  })

  it('reconoce los rangos privados sin pasarse de sus bordes', () => {
    expect(esDireccionLocalOPrivada('http://172.15.0.1')).toBe(false)
    expect(esDireccionLocalOPrivada('http://172.32.0.1')).toBe(false)
    expect(esDireccionLocalOPrivada('http://192.169.0.1')).toBe(false)
    expect(esDireccionLocalOPrivada('http://11.0.0.1')).toBe(false)
    expect(esDireccionLocalOPrivada('http://10.evil.com')).toBe(false)
    expect(esDireccionLocalOPrivada('http://192.168.1.1.nip.io')).toBe(false)
    expect(esDireccionLocalOPrivada('no es una dirección')).toBe(false)
    expect(esDireccionLocalOPrivada('http://app.localhost:5173')).toBe(true)
  })

  it('reconoce el entorno empaquetado y el sistema operativo por separado', () => {
    expect(enAplicacionEmpaquetada()).toBe(false)
    simularApkAndroid()
    expect(enAplicacionEmpaquetada()).toBe(true)
    expect(enAndroid()).toBe(true)
  })
})

describe('mensajeSinConexion', () => {
  it('en el APK con https:// explica cómo instalar el certificado del Centro', () => {
    simularApkAndroid()
    const m = mensajeSinConexion('https://sicot.centro.local')
    expect(m).toContain('Instalar un certificado')
    expect(m).toContain('Certificado de CA')
    // Hallazgo M10: el APK oficial solo acepta un certificado propio con esos nombres.
    expect(m).toContain('.internal')
  })

  it('en el navegador conserva el mensaje escueto: allí el certificado lo advierte el propio navegador', () => {
    expect(mensajeSinConexion('https://sicot.centro.local')).toBe('No se pudo conectar con el servidor.')
  })

  it('en el APK con otra dirección pide revisarla, sin hablar de certificados', () => {
    simularApkAndroid()
    const m = mensajeSinConexion('http://192.168.1.50:8080')
    expect(m).toContain('Revise que la dirección del servidor sea la correcta')
    expect(m).not.toContain('certificado')
  })
})

describe('queUsaLaDireccionVacia', () => {
  it('en el despliegue web, compilado sin dirección, vacío es el mismo origen', () => {
    expect(queUsaLaDireccionVacia('')).toContain('mismo origen')
  })

  // El APK se publica sin VITE_API_URL: vacío es http://localhost:8080. La
  // pantalla decía «el mismo origen» y quien lo dejaba vacío se quedaba sin
  // conexión.
  it('en el APK no promete el mismo origen: dice la dirección real y que es el propio teléfono', () => {
    simularApkAndroid()
    const m = queUsaLaDireccionVacia('http://localhost:8080')
    expect(m).not.toContain('mismo origen')
    expect(m).toContain('http://localhost:8080')
    expect(m).toContain('propio teléfono')
  })

  it('en el instalador de escritorio dice la dirección de compilación sin hablar del teléfono', () => {
    ;(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}
    const m = queUsaLaDireccionVacia('http://localhost:8080')
    expect(m).toContain('http://localhost:8080')
    expect(m).not.toContain('teléfono')
  })
})

describe('clienteQueSeConecta', () => {
  /**
   * Es lo que el servidor anota como «desde qué se entró» en el informe semanal.
   * Si esto se equivoca, el informe miente con confianza: diría «navegador» de
   * un supervisor que trabaja con la aplicación de escritorio.
   */
  it('en el navegador dice navegador', () => {
    expect(clienteQueSeConecta()).toBe('navegador')
  })

  it('dentro del APK dice android', () => {
    simularApkAndroid()
    expect(clienteQueSeConecta()).toBe('android')
  })

  it('en la aplicación de escritorio dice escritorio, no navegador', () => {
    // El caso que justifica que exista esta función: la instalación de
    // escritorio usa el motor web del sistema, así que su User-Agent es el de
    // un Chrome en Windows. El servidor no lo puede distinguir; nosotros sí,
    // porque existe el puente de Tauri.
    ;(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {}
    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/142.0.0.0 Safari/537.36',
    )

    expect(clienteQueSeConecta()).toBe('escritorio')
  })
})
