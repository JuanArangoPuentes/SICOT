// Los datos generales del contrato como los escribe Gestión: un solo
// formulario para crearlo, para corregirlo y para completarlo con un documento
// que llegó después. Hasta el 31-12-2026 el alta tenía el suyo (diecinueve
// estados sueltos y las fechas en texto «dd/mm/aaaa») y la corrección otro.

import type { ActualizarContratoRequest, ContratoResponse, ExtraccionContratoResponse } from '@/services/api/types'
import { formatCOP, formatFecha } from '@/services/format'
import { mismaPersona, parseValor } from './lecturaDeLaFicha'

// Tipos de contrato seleccionables. Se persisten en el campo `tipoContrato`
// del contrato; son una etiqueta descriptiva, no cambian el flujo.
// «Compraventa» se añadió el 24-09-2026: un acta que decía COMPRAVENTA
// quedaba registrada como «Suministro de Bienes» por no tener dónde caer. La
// misma lista vive en ExtraccionContratoService.TIPOS del backend.
export const CONTRACT_TYPES = ['Suministro de Bienes', 'Compraventa', 'Servicios', 'Obras', 'Arrendamiento'] as const

// Solo el que respaldan los documentos reales del Centro (el GCCON-F-030 del
// CO1.PCCNTR.8426076 lo escribe «36-02-00-005-920510 CENTRO TECNOLOGICO DEL
// MOBILIARIO»). Los «920511 — CTMA Ebanistería» y «920512 — CTMA Tapicería»
// venían del prototipo de Figma y no aparecen en ningún documento: se quitaron
// el 18-10-2026 hasta que el Centro los confirme. Ningún valor va por defecto.
export const CENTROS_COSTO = ['920510 — Centro Tecnológico del Mobiliario'] as const

// Todos los campos son texto porque vienen de <input>; se convierten al enviar.
//
// Lleva TODOS los campos que acepta el PUT, aunque alguno no se vaya a tocar:
// `ContratoService.actualizar` asigna el contrato completo con lo que llegue,
// así que un campo que no se mande se guardaría como null y la corrección de la
// vigencia borraría, por ejemplo, el NIT del contratista.
export interface FormularioDeContrato {
  numeroContrato: string
  objeto: string
  valor: string
  fechaInicio: string
  fechaFin: string
  tipoContrato: string
  contratista: string
  contratistaNit: string
  representanteLegal: string
  lugarEjecucion: string
  numeroRegistroPresupuestal: string
  fechaRegistroPresupuestal: string
  centroCosto: string
  plazo: string
  fechaAprobacionGarantias: string
  enlaceSecop: string
  apoyoSupervision: string
  fechaDesignacion: string
  correoContratista: string
  telefonoContratista: string
}

export type Campo = keyof FormularioDeContrato

/** Cómo se nombra cada campo dentro de una frase. */
export const NOMBRE_DEL_CAMPO: Record<Campo, string> = {
  numeroContrato: 'número del contrato',
  objeto: 'objeto',
  valor: 'valor',
  contratista: 'contratista',
  contratistaNit: 'NIT del contratista',
  representanteLegal: 'representante legal',
  correoContratista: 'correo del contratista',
  telefonoContratista: 'teléfono del contratista',
  fechaInicio: 'fecha de inicio',
  fechaFin: 'fecha de terminación',
  plazo: 'plazo',
  numeroRegistroPresupuestal: 'número del registro presupuestal',
  fechaRegistroPresupuestal: 'fecha del registro presupuestal',
  fechaAprobacionGarantias: 'fecha de aprobación de las garantías',
  centroCosto: 'centro de costo',
  tipoContrato: 'tipo de contrato',
  lugarEjecucion: 'lugar de ejecución',
  enlaceSecop: 'enlace del proceso',
  apoyoSupervision: 'apoyo a la supervisión',
  fechaDesignacion: 'fecha de la designación',
}

export const CAMPOS = Object.keys(NOMBRE_DEL_CAMPO) as Campo[]

export const FORMULARIO_VACIO = Object.fromEntries(CAMPOS.map((c) => [c, ''])) as unknown as FormularioDeContrato

export const formularioDe = (c: ContratoResponse): FormularioDeContrato => ({
  numeroContrato: c.numeroContrato,
  objeto: c.objeto,
  valor: String(c.valor ?? ''),
  fechaInicio: c.fechaInicio ?? '',
  fechaFin: c.fechaFin ?? '',
  tipoContrato: c.tipoContrato ?? '',
  contratista: c.contratista ?? '',
  contratistaNit: c.contratistaNit ?? '',
  representanteLegal: c.representanteLegal ?? '',
  lugarEjecucion: c.lugarEjecucion ?? '',
  numeroRegistroPresupuestal: c.numeroRegistroPresupuestal ?? '',
  fechaRegistroPresupuestal: c.fechaRegistroPresupuestal ?? '',
  centroCosto: c.centroCosto ?? '',
  plazo: c.plazo ?? '',
  fechaAprobacionGarantias: c.fechaAprobacionGarantias ?? '',
  enlaceSecop: c.enlaceSecop ?? '',
  apoyoSupervision: c.apoyoSupervision ?? '',
  fechaDesignacion: c.fechaDesignacion ?? '',
  correoContratista: c.correoContratista ?? '',
  telefonoContratista: c.telefonoContratista ?? '',
})

