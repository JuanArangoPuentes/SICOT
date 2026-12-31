// Los archivos que Gestión carga con un contrato: qué es cada uno, cómo se le
// dice a la persona y con qué nombre quedan guardados.

import type { DocumentoLeido, FormatoDocumentalResponse, TipoDeDocumentoLeido } from '@/services/api/types'

export interface ArchivoDeCarga {
  archivo: File
  /** Lo que respondió la lectura; falta si no se llegó a leer. */
  leido?: DocumentoLeido
  /** Lo que dijo la persona que es, cuando SICOT no lo pudo leer. */
  dichoPorGestion?: TipoDeDocumentoLeido
}

/** Con este nombre reconoce el supervisor, en el sub-paso 2.1, el acta que ya cargó Gestión. */
export const NOMBRE_ACTA_DE_GESTION = 'Acta de Inicio (cargada por Gestión)'

const GUARDADO: Partial<Record<TipoDeDocumentoLeido, { nombre: string; codigo: string }>> = {
  ACTA_INICIO: { nombre: NOMBRE_ACTA_DE_GESTION, codigo: 'GCCON-F-018' },
  DESIGNACION: { nombre: 'Designación de supervisión (cargada por Gestión)', codigo: 'GCCON-F-032' },
}

/**
 * El nombre y el formato con que se guarda un archivo. Uno que no se reconoció
 * conserva el suyo, y un formato en blanco también: guardarlo como «Acta de
 * Inicio» haría creer que el contrato ya la tiene.
 */
export function opcionesDeSubida(
  a: ArchivoDeCarga,
  formatos: FormatoDocumentalResponse[],
): { nombre?: string; formatoId?: number } | undefined {
  const tipo = a.leido?.leido ? (a.leido.aportaDatos ? a.leido.tipo : undefined) : a.dichoPorGestion
  const guardado = tipo && GUARDADO[tipo]
  if (!guardado) return undefined
  return { nombre: guardado.nombre, formatoId: formatos.find((f) => f.codigo === guardado.codigo)?.id }
}

const NOMBRE_DEL_TIPO: Record<TipoDeDocumentoLeido, string> = {
  ACTA_INICIO: 'Acta de Inicio',
  CONTRATO: 'Contrato',
  DESIGNACION: 'Designación de supervisión',
  NOTIFICACION: 'Notificación al supervisor',
  ESTUDIO_PREVIO: 'un estudio previo o una solicitud de necesidad',
  FACTURA: 'una factura electrónica',
  NOTA_ENTRADA: 'una nota de entrada de almacén',
  INFORME_SUPERVISION: 'un informe de supervisión',
  INFORME_FINAL: 'un informe final de supervisión',
  ACTA_RECIBO: 'un acta de recibo a satisfacción',
  PLANILLA_SEGURIDAD_SOCIAL: 'una planilla de seguridad social',
  POLIZA: 'una póliza',
  NO_RECONOCIDO: 'un documento que SICOT no reconoce',
}

const PRINCIPALES: TipoDeDocumentoLeido[] = ['ACTA_INICIO', 'CONTRATO', 'DESIGNACION', 'NOTIFICACION']

// Qué hacer con un archivo que no se pudo leer, según la causa que da el
// servidor (ExtraccionDeTexto).
function comoArreglarlo(motivo: string | null): string {
  if (motivo?.includes('contraseña')) return 'Guárdelo sin contraseña y cárguelo de nuevo.'
  if (motivo?.includes('dañado')) return 'Pida o descargue el archivo otra vez y cárguelo de nuevo.'
  return 'Escriba a mano los datos que trae.'
}

/**
 * La línea que explica un archivo. `sirve` manda el visto bueno; `algunoSirve`,
 * si otro archivo de la misma carga sí trajo los datos: entonces este no es un
 * error, solo no aporta.
 */
export function explicacionDe(d: DocumentoLeido, algunoSirve: boolean): { sirve: boolean; texto: string } {
  const conCodigo = d.codigo ? ` (${d.codigo}${d.version ? ` V.${d.version}` : ''})` : ''
  if (!d.leido) {
    return { sirve: false, texto: `No pudimos leerlo porque ${d.motivo ?? 'está dañado'}. ${comoArreglarlo(d.motivo)}` }
  }
  if (PRINCIPALES.includes(d.tipo)) {
    return d.aportaDatos
      ? { sirve: true, texto: `${NOMBRE_DEL_TIPO[d.tipo]}${conCodigo}` }
      : {
          sirve: false,
          texto: `${NOMBRE_DEL_TIPO[d.tipo]}${conCodigo}, pero está en blanco: no trae datos del contrato.`,
        }
  }
  return {
    sirve: false,
    texto:
      `Parece ${NOMBRE_DEL_TIPO[d.tipo]}${conCodigo}. ` +
      (algunoSirve
        ? 'De él no se toman datos del contrato.'
        : 'No sirve para registrar el contrato: suba el Acta de Inicio o la Designación.'),
  }
}

/** Lo que admite la lectura: el servidor rechaza la petición entera por un archivo de otro tipo. */
export const MAXIMO_DE_ARCHIVOS = 6
const MAXIMO_MB = 20

/** Por qué no se pueden cargar estos archivos juntos, o null si se puede. */
export function motivoParaNoCargar(archivos: File[]): string | null {
  const ajeno = archivos.find((a) => !/\.(pdf|docx)$/i.test(a.name))
  if (ajeno) return `«${ajeno.name}» no se puede leer aquí. Cargue documentos PDF o Word (.docx).`
  if (archivos.length > MAXIMO_DE_ARCHIVOS) {
    return `Eligió ${archivos.length} archivos y se admiten hasta ${MAXIMO_DE_ARCHIVOS} a la vez. Con el Acta de Inicio y la Designación basta.`
  }
  // El servidor admite 20 MB por petición, y todos los archivos van juntos.
  const total = archivos.reduce((suma, a) => suma + a.size, 0) / 1024 / 1024
  if (total > MAXIMO_MB) {
    return (
      `Entre todos los archivos suman ${total.toFixed(1)} MB y el límite es ${MAXIMO_MB} MB por carga. ` +
      'Cargue menos archivos o los de menor tamaño (la designación y el acta bastan).'
    )
  }
  return null
}
