import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import {
  ALFA_DEL_BORDE_DE_CONTROL,
  ALFA_DEL_FONDO_ROJO,
  DEFAULT_PREFS,
  PRESETS,
  PrefsProvider,
  THEME_VERSION,
  usePrefs,
  type Prefs,
  type PresetId,
} from './prefs'

function Mostrar() {
  const { prefs } = usePrefs()
  return <pre data-testid="prefs">{JSON.stringify(prefs)}</pre>
}

function cargar(guardado: Record<string, unknown>) {
  localStorage.setItem('sicot.prefs', JSON.stringify(guardado))
  render(
    <PrefsProvider>
      <Mostrar />
    </PrefsProvider>,
  )
  return {
    enPantalla: JSON.parse(screen.getByTestId('prefs').textContent ?? '{}') as Record<string, unknown>,
    guardado: JSON.parse(localStorage.getItem('sicot.prefs') ?? '{}') as Record<string, unknown>,
  }
}

// Configuración ofrecía sonido, posición y duración de avisos, parpadeo, efectos
// hover, tono del copiloto, un avatar personalizado y el modo «Guide». Nada de
// eso hacía nada y se quitó el 02-10-2026; quien ya lo tenía guardado no debe
// arrastrarlo.
describe('preferencias guardadas', () => {
  it('descarta las preferencias que ya no existen al cargarlas', () => {
    const { enPantalla, guardado } = cargar({
      ...DEFAULT_PREFS,
      sound: true,
      alertPosition: 'bottom-right',
      alertDurationS: 10,
      blinkAlerts: false,
      hoverEffects: false,
      avatarTone: 'tecnico',
    })

    for (const retirada of ['sound', 'alertPosition', 'alertDurationS', 'blinkAlerts', 'hoverEffects', 'avatarTone']) {
      expect(enPantalla).not.toHaveProperty(retirada)
      expect(guardado).not.toHaveProperty(retirada)
    }
  })

  // La barra de 12 a 18 se cambió por tres tamaños: lo guardado pasa al más
  // cercano, y nadie que la tuviera pequeña se queda con la interfaz encogida.
  it.each([
    [12, 15, '1'],
    [15, 15, '1'],
    [16, 17, String(17 / 15)],
    [18, 19, String(19 / 15)],
  ])('una letra guardada de %i px queda en %i y amplía la interfaz', (guardada, vigente, escala) => {
    const { enPantalla } = cargar({ ...DEFAULT_PREFS, themeVersion: THEME_VERSION, fontSize: guardada })

    expect(enPantalla.fontSize).toBe(vigente)
    expect(document.documentElement.style.getPropertyValue('--escala')).toBe(escala)
  })

  it('conserva lo vigente y cae a los valores por defecto si el avatar o el modo ya no se ofrecen', () => {
    const { enPantalla } = cargar({
      ...DEFAULT_PREFS,
      themeVersion: THEME_VERSION,
      fontSize: 17,
      avatarName: 'Mi asistente',
      avatarId: 'custom',
      avatarMode: 'guide',
    })

    expect(enPantalla.fontSize).toBe(17)
    expect(enPantalla.avatarName).toBe('Mi asistente')
    expect(enPantalla.avatarId).toBe(DEFAULT_PREFS.avatarId)
    expect(enPantalla.avatarMode).toBe(DEFAULT_PREFS.avatarMode)
  })
})

/** Relación de contraste de WCAG 2.1 entre dos colores #RRGGBB. */
function contraste(a: string, b: string): number {
  const luminancia = (hex: string) => {
    const n = parseInt(hex.replace('#', ''), 16)
    const canal = (v: number) => {
      const s = v / 255
      return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4)
    }
    return 0.2126 * canal((n >> 16) & 255) + 0.7152 * canal((n >> 8) & 255) + 0.0722 * canal(n & 255)
  }
  const [claro, oscuro] = [luminancia(a), luminancia(b)].sort((x, y) => y - x)
  return (claro + 0.05) / (oscuro + 0.05)
}