// Los nombres que usa la lectura del backend no son los del contrato.
const CAMPO_DE_LA_LECTURA: Record<string, Campo> = {
  idContrato: 'numeroContrato',
  objeto: 'objeto',
  proveedor: 'contratista',
  nit: 'contratistaNit',
  representanteLegal: 'representanteLegal',
  valor: 'valor',
  vigenciaInicio: 'fechaInicio',
  vigenciaFin: 'fechaFin',
  lugarEjecucion: 'lugarEjecucion',
  registroPresupuestal: 'numeroRegistroPresupuestal',
  fechaRegistroPresupuestal: 'fechaRegistroPresupuestal',
  tipoContrato: 'tipoContrato',
  enlaceSecop: 'enlaceSecop',
  apoyoSupervision: 'apoyoSupervision',
  fechaDesignacion: 'fechaDesignacion',
  correoContratista: 'correoContratista',
  telefonoContratista: 'telefonoContratista',
  plazo: 'plazo',
  fechaAprobacionGarantias: 'fechaAprobacionGarantias',
}

export interface Diferencia {
  campo: Campo
  /** Lo que dice el documento, o lo que ya estaba escrito. */
  aqui: string
  secop: string
}

/** Lo que la lectura propone, y de dónde salió cada dato. */
export interface Propuesta {
  valores: Partial<FormularioDeContrato>
  delSecop: Campo[]
  diferencias: Diferencia[]
  /** «del acta», «de la designación»… o «de los documentos» si fueron varios. */
  procedencia: string
}

const PROCEDENCIA: Partial<Record<string, string>> = {
  ACTA_INICIO: 'del acta',
  CONTRATO: 'del contrato',
  DESIGNACION: 'de la designación',
  NOTIFICACION: 'de la notificación',
}

export function propuestaDe(lectura: ExtraccionContratoResponse): Propuesta {
  const valores: Partial<FormularioDeContrato> = {}
  for (const [origen, campo] of Object.entries(CAMPO_DE_LA_LECTURA)) {
    const leido = lectura[origen as keyof ExtraccionContratoResponse]
    if (typeof leido === 'string' && leido.trim()) valores[campo] = leido.trim()
  }
  // Un tipo que no está en la lista no se puede elegir en el formulario.
  if (valores.tipoContrato && !(CONTRACT_TYPES as readonly string[]).includes(valores.tipoContrato)) {
    delete valores.tipoContrato
  }
  const aportan = new Set((lectura.documentos ?? []).filter((d) => d.aportaDatos).map((d) => d.tipo))
  return {
    valores,
    delSecop: (lectura.completadoDesdeSecop ?? []).flatMap((c) => CAMPO_DE_LA_LECTURA[c] ?? []),
    diferencias: (lectura.diferenciasConSecop ?? []).flatMap((d) => {
      const campo = CAMPO_DE_LA_LECTURA[d.campo]
      return campo ? [{ campo, aqui: d.documento, secop: d.secop }] : []
    }),
    procedencia: (aportan.size === 1 && PROCEDENCIA[[...aportan][0]]) || 'de los documentos',
  }
}

// Los datos que alguien tiene que escribir si no aparecieron. Se dejan fuera
// los que no todo contrato tiene (el apoyo) y los que ningún documento trae.
const CAMPOS_QUE_SE_ESPERAN: Campo[] = CAMPOS.filter(
  (c) => !['centroCosto', 'apoyoSupervision', 'telefonoContratista', 'enlaceSecop', 'fechaDesignacion'].includes(c),
)

export const camposQueFaltan = (valores: Partial<FormularioDeContrato>): Campo[] =>
  CAMPOS_QUE_SE_ESPERAN.filter((c) => !valores[c]?.trim())

/** «objeto, valor y plazo». */
export function enumerar(campos: Campo[]): string {
  const nombres = campos.map((c) => NOMBRE_DEL_CAMPO[c])
  return nombres.length < 2 ? nombres.join('') : `${nombres.slice(0, -1).join(', ')} y ${nombres[nombres.length - 1]}`
}

/** El dato como se le muestra a una persona: el valor en pesos y la fecha en dd/mm/aaaa. */
export function legible(campo: Campo, valor: string): string {
  if (campo === 'valor') {
    const n = parseValor(valor)
    return n === null ? valor : formatCOP(n)
  }
  return /^\d{4}-\d{2}-\d{2}$/.test(valor) ? formatFecha(valor) : valor
}

const sinAdornos = (s: string) =>
  s
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')

