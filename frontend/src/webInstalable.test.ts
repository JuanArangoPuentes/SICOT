import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

// Lo que un teléfono o un Mac leen para dejar SICOT con su icono. Un nombre de
// archivo mal escrito aquí no da error en ninguna parte: el equipo instala una
// letra gris en vez del logo, y solo se ve con el teléfono en la mano.

const PUBLICO = join(__dirname, '../public')
const html = readFileSync(join(__dirname, '../index.html'), 'utf8')
const manifiesto = JSON.parse(readFileSync(join(PUBLICO, 'manifest.json'), 'utf8'))

/** Ancho y alto escritos en la cabecera del PNG. */
function medidas(ruta: string): string {
  const png = readFileSync(join(PUBLICO, ruta))
  return `${png.readUInt32BE(16)}x${png.readUInt32BE(20)}`
}

describe('SICOT se puede instalar desde el navegador', () => {
  it('se abre como aplicación, en español y desde la raíz', () => {
    expect(manifiesto).toMatchObject({ name: 'SICOT', lang: 'es', display: 'standalone', start_url: '/', scope: '/' })
  })

  it('cada icono del manifiesto existe y mide lo que dice', () => {
    expect(manifiesto.icons.map((i: { sizes: string }) => i.sizes)).toEqual(['192x192', '512x512', '512x512'])
    for (const icono of manifiesto.icons) expect(medidas(icono.src)).toBe(icono.sizes)
  })

  it('la página enlaza el manifiesto y el icono del iPhone', () => {
    expect(html).toContain('<link rel="manifest" href="/manifest.json" />')
    const icono = html.match(/rel="apple-touch-icon" href="([^"]+)"/)?.[1]
    expect(icono && medidas(icono)).toBe('180x180')
  })

  // nginx deja guardar los .png un año entero: cambiar el dibujo sin cambiar el
  // nombre dejaría el icono viejo en los equipos que ya lo tienen.
  it('los iconos llevan la versión en el nombre', () => {
    for (const icono of manifiesto.icons) expect(icono.src).toMatch(/-v\d+\.png$/)
  })

  it('toda tipografía que se pide existe', () => {
    const css = readFileSync(join(__dirname, 'fuentes.css'), 'utf8')
    const pedidas = [...`${css}${html}`.matchAll(/\/fuentes\/[\w-]+\.woff2/g)].map((m) => m[0])
    expect(pedidas.length).toBeGreaterThan(0)
    expect(pedidas.filter((ruta) => !existsSync(join(PUBLICO, ruta)))).toEqual([])
  })
})