// La Resolución 1519 de 2020 remite a WCAG 2.1 AA: 4,5:1 para el texto normal.
// El 24-12-2026 el tema claro tenía el título de la cabecera a 1,0:1 (texto
// oscuro sobre la barra casi negra) y el menú a 2,3:1, sin que nada lo midiera.
describe('contraste de los temas', () => {
  const TEXTOS: (keyof Prefs)[] = [
    'colorText',
    'colorTextSecondary',
    'colorTextMuted',
    'colorPrimary',
    'colorAccentTech',
    'colorSecondary',
    'colorAlertLeve',
    'colorAlertCritica',
  ]
  // La barra lateral y la cabecera llevan el mismo texto que el contenido.
  const FONDOS: (keyof Prefs)[] = [
    'colorBackground',
    'colorBgRail',
    'colorBgCard',
    'colorBgElevated',
    'colorBgSurface',
    'colorBgInput',
  ]

  for (const id of Object.keys(PRESETS) as PresetId[]) {
    it(`${PRESETS[id].label}: todo texto llega a 4,5:1 sobre todo fondo`, () => {
      const tema = { ...DEFAULT_PREFS, ...PRESETS[id].patch }
      const fallos: string[] = []
      for (const texto of TEXTOS) {
        for (const fondo of FONDOS) {
          const r = contraste(tema[texto] as string, tema[fondo] as string)
          if (r < 4.5) fallos.push(`${texto} sobre ${fondo}: ${r.toFixed(2)}`)
        }
      }
      expect(fallos).toEqual([])
    })

    it(`${PRESETS[id].label}: el borde de campos y botones llega a 3:1 (WCAG 1.4.11)`, () => {
      const tema = { ...DEFAULT_PREFS, ...PRESETS[id].patch }
      const fallos: string[] = []
      for (const fondo of FONDOS) {
        const debajo = tema[fondo] as string
        const r = contraste(mezclar(tema.colorTextMuted, ALFA_DEL_BORDE_DE_CONTROL, debajo), debajo)
        if (r < 3) fallos.push(`borde sobre ${fondo}: ${r.toFixed(2)}`)
      }
      expect(fallos).toEqual([])
    })

    it(`${PRESETS[id].label}: el texto de una ficha roja llega a 4,5:1 sobre su fondo teñido`, () => {
      const tema = { ...DEFAULT_PREFS, ...PRESETS[id].patch }
      const rojo = tema.colorAlertCritica as string
      const fallos: string[] = []
      // Las fichas van sobre el fondo de la página y sobre las tarjetas (las
      // tablas de contratos). Las superficies elevadas, que son menús y
      // diálogos, dejan el rojo apenas por encima de 4,5:1 sin teñir: ahí no se
      // pone una ficha roja.
      for (const fondo of ['colorBackground', 'colorBgCard'] as const) {
        const r = contraste(rojo, mezclar(rojo, ALFA_DEL_FONDO_ROJO, tema[fondo] as string))
        if (r < 4.5) fallos.push(`colorAlertCritica sobre su ficha en ${fondo}: ${r.toFixed(2)}`)
      }
      expect(fallos).toEqual([])
    })
  }
})

/** El color que se ve al poner `encima` con opacidad `alfa` sobre `debajo`. */
function mezclar(encima: string, alfa: number, debajo: string): string {
  const canales = (hex: string) => {
    const n = parseInt(hex.replace('#', ''), 16)
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255]
  }
  const [a, b] = [canales(encima), canales(debajo)]
  return (
    '#' +
    a
      .map((v, i) =>
        Math.round(alfa * v + (1 - alfa) * b[i])
          .toString(16)
          .padStart(2, '0'),
      )
      .join('')
  )
}

describe('quien ya usaba el tema claro', () => {
  it('recibe los colores nuevos y conserva lo que personalizó', () => {
    const { enPantalla } = cargar({
      ...DEFAULT_PREFS,
      ...PRESETS['claro-institucional'].patch,
      themeVersion: THEME_VERSION,
      preset: 'claro-institucional',
      colorBgRail: '#12222E',
      colorTextMuted: '#7a8b9b',
      colorPrimary: '#2C9A3C',
      // Este lo cambió a mano: no se toca.
      colorAlertLeve: '#A0522D',
    })

    expect(enPantalla.colorBgRail).toBe(PRESETS['claro-institucional'].patch.colorBgRail)
    expect(enPantalla.colorTextMuted).toBe(PRESETS['claro-institucional'].patch.colorTextMuted)
    expect(enPantalla.colorPrimary).toBe(PRESETS['claro-institucional'].patch.colorPrimary)
    expect(enPantalla.colorAlertLeve).toBe('#A0522D')
  })

  it('en otro tema no cambia nada aunque un color coincida con el claro viejo', () => {
    const { enPantalla } = cargar({
      ...DEFAULT_PREFS,
      themeVersion: THEME_VERSION,
      preset: 'oscuro-institucional',
      colorBgRail: '#12222E',
    })

    expect(enPantalla.colorBgRail).toBe('#12222E')
  })
})
