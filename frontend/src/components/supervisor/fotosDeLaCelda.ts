// Las fotos que van dentro de la celda «Producto o evidencia» de un informe.
//
// En el servidor la celda es un texto, y cada foto una marca `[[foto:123]]` con
// el id del documento ya cargado en el contrato: así viaja y se guarda igual
// que las demás celdas. La marca nunca se muestra: el formulario separa el
// texto de las fotos al leerla y los vuelve a unir al escribirla.

/** Lo que admite el formato (GeneracionDocumentoService.MAX_FOTOS_POR_FILA y MAX_FOTOS). */
export const MAX_FOTOS_POR_FILA = 2
export const MAX_FOTOS = 8

const MARCA = /\[\[foto:(\d+)]]/g

export function leerCelda(celda: string | undefined): { texto: string; fotos: number[] } {
  const dada = celda ?? ''
  return {
    texto: dada.replace(MARCA, ''),
    fotos: [...dada.matchAll(MARCA)].map((m) => Number(m[1])),
  }
}

/** Las fotos van delante: así escribir en el campo no mueve las marcas. */
export function escribirCelda(texto: string, fotos: number[]): string {
  return fotos.map((id) => `[[foto:${id}]]`).join('') + texto
}

export function contarFotos(filas: string[][]): number {
  return filas.reduce((n, fila) => n + fila.reduce((m, celda) => m + leerCelda(celda).fotos.length, 0), 0)
}
