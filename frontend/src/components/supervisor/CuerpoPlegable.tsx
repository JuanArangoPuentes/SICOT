// Lo que se pliega sin perderse.
//
// Se monta la primera vez que se abre y, desde entonces, cerrarlo solo lo
// oculta. El recorrido del contrato abre un sub-paso a la vez: si al pasar del
// 2.2 al 2.3 —para mirar en el SECOP el correo que se está escribiendo en el
// 2.2— el formulario se desmontara, lo escrito se perdería sin aviso.
//
// No se monta desde el principio porque varios cuerpos consultan algo al
// abrirse (los datos del SECOP II del 2.3): montar los 21 serían 21 consultas
// para ver uno.

import { useState, type ReactNode } from 'react'

export default function CuerpoPlegable({
  id,
  abierto,
  className,
  children,
}: {
  /** El que nombra `aria-controls` en el botón que lo abre. */
  id: string
  abierto: boolean
  className?: string
  children: ReactNode
}) {
  const [yaSeAbrio, setYaSeAbrio] = useState(abierto)
  if (abierto && !yaSeAbrio) setYaSeAbrio(true)
  return (
    <div id={id} className={className} hidden={!abierto}>
      {(abierto || yaSeAbrio) && children}
    </div>
  )
}