/**
 * ¿Dicen lo mismo aunque estén escritos distinto? «S.A.S» y «SAS», el NIT con
 * dígito de verificación o sin él, el valor con puntos o sin ellos. Sin esto,
 * al completar un contrato casi todos los campos saldrían como diferencias.
 */
export function mismoDato(campo: Campo, a: string, b: string): boolean {
  if (campo === 'valor') return parseValor(a) === parseValor(b)
  if (campo === 'contratistaNit') {
    const [x, y] = [a, b].map((n) => n.split('-')[0].replace(/\D/g, ''))
    return x !== '' && y !== '' && (x.startsWith(y) || y.startsWith(x))
  }
  if (campo === 'representanteLegal' || campo === 'apoyoSupervision') {
    return sinAdornos(a) === sinAdornos(b) || mismaPersona(a, b)
  }
  return sinAdornos(a) === sinAdornos(b)
}

/** Los obligatorios que faltan o están mal, cada uno con lo que hay que hacer. */
export function revisarFormulario(
  f: FormularioDeContrato,
  contenedor?: HTMLElement | null,
): Partial<Record<Campo, string>> {
  const errores: Partial<Record<Campo, string>> = {}
  if (!f.numeroContrato.trim()) errores.numeroContrato = 'El número del contrato es obligatorio.'
  if (!f.objeto.trim()) errores.objeto = 'El objeto del contrato es obligatorio.'
  if (parseValor(f.valor) == null) errores.valor = 'El valor debe ser un número mayor que cero.'
  // Una fecha a medias, o una que no existe (31 de febrero), llega aquí como
  // vacía: el campo de fecha del navegador no la entrega, solo la marca. Sin
  // mirarlo, se guardaba el contrato sin ella y sin avisar.
  contenedor?.querySelectorAll<HTMLInputElement>('input[type="date"][data-campo]').forEach((e) => {
    if (!e.validity.badInput) return
    const campo = e.dataset.campo as Campo
    errores[campo] = `Revise la ${NOMBRE_DEL_CAMPO[campo]}: está incompleta o no existe en el calendario.`
  })
  return errores
}

/** Lo que va igual en el POST y en el PUT. El correo y el teléfono no: ver `cambio`. */
export function cuerpoDelContrato(f: FormularioDeContrato): ActualizarContratoRequest {
  return {
    numeroContrato: f.numeroContrato.trim(),
    objeto: f.objeto.trim(),
    valor: parseValor(f.valor) ?? 0,
    // Las fechas van tal cual: el <input type="date"> ya entrega AAAA-MM-DD,
    // que es lo que espera el backend. La coherencia entre inicio y fin la
    // valida él y su mensaje es el que se muestra.
    fechaInicio: f.fechaInicio || null,
    fechaFin: f.fechaFin || null,
    tipoContrato: f.tipoContrato.trim() || null,
    contratista: f.contratista.trim() || null,
    contratistaNit: f.contratistaNit.trim() || null,
    representanteLegal: f.representanteLegal.trim() || null,
    lugarEjecucion: f.lugarEjecucion.trim() || null,
    numeroRegistroPresupuestal: f.numeroRegistroPresupuestal.trim() || null,
    fechaRegistroPresupuestal: f.fechaRegistroPresupuestal || null,
    centroCosto: f.centroCosto.trim() || null,
    plazo: f.plazo.trim() || null,
    fechaAprobacionGarantias: f.fechaAprobacionGarantias || null,
    enlaceSecop: f.enlaceSecop.trim() || null,
    apoyoSupervision: f.apoyoSupervision.trim() || null,
    fechaDesignacion: f.fechaDesignacion || null,
  }
}

/**
 * El PUT completo de una corrección. Correo y teléfono van solo si Gestión los
 * cambió: los llena también el supervisor (desde el registro de proveedores del
 * SECOP II), y el formulario sale de la lista cargada al abrir la pantalla:
 * reenviarlos sin tocar borraría lo que él trajo después. Sin el campo, el
 * backend conserva el que había; vacío, lo borra.
 */
export function cuerpoDeLaCorreccion(f: FormularioDeContrato, antes: ContratoResponse): ActualizarContratoRequest {
  return {
    ...cuerpoDelContrato(f),
    correoContratista: cambio(f.correoContratista, antes.correoContratista),
    telefonoContratista: cambio(f.telefonoContratista, antes.telefonoContratista),
  }
}

function cambio(nuevo: string, antes: string | null | undefined): string | undefined {
  const limpio = nuevo.trim()
  return limpio === (antes ?? '').trim() ? undefined : limpio
}

/**
 * ¿Es el mismo contrato? Con el número completo del SECOP, o con solo sus
 * dígitos, que es como a veces quedó escrito a mano («10057820»).
 */
export function mismoNumero(a: string, b: string): boolean {
  const [x, y] = [sinAdornos(a), sinAdornos(b)]
  if (!x || !y) return false
  if (x === y) return true
  const [corto, largo] = x.length < y.length ? [x, y] : [y, x]
  return /^\d{6,}$/.test(corto) && largo.endsWith(corto)
}
