// Cómo se carga en el SECOP II un documento firmado en SICOT.
//
// Los pasos son los que documentó el supervisor Alex Zapata el 01-12-2026, con
// capturas de pantalla (docs/producto/CARGAR_EN_SECOP.md). SICOT no carga nada
// en el SECOP —el sitio no se deja manejar por un programa (reCAPTCHA y 403) y
// la carga va con el usuario del supervisor—, así que lo que aporta es tenerlos
// a mano junto al botón «Descargar», con el número del contrato listo para
// copiar en la búsqueda del paso 3.
//
// El Copiloto da los mismos pasos (backend: ia/CargaEnSecop.java). Si uno
// cambia, el otro también, o el chat y esta pantalla dirán dos cosas.

import { useId, useState } from 'react'
import { BotonCopiar, EnlaceExterno } from './enlacesExternos'

/** La página de ingreso al SECOP II, la que enlaza Colombia Compra en «Ingrese al SECOP II». */
export const INGRESO_SECOP = 'https://community.secop.gov.co/STS/Users/Login/Index?SkinName=CCE'

export const TITULO_CARGA_EN_SECOP = 'Cómo cargar un documento firmado en el SECOP II'

export default function CargaEnSecop({ numeroContrato }: { numeroContrato: string | null | undefined }) {
  const [abierto, setAbierto] = useState(false)
  const idPasos = useId()
  const numero = numeroContrato?.trim() ?? ''

  const paso: React.CSSProperties = { marginBottom: 6, lineHeight: 1.5 }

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
            Descargue aquí el documento firmado con «Descargar» y cárguelo en el SECOP II con su usuario:
          </p>
          {/* listStyle explícito: el reset de Tailwind le quita los números a
              toda <ol>, y sin ellos se pierde el orden que dio Alex. */}
          <ol style={{ margin: 0, paddingLeft: 22, listStyle: 'decimal' }}>
            <li style={paso}>
              Entre al SECOP II con su usuario y contraseña.{' '}
              <EnlaceExterno href={INGRESO_SECOP}>Ingresar al SECOP II</EnlaceExterno>
            </li>
            <li style={paso}>Haga clic en «Contratos».</li>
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
            </li>
            <li style={paso}>Haga clic en «Detalle».</li>
            <li style={paso}>Haga clic en «Ejecución del contrato».</li>
            <li style={paso}>Haga clic en «Cargar nuevo».</li>
            <li style={paso}>Haga clic en «Buscar documento» y elija el PDF que descargó.</li>
            <li style={paso}>Haga clic en «Anexar».</li>
          </ol>
          <p style={{ margin: '8px 0 0', color: 'var(--text-muted)', fontSize: 11.5 }}>
            SICOT no carga nada en el SECOP: lo hace usted con su usuario.
          </p>
        </div>
      )}
    </div>
  )
}
