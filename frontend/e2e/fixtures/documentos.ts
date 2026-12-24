/**
 * Un PDF real de una página, armado aquí mismo.
 *
 * No sirve un `%PDF` suelto: el backend abre cada PDF que le llega y rechaza
 * el que no tiene páginas («El PDF cargado no tiene ninguna página»), que es
 * justo lo que debe hacer con un archivo dañado. Tampoco hace falta un archivo
 * en el repositorio: cinco objetos y su tabla de posiciones bastan, y así se ve
 * qué contiene.
 */
export function pdfDeUnaPagina(texto: string): Buffer {
  const contenido = `BT /F1 12 Tf 72 720 Td (${texto.replace(/[()\\]/g, '')}) Tj ET`
  const objetos = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${Buffer.byteLength(contenido, 'latin1')} >>\nstream\n${contenido}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ]
  let pdf = '%PDF-1.4\n'
  const posiciones: number[] = []
  objetos.forEach((objeto, i) => {
    posiciones.push(Buffer.byteLength(pdf, 'latin1'))
    pdf += `${i + 1} 0 obj\n${objeto}\nendobj\n`
  })
  const inicioDeLaTabla = Buffer.byteLength(pdf, 'latin1')
  pdf += `xref\n0 ${objetos.length + 1}\n0000000000 65535 f \n`
  pdf += posiciones.map((p) => `${String(p).padStart(10, '0')} 00000 n \n`).join('')
  pdf += `trailer\n<< /Size ${objetos.length + 1} /Root 1 0 R >>\nstartxref\n${inicioDeLaTabla}\n%%EOF\n`
  return Buffer.from(pdf, 'latin1')
}
