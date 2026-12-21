// Cómo se carga en el SECOP II un documento firmado en SICOT.
//
// Los pasos y las capturas de pantalla son los que documentó el supervisor
// Alex Zapata el 01-12-2026 (docs/producto/CARGAR_EN_SECOP.md), con sus
// propias flechas y recuadros señalando dónde hacer clic. SICOT no carga nada
// en el SECOP —el sitio no se deja manejar por un programa (reCAPTCHA y
// 403) y la carga va con el usuario del supervisor—, así que lo que aporta
// es tener los pasos y las capturas a mano junto al botón «Descargar», con
// el número del contrato listo para copiar en la búsqueda del paso 3.
//
// El Copiloto da los mismos pasos, en texto (backend: ia/CargaEnSecop.java).
// Si uno cambia, el otro también, o el chat y esta pantalla dirán dos cosas.

import { useId, useState } from 'react'
import pasoEntrar from '@/assets/secop/paso-1-entrar.png'
import pasoContratos from '@/assets/secop/paso-2-contratos.png'
import pasoBuscar from '@/assets/secop/paso-3-buscar.png'
import pasoDetalle from '@/assets/secop/paso-4-detalle.png'
import pasoEjecucion from '@/assets/secop/paso-5-ejecucion.png'
import pasoCargarNuevo from '@/assets/secop/paso-6-cargar-nuevo.png'
import pasoBuscarDocumento from '@/assets/secop/paso-7-buscar-documento.png'
import pasoAnexar from '@/assets/secop/paso-8-anexar.png'
import { Modal } from '@/components/ui'
import { BotonCopiar, EnlaceExterno } from './enlacesExternos'

/** La página de ingreso al SECOP II, la que enlaza Colombia Compra en «Ingrese al SECOP II». */
export const INGRESO_SECOP = 'https://community.secop.gov.co/STS/Users/Login/Index?SkinName=CCE'

export const TITULO_CARGA_EN_SECOP = 'Cómo cargar un documento firmado en el SECOP II'
export const TITULO_ABRIR_EN_SECOP = 'Cómo abrir este contrato en el SECOP II'

type Captura = { src: string; alt: string }

/**
 * Lo que se escribe en «Buscar contrato». En la captura del paso 3 Alex
 * escribió solo la parte de números (sin «CO1.PCCNTR.») y el SECOP encontró
 * el contrato, así que eso es lo que se propone copiar. Un número con otra
 * forma se copia tal cual.
 */
export function numeroParaBuscar(numeroContrato: string): string {
  const m = /^CO1\.PCCNTR\.(\d+)$/i.exec(numeroContrato.trim())
  return m ? m[1] : numeroContrato.trim()
}

/**
 * Un paso de la guía: qué hacer, dicho sobre la captura (dónde está el botón
 * en la pantalla), y la captura misma. Los textos son los del Copiloto
 * (backend: ia/CargaEnSecop.java#pasos); si uno cambia, el otro también.
 */
type Paso = { texto: (numero: string) => React.ReactNode; captura: Captura }

const PASOS: Paso[] = [
  {
    texto: () => (
      <>
        Abra la página de ingreso del SECOP II. Arriba a la derecha, en el recuadro «Entrar», escriba su usuario y su
        contraseña y haga clic en el botón azul «Entrar».{' '}
        <EnlaceExterno href={INGRESO_SECOP}>Ingresar al SECOP II</EnlaceExterno>
      </>
    ),
    captura: {
      src: pasoEntrar,
      alt: 'Captura de la página de ingreso del SECOP II, con el recuadro «Entrar» arriba a la derecha.',
    },
  },
  {
    texto: () => 'En la barra oscura de arriba, haga clic en «Contratos», el segundo botón (en el recuadro rojo).',
    captura: {
      src: pasoContratos,
      alt: 'Captura del menú de arriba del SECOP II, con una flecha señalando «Contratos».',
    },
  },
  {
    texto: (numero) => {
      if (!numero) {
        return 'En la caja «Buscar contrato» escriba el número del contrato y haga clic en el botón azul «Buscar».'
      }
      const buscar = numeroParaBuscar(numero)
      return (
        <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
          <span>
            En la caja «Buscar contrato» escriba {buscar === numero ? 'el número del contrato, ' : ''}
            <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>{buscar}</strong>
            {buscar === numero ? '' : `, la parte de números del contrato ${numero}`}, y haga clic en el botón azul
            «Buscar».
          </span>
          <BotonCopiar texto={buscar} etiqueta="Copiar el número" />
        </span>
      )
    },
    captura: {
      src: pasoBuscar,
      alt: 'Captura de la caja «Buscar contrato», con una flecha señalando dónde escribir el número.',
    },
  },
  {
    texto: () => 'En la fila del contrato que aparece debajo, al final a la derecha, haga clic en «Detalle».',
    captura: {
      src: pasoDetalle,
      alt: 'Captura de la fila del contrato en los resultados, con el botón «Detalle» señalado.',
    },
  },
  {
    texto: () =>
      'Se abre el contrato. En el menú numerado de la izquierda, haga clic en «Ejecución del contrato» (el número 7).',
    captura: {
      src: pasoEjecucion,
      alt: 'Captura del menú lateral del contrato, con «Ejecución del Contrato» señalado.',
    },
  },
  {
    texto: () =>
      'Baje hasta «Documentos de ejecución del contrato» y, debajo de la lista, a la derecha, haga clic en «Cargar nuevo».',
    captura: {
      src: pasoCargarNuevo,
      alt: 'Captura de la lista de documentos del contrato, con el botón «Cargar nuevo» señalado.',
    },
  },
  {
    texto: () =>
      'Se abre la ventana «Anexar documento». Haga clic en «Buscar documento», arriba a la izquierda, y elija el PDF que descargó de SICOT.',
    captura: {
      src: pasoBuscarDocumento,
      alt: 'Captura de la ventana «Anexar documento», con el botón «Buscar documento».',
    },
  },
  {
    texto: () =>
      'El archivo aparece en la tabla como «Pendiente anexar». Haga clic en «Anexar», a la derecha, junto a «Cerrar».',
    captura: {
      src: pasoAnexar,
      alt: 'Captura de la ventana «Anexar documento» con un archivo ya elegido, con el botón «Anexar» señalado.',
    },
  },
]

