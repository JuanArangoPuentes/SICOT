// Lo que Gestión escribe o la extracción lee de la ficha del contrato, pasado
// a lo que guarda SICOT: el valor, la vigencia y si el supervisor designado es
// una de las cuentas. Vivían dentro de GestionPanel.tsx, sin poder probarse
// por separado (MDL-152).

import { leerNumero } from '@/components/supervisor/pegarSolicitudDePedido'

// Acepta tanto un número limpio como texto descriptivo con el valor embebido
// (ej. lo que a veces devuelve la extracción con IA: "DIEZ MILLONES DE PESOS
// ($10.000.000 COP)") — se queda solo con los dígitos.
//
// Los centavos no se suman a la cifra: «45900300.5» (como lo devuelve la API)
// y «45.900.300,50» (como se escribe en Colombia) son el mismo valor. Hasta el
// 18-10-2026 se borraba también el separador decimal y la corrección de un
// contrato con centavos multiplicaba su valor por diez o por cien.
//
// «45,900,300.00» (coma de miles y punto decimal, como lo muestra el SECOP y
// como lo escribe el archivo del Lote 4) seguía saliendo cien veces mayor:
// solo se reconocía la coma como decimal. Ahora decide el mismo lector que el
// pegado de la oferta: el último separador es el decimal si deja uno o dos
// dígitos detrás (22-12-2026).
export const parseValor = (texto: string): number | null => {
  if (!texto) return null
  const soloCifra = (texto.trim().match(/[\d.,]+/g) ?? []).join('')
  if (!/\d/.test(soloCifra)) return null
  const n = leerNumero(soloCifra)
  return n !== null && Number.isFinite(n) && n > 0 ? n : null
}

export const displayAIso = (f: string) => {
  const [d, m, y] = f.split('/')
  return `${y}-${m}-${d}`
}

/**
 * ¿«dd/mm/aaaa» es una fecha que existe? «31/02/2026» pasa el formato, y el
 * servidor la rechazaba con un error de lectura que no decía cuál campo.
 */
export const fechaDisplayValida = (f: string): boolean => {
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(f)) return false
  const [d, m, y] = f.split('/').map(Number)
  const fecha = new Date(Date.UTC(y, m - 1, d))
  return fecha.getUTCFullYear() === y && fecha.getUTCMonth() === m - 1 && fecha.getUTCDate() === d
}

/**
 * El motivo para no guardar una fecha escrita a mano en el formulario, o null
 * si está bien o vacía. `campo` va en minúscula: «la fecha de la designación».
 */
export const motivoDeFechaMalEscrita = (texto: string, campo: string): string | null => {
  const f = texto.trim()
  if (f === '') return null
  if (!/^\d{2}\/\d{2}\/\d{4}$/.test(f)) return `Escriba ${campo} como dd/mm/aaaa.`
  if (!fechaDisplayValida(f)) return `El ${f} no existe en el calendario: revise ${campo}.`
  return null
}

export const parseVigencia = (texto: string): { inicio: string | null; fin: string | null } => {
  // Con un separador, cada lado se lee por su cuenta: el acto de designación
  // trae (vía SECOP) la fecha de terminación pero no la de inicio, que llega
  // después con el acta. Exigir las dos tiraba la que sí se conocía.
  const partes = texto.split(/\s[–-]\s|–/)
  const fecha = (p: string | undefined) => {
    const m = p?.match(/\d{2}\/\d{2}\/\d{4}/)
    return m ? displayAIso(m[0]) : null
  }
  if (partes.length >= 2) return { inicio: fecha(partes[0]), fin: fecha(partes[1]) }
  const fechas = texto.match(/\d{2}\/\d{2}\/\d{4}/g)
  if (!fechas || fechas.length < 2) return { inicio: null, fin: null }
  return { inicio: displayAIso(fechas[0]), fin: displayAIso(fechas[1]) }
}

// ¿El nombre que trae la designación es el de este usuario? «Alex Zapata» y
// «Alex Fernando Zapata Rios» son la misma persona: basta con que todos los
// nombres del más corto estén en el más largo (misma regla que el backend al
// verificar contra el SECOP).
const palabras = (s: string) =>
  new Set(
    s
      .normalize('NFD')
      .replace(/\p{M}/gu, '')
      .toUpperCase()
      .replace(/[^A-Z ]/g, ' ')
      .split(/\s+/)
      .filter(Boolean),
  )
export const mismaPersona = (a: string, b: string) => {
  const x = palabras(a)
  const y = palabras(b)
  // Un solo nombre en común («Alex») no identifica a nadie: preseleccionaría a
  // la persona equivocada. Se exigen al menos dos.
  if (Math.min(x.size, y.size) < 2) return false
  const [corto, largo] = x.size <= y.size ? [x, y] : [y, x]
  return [...corto].every((p) => largo.has(p))
}
