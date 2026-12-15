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

type Captura = { src: string; alt: string }

export default function CargaEnSecop({ numeroContrato }: { numeroContrato: string | null | undefined }) {
  const [abierto, setAbierto] = useState(false)
  const [ampliada, setAmpliada] = useState<Captura | null>(null)
  const idPasos = useId()
  const numero = numeroContrato?.trim() ?? ''

  const paso: React.CSSProperties = { marginBottom: 14, lineHeight: 1.5 }

  return (
    <div className="card" style={{ padding: '12px 15px', marginBottom: 24 }}>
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
        {abierto ? '▾' : '▸'} {TITULO_CARGA_EN_SECOP}
      </button>
      {abierto && (
        <div id={idPasos} style={{ fontSize: 12.5, color: 'var(--text-secondary)', marginTop: 10 }}>
          <p style={{ margin: '0 0 8px' }}>
            Descargue aquí el documento firmado con «Descargar» y cárguelo en el SECOP II con su usuario. Cada paso trae
            la captura de pantalla de dónde hacer clic; toque la captura para verla más grande.
          </p>
          {/* listStyle explícito: el reset de Tailwind le quita los números a
              toda <ol>, y sin ellos se pierde el orden que dio Alex. */}
          <ol style={{ margin: 0, paddingLeft: 22, listStyle: 'decimal' }}>
            <li style={paso}>
              Entre al SECOP II con su usuario y contraseña.{' '}
              <EnlaceExterno href={INGRESO_SECOP}>Ingresar al SECOP II</EnlaceExterno>
              <Miniatura
                src={pasoEntrar}
                alt="Captura de la página de ingreso del SECOP II, con los campos de usuario y contraseña."
                onAmpliar={setAmpliada}
              />
            </li>
            <li style={paso}>
              Haga clic en «Contratos».
              <Miniatura
                src={pasoContratos}
                alt="Captura del menú de arriba del SECOP II, con una flecha señalando «Contratos»."
                onAmpliar={setAmpliada}
              />
            </li>
            <li style={paso}>
              {numero ? (
                <span style={{ display: 'inline-flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  <span>
                    Escriba en la caja de búsqueda el número del contrato,{' '}
                    <strong style={{ fontFamily: 'var(--font-mono)', color: 'var(--text-primary)' }}>{numero}</strong>.
                  </span>
                  <BotonCopiar texto={numero} etiqueta="Copiar el número" />
                </span>
              ) : (
                'Escriba en la caja de búsqueda el número del contrato.'
              )}
              <Miniatura
                src={pasoBuscar}
                alt="Captura de la caja «Buscar contrato», con una flecha señalando dónde escribir el número."
                onAmpliar={setAmpliada}
              />
            </li>
            <li style={paso}>
              Haga clic en «Detalle».
              <Miniatura
                src={pasoDetalle}
                alt="Captura de la fila del contrato en los resultados, con el botón «Detalle» señalado."
                onAmpliar={setAmpliada}
              />
            </li>
            <li style={paso}>
              Haga clic en «Ejecución del contrato».
              <Miniatura
                src={pasoEjecucion}
                alt="Captura del menú lateral del contrato, con «Ejecución del Contrato» señalado."
                onAmpliar={setAmpliada}
              />
            </li>
            <li style={paso}>
              Haga clic en «Cargar nuevo».
              <Miniatura
                src={pasoCargarNuevo}
                alt="Captura de la lista de documentos del contrato, con el botón «Cargar nuevo» señalado."
                onAmpliar={setAmpliada}
              />
            </li>
            <li style={paso}>
              Haga clic en «Buscar documento» y elija el PDF que descargó.
              <Miniatura
                src={pasoBuscarDocumento}
                alt="Captura de la ventana «Anexar documento», con el botón «Buscar documento»."
                onAmpliar={setAmpliada}
              />
            </li>
            <li style={{ ...paso, marginBottom: 0 }}>
              Haga clic en «Anexar».
              <Miniatura
                src={pasoAnexar}
                alt="Captura de la ventana «Anexar documento» con un archivo ya elegido, con el botón «Anexar» señalado."
                onAmpliar={setAmpliada}
              />
            </li>
          </ol>
          <p style={{ margin: '8px 0 0', color: 'var(--text-muted)', fontSize: 11.5 }}>
            SICOT no carga nada en el SECOP: lo hace usted con su usuario. Capturas de pantalla: Alex Zapata.
          </p>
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
