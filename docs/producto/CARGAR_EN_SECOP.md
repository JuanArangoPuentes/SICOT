# Cargar un documento en el SECOP II — material de Alex Zapata

Alex Zapata, supervisor del contrato del caso (ver
[LISTA_CHEQUEO_ALEX.md](LISTA_CHEQUEO_ALEX.md)), documentó el 01-12-2026 cómo se
carga un documento en el SECOP II, en un documento de Google con capturas de
pantalla. Este archivo es la copia versionada del texto, para que `git diff`
muestre si cambia, y dice qué hizo SICOT con él.

## Dónde vive el material

| Archivo | Id | Fecha | Qué es |
|---|---|---|---|
| `SICOT` (documento de Google) | `1N6lBAreUz8jZJbuyOCZQcjxtPeaCpnIqL7FgpDK70y4` | Creado el 01-12-2026 a las 09:36, editado a las 09:52 (hora del Centro) | Los pasos, con una captura de pantalla entre cada uno |

> **Lo que no se revisó.** El documento pesa 1,2 MB por las capturas. El
> conector de Google Drive devuelve solo el texto, así que lo de abajo sale del
> texto y no de las imágenes. Si alguna captura muestra algo que el texto no
> dice (un campo que llenar al «Cargar nuevo», un tipo de documento que
> elegir), falta aquí.

## El procedimiento, tal como lo escribió

1. Para subir documentos al SICOTT ir al sitio oficial y loguearse con su
   usuario y contraseña
2. Hacer click en contratos
3. Escribir el número del contrato en la caja de búsqueda
4. Hacer click en Detalle
5. Hacer click en ejecución del contrato
6. Hacer click en cargar nuevo
7. Click en Buscar documento
8. Click en Anexar

Dos notas de lectura:

- **«SICOTT» es el SECOP II.** Contratos, Detalle, Ejecución del contrato,
  Cargar nuevo y Anexar son pantallas y botones del SECOP II; SICOT no tiene
  ninguno. Quien compartió el documento lo presentó como «el proceso exacto del
  secop».
- **La numeración del original salta** (1, 1, 1, 1, 2, 6, 7, 8) por cómo Google
  Docs reinicia las listas entre las capturas. El orden es el de arriba.

## Las capturas de pantalla ya están en SICOT (15-12-2026)

El conector de Google Drive solo trae el texto del documento, pero las
capturas sí se pudieron sacar exportando el documento a `.docx` y leyendo las
imágenes de dentro (`word/media/`). Son las ocho, con las flechas y los
recuadros rojos que puso Alex, cada una junto al paso que ilustra; viven en
`frontend/src/assets/secop/` y las usa
[`CargaEnSecop.tsx`](../../frontend/src/components/supervisor/CargaEnSecop.tsx).
Un toque sobre la miniatura la abre de tamaño completo.

Las capturas traen datos reales de un contrato (número, proveedor, valor) y
una de ellas, la del ingreso, parece traer también el usuario de Alex ya
escrito en el campo (la contraseña sale oculta). SECOP II publica los datos
de contratación pública, así que no son secretos; se dejaron tal cual se
decidió.

## Qué hizo SICOT con él (02-12-2026)

SICOT no carga nada en el SECOP II. La carga va con el usuario y la contraseña
del supervisor, que SICOT no guarda, y el sitio no deja que lo maneje un
programa: el 02-12-2026 la página de ingreso respondió **403** también a un
Chromium sin ventana, como ya pasaba con las descargas del expediente
([PROCESO_REAL_EN_SICOT.md](PROCESO_REAL_EN_SICOT.md), paso 4). Lo que hace es
poner los pasos donde el supervisor los necesita:

- **En Documentos**, junto al botón «Descargar» de lo firmado: «Cómo cargar un
  documento firmado en el SECOP II», plegado hasta que se abre. Trae los ocho
  pasos, cada uno con su captura de pantalla (toque para verla más grande), el
  **número del contrato** con un botón para copiarlo en la búsqueda del paso
  3, y el enlace de ingreso al SECOP II, que es el que publica Colombia Compra
  en «Ingrese al SECOP II»
  (`https://community.secop.gov.co/STS/Users/Login/Index?SkinName=CCE`). En la
  aplicación de escritorio y en Android el enlace solo se copia, porque ahí
  SICOT no abre páginas externas (`enlacesExternos.tsx`).
  (`frontend/src/components/supervisor/CargaEnSecop.tsx`)
- **Al firmar un documento**, el Copiloto ya no termina en «Lo encuentra en
  Documentos»: dice que se descarga ahí y se carga en el SECOP II, en
  «Ejecución del contrato», y dónde están los pasos.
- **En la guía de los sub-pasos que firman** (3.4, 4.3, 5.3 y 6.3), la del
  tutorial y la del Copiloto dicen lo mismo: «Ya firmado, descárguelo en
  Documentos y cárguelo en el SECOP II, en «Ejecución del contrato»: los pasos
  están en Documentos».
- **En el chat**, «¿cómo subo el informe al SECOP?» se contesta al instante y
  sin modelo con los ocho pasos y el número del contrato
  (`backend/src/main/java/co/sena/sicot/ia/CargaEnSecop.java`). Hasta hoy estas
  preguntas caían en otro atajo, que contestaba otra cosa con aplomo:

  | Pregunta | Lo que contestaba |
  |---|---|
  | «¿Cómo subo el Informe de Supervisión al SECOP?» | Que las cantidades y especificaciones se verifican en el SECOP II (el 2.3) |
  | «¿Dónde anexo el informe final en el SECOP II?» | Lo mismo, el 2.3 |
  | «sube el acta de recibo al SECOP» | Que cargue el Acta de Inicio firmada en el 2.1 |
  | «carga el documento en el secop» | «En SICOT se cargan el Acta de Inicio firmada y las fotos» |

  Un caso con problema —«¿qué hago si el SECOP no me deja anexar?»— sigue
  yendo al modelo, que ahora tiene los mismos pasos en una línea del prompt.

## Preguntas para Alex

1. **Qué documentos se cargan y quién los carga.** SICOT asume que el
   supervisor carga los cuatro que firma en SICOT (Informe de Supervisión, Acta
   de Recibo a Satisfacción, Certificación de cumplimiento e Informe Final). ¿Es
   así? ¿Y el Acta de Inicio firmada: la carga él o Contratación?
2. **Qué pide «Cargar nuevo».** Si las capturas muestran un tipo de documento,
   una descripción o una fecha que llenar, SICOT puede proponerlos con los datos
   del documento firmado.
3. **Cuándo.** ¿En cuanto se firma, o junto con el trámite del pago?
4. **Si SICOT debe pedir la evidencia de la carga**, como el 2.1 pide la del
   envío del acta. Hoy nada en SICOT espera a que el documento esté en el
   SECOP: el sub-paso se cierra al firmar.
