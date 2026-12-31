// «Instalar SICOT en este equipo»: los pasos para dejarlo como una aplicación
// más, con su icono y sin la barra del navegador.
//
// Un iPhone, un Mac o un Linux no tienen un botón de instalar que la página
// pueda pulsar por la persona: está en un menú del navegador que casi nadie
// conoce, y cambia según el sistema. Por eso se muestran primero los pasos del
// equipo en que se está.

import { enAndroid, enIphoneOIpad } from '@/services/entorno'
import { PAGINA_DE_DESCARGAS } from '@/services/autoactualizacion'
import { EnlaceExterno } from './supervisor/enlacesExternos'

type Sistema = 'iphone' | 'android' | 'mac' | 'windows' | 'linux'

const GUIA: Record<Sistema, { nombre: string; pasos: string[]; instalador?: string }> = {
  iphone: {
    nombre: 'iPhone o iPad',
    pasos: [
      'Abra esta página en Safari.',
      'Toque el botón Compartir: un cuadrado con una flecha hacia arriba.',
      'Elija «Añadir a pantalla de inicio» y toque «Añadir».',
    ],
  },
  android: {
    nombre: 'Teléfono o tableta Android',
    pasos: [
      'Abra esta página en Chrome.',
      'Toque el menú de los tres puntos, arriba a la derecha.',
      'Elija «Instalar aplicación» o «Añadir a pantalla de inicio».',
    ],
    instalador: 'También puede descargar el instalador para Android (el archivo que termina en .apk):',
  },
  mac: {
    nombre: 'Mac',
    pasos: [
      'Abra esta página en Safari.',
      'En el menú de arriba, abra «Archivo» y elija «Añadir al Dock».',
      'Si usa Chrome o Edge, pulse el icono de instalar que aparece al final de la barra de direcciones.',
    ],
  },
  windows: {
    nombre: 'Windows',
    pasos: [
      'Abra esta página en Edge o en Chrome.',
      'Pulse el icono de instalar que aparece al final de la barra de direcciones.',
      'Pulse «Instalar».',
    ],
    instalador: 'También puede descargar el instalador para Windows (el archivo que termina en -setup.exe):',
  },
  linux: {
    nombre: 'Linux',
    pasos: [
      'Abra esta página en Chrome, Chromium o Edge.',
      'Pulse el icono de instalar que aparece al final de la barra de direcciones.',
      'Pulse «Instalar».',
    ],
  },
}

/** El sistema de este equipo. Ante la duda, Windows: es el de los equipos del Centro. */
function esteSistema(): Sistema {
  if (enIphoneOIpad()) return 'iphone'
  if (enAndroid()) return 'android'
  const agente = navigator.userAgent
  if (/macintosh/i.test(agente)) return 'mac'
  if (/linux|cros/i.test(agente)) return 'linux'
  return 'windows'
}

function Pasos({ sistema }: { sistema: Sistema }) {
  const guia = GUIA[sistema]
  return (
    <>
      <ol
        style={{
          margin: '0 0 10px',
          paddingLeft: 22,
          listStyle: 'decimal',
          display: 'grid',
          gap: 8,
          fontSize: 14,
          lineHeight: 1.5,
        }}
      >
        {guia.pasos.map((paso) => (
          <li key={paso}>{paso}</li>
        ))}
      </ol>
      {guia.instalador && (
        <p style={{ margin: '0 0 10px', fontSize: 13, lineHeight: 1.5, color: 'var(--text-secondary)' }}>
          {guia.instalador} <EnlaceExterno href={PAGINA_DE_DESCARGAS}>página de versiones de SICOT</EnlaceExterno>
        </p>
      )}
    </>
  )
}

export default function InstalarSicot() {
  const actual = esteSistema()
  const otros = (Object.keys(GUIA) as Sistema[]).filter((s) => s !== actual)
  return (
    <div style={{ marginTop: 14 }}>
      <p style={{ margin: '0 0 14px', fontSize: 14, lineHeight: 1.55 }}>
        SICOT queda con su icono, como cualquier otra aplicación, y se abre sin la barra del navegador. Necesita
        conexión para abrirse.
      </p>
      <h3 style={{ margin: '0 0 10px', fontSize: 15 }}>En este equipo ({GUIA[actual].nombre})</h3>
      <Pasos sistema={actual} />
      <details style={{ marginTop: 16, borderTop: '1px solid var(--border)', paddingTop: 12 }}>
        <summary style={{ cursor: 'pointer', fontSize: 14, padding: '10px 0' }}>En otro equipo</summary>
        {otros.map((s) => (
          <section key={s} style={{ marginTop: 14 }}>
            <h3 style={{ margin: '0 0 8px', fontSize: 14 }}>{GUIA[s].nombre}</h3>
            <Pasos sistema={s} />
          </section>
        ))}
      </details>
    </div>
  )
}
