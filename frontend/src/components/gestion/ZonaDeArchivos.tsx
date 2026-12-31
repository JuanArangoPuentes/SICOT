// La zona donde Gestión elige o suelta los documentos del contrato.

import { useEffect, useRef, useState } from 'react'
import { IconFileText } from '@/components/icons'
import { MAXIMO_DE_ARCHIVOS } from './archivosDeLaCarga'

export default function ZonaDeArchivos({ onElegidos }: { onElegidos: (archivos: File[]) => void }) {
  const campo = useRef<HTMLInputElement>(null)
  const [encima, setEncima] = useState(false)

  // Un archivo soltado un poco por fuera lo abriría el navegador en lugar de
  // SICOT, y se perdería la pantalla.
  useEffect(() => {
    const ignorar = (e: DragEvent) => e.preventDefault()
    window.addEventListener('dragover', ignorar)
    window.addEventListener('drop', ignorar)
    return () => {
      window.removeEventListener('dragover', ignorar)
      window.removeEventListener('drop', ignorar)
    }
  }, [])

  return (
    <>
      <input
        ref={campo}
        type="file"
        aria-label="Documentos del contrato"
        accept=".pdf,.docx"
        multiple
        style={{ display: 'none' }}
        onChange={(e) => {
          const elegidos = Array.from(e.target.files ?? [])
          e.target.value = ''
          if (elegidos.length > 0) onElegidos(elegidos)
        }}
      />
      {/* Un <button>, por la regla de la ADR-021: abre el selector de archivos, y
          como <div> no había forma de cargar un documento sin ratón. Hasta el
          31-12-2026 se veía como zona de arrastre y no lo era: soltar un
          archivo encima lo abría en el navegador y se perdía la pantalla. */}
      <button
        type="button"
        onClick={() => campo.current?.click()}
        onDragOver={(e) => {
          e.preventDefault()
          setEncima(true)
        }}
        onDragLeave={() => setEncima(false)}
        onDrop={(e) => {
          e.preventDefault()
          setEncima(false)
          const soltados = Array.from(e.dataTransfer.files)
          if (soltados.length > 0) onElegidos(soltados)
        }}
        style={{
          display: 'block',
          width: '100%',
          background: encima ? 'var(--accent-soft)' : 'none',
          font: 'inherit',
          color: 'inherit',
          border: `2px dashed ${encima ? 'var(--accent)' : 'var(--border)'}`,
          borderRadius: 10,
          padding: '34px 20px',
          textAlign: 'center',
          cursor: 'pointer',
          transition: 'border-color 0.15s',
        }}
      >
        <IconFileText size={34} style={{ color: 'var(--text-muted)', margin: '0 auto 12px' }} />
        {/* <span> y no <p>: dentro de un botón, un párrafo deja el HTML
            inválido. `display: block` le da el mismo comportamiento. */}
        <span style={{ display: 'block', color: 'var(--text-primary)', fontSize: 14, fontWeight: 600 }}>
          {encima ? 'Suelte aquí los documentos' : 'Elija los documentos o arrástrelos aquí'}
        </span>
        <span style={{ display: 'block', fontSize: 12, color: 'var(--text-secondary)', marginTop: 4 }}>
          PDF o Word (.docx) — hasta {MAXIMO_DE_ARCHIVOS} archivos y 20 MB entre todos
        </span>
      </button>
    </>
  )
}