/** Los ocho pasos de Alex para cargar en el SECOP II, junto al botón «Descargar» de Documentos. */
export default function CargaEnSecop({ numeroContrato }: { numeroContrato: string | null | undefined }) {
  return (
    <GuiaEnSecop
      titulo={TITULO_CARGA_EN_SECOP}
      numeroContrato={numeroContrato}
      pasos={PASOS}
      intro="Descargue aquí el documento firmado con «Descargar» y cárguelo en el SECOP II con su usuario. Cada paso trae la captura de pantalla de dónde hacer clic; toque la captura para verla más grande."
      nota="SICOT no carga nada en el SECOP: lo hace usted con su usuario. Capturas de pantalla: Alex Zapata."
      margenInferior={24}
    />
  )
}

/**
 * Cómo llegar al contrato dentro del SECOP II: los cuatro primeros pasos de
 * Alex. Reemplaza el enlace «Abrir el proceso en el SECOP II» (21-12-2026):
 * ese enlace llevaba al aviso público del proceso de selección, que es de
 * meses antes y no es el contrato, y el supervisor no hace nada ahí. Con su
 * usuario, en cambio, llega al contrato mismo.
 */
export function ComoAbrirElContratoEnSecop({
  numeroContrato,
  despues,
}: {
  numeroContrato: string | null | undefined
  /** Lo que se hace ya dentro del contrato, si el sitio donde se muestra lo necesita. */
  despues?: string
}) {
  return (
    <GuiaEnSecop
      titulo={TITULO_ABRIR_EN_SECOP}
      numeroContrato={numeroContrato}
      pasos={PASOS.slice(0, 4)}
      intro="Entre con su usuario y busque el contrato por su número. Cada paso trae la captura de pantalla de dónde hacer clic; toque la captura para verla más grande."
      nota={despues}
      margenInferior={0}
    />
  )
}

function GuiaEnSecop({
  titulo,
  numeroContrato,
  pasos,
  intro,
  nota,
  margenInferior,
}: {
  titulo: string
  numeroContrato: string | null | undefined
  pasos: Paso[]
  intro: string
  nota?: string
  margenInferior: number
}) {
  const [abierto, setAbierto] = useState(false)
  const [ampliada, setAmpliada] = useState<Captura | null>(null)
  const idPasos = useId()
  const numero = numeroContrato?.trim() ?? ''

  const paso: React.CSSProperties = { marginBottom: 14, lineHeight: 1.5 }

  return (
    <div className="card" style={{ padding: '12px 15px', marginBottom: margenInferior }}>
      <button
        type="button"
        aria-expanded={abierto}
        aria-controls={idPasos}
        onClick={() => setAbierto((a) => !a)}
        style={{
          background: 'transparent',
          border: 'none',
          padding: 0,
          cursor: 'pointer',
          fontFamily: 'var(--font-ui)',
          fontSize: 13,
          fontWeight: 600,
          color: 'var(--text-primary)',
          textAlign: 'left',
        }}
      >
        {abierto ? '▾' : '▸'} {titulo}
      </button>
      {abierto && (
        <div id={idPasos} style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 10 }}>
          <p style={{ margin: '0 0 8px' }}>{intro}</p>
          {/* listStyle explícito: el reset de Tailwind le quita los números a
              toda <ol>, y sin ellos se pierde el orden que dio Alex. */}
          <ol style={{ margin: 0, paddingLeft: 22, listStyle: 'decimal' }}>
            {pasos.map((p, i) => (
              <li key={p.captura.src} style={i === pasos.length - 1 ? { ...paso, marginBottom: 0 } : paso}>
                {p.texto(numero)}
                <Miniatura {...p.captura} onAmpliar={setAmpliada} />
              </li>
            ))}
          </ol>
          {nota && <p style={{ margin: '8px 0 0', color: 'var(--text-muted)', fontSize: 11.5 }}>{nota}</p>}
        </div>
      )}
      {ampliada && (
        <Modal title={ampliada.alt} onClose={() => setAmpliada(null)} width={820}>
          <img src={ampliada.src} alt={ampliada.alt} style={{ width: '100%', borderRadius: 8, display: 'block' }} />
        </Modal>
      )}
    </div>
  )
}

/** La captura de un paso, pequeña entre el texto; un toque la abre de tamaño completo en {@link Modal}. */
function Miniatura({ src, alt, onAmpliar }: Captura & { onAmpliar: (captura: Captura) => void }) {
  return (
    <button
      type="button"
      onClick={() => onAmpliar({ src, alt })}
      style={{
        display: 'block',
        marginTop: 6,
        padding: 0,
        border: '1px solid var(--border-soft)',
        borderRadius: 6,
        background: 'transparent',
        cursor: 'zoom-in',
        lineHeight: 0,
        maxWidth: 360,
      }}
    >
      <img src={src} alt={alt} style={{ width: '100%', display: 'block', borderRadius: 5 }} />
    </button>
  )
}
