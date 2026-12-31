# Formatos oficiales que genera SICOT

SICOT genera cuatro documentos formales para el supervisor —el Informe de
Supervisión, el Acta de Recibo, la Certificación de cumplimiento y el Informe
Final—. Desde el 28-09-2026 cada uno reproduce el formato oficial del SENA que el
Centro Tecnológico del Mobiliario usa de verdad: mismo encabezado, mismas
tablas, mismos textos fijos, mismo pie con código y versión.

El Acta de Inicio (GCCON-F-018) sigue en el catálogo con su formato, pero desde
el 15-10-2026 SICOT ya no la genera para el supervisor: la elabora Contratación,
llega por correo y el supervisor la carga firmada en el paso 2.1 (proceso real,
`docs/producto/PROCESO_REAL_EN_SICOT.md`). El formato se conserva porque lo usan
las pruebas de fidelidad del PDF y las actas de los **documentos de prueba**
que acompañan cada versión
(`backend/src/test/java/co/sena/sicot/herramientas/GeneradorDeDocumentosDePruebaTest.java`). Este documento dice de dónde sale cada cosa,
para que quien toque `RedactorDeDocumentos`, `PdfInstitucional` o
`PlantillaDocumentoIA` no tenga que volver a medir los originales.

## Fuente de verdad

Los formatos se midieron sobre los archivos de la carpeta «Documentos/SICOT»
del PC de desarrollo (y los `.docx` originales cuando existían):

| Documento en SICOT | Formato | Versión | Archivo de referencia |
|---|---|---|---|
| Acta de Inicio | GCCON-F-018 | V.04 | `2Acta de inicio.docx` / `.pdf` (CO1.PCCNTR.7986334, diligenciado) |
| Informe de Supervisión | GCCON-F-031 | V05 | `GCCON-F-031_Informe_de_supervision_(Unificado_ByS_y_PDS).docx` (plantilla en blanco) |
| Acta de Recibo a Satisfacción | GIL-F-010 | 08 | `GIL-F-010FormatoActaReciboaSatisfacciondeBienes(2).xlsx` (diligenciado) |
| Certificación de cumplimiento | «ESUCON» (sin código) | — | `2. Certificado Formato Supervisor - ESUCON.pdf` y `(1).pdf` (dos contratos) |
| Informe Final de Supervisión | GCCON-F-030 | V05 | `GCCON-F-030 Informe Final CO1.PCCNTR.8426076 del 2025.pdf` (diligenciado) |

Si el Centro publica una versión nueva de un formato, lo que cambia está en un
solo sitio: la entrada de `PlantillaDocumentoIA.CATALOGO` (código, versión,
pie, márgenes, logo) y el método de `RedactorDeDocumentos` que arma su
contenido.

## Lo que comparten los GCCON (F-018, F-030, F-031)

- **Página:** carta, márgenes de Word de 2,5 cm a los lados (70,9 pt) y 3 cm
  arriba (85,05 pt). El logo va en el encabezado de Word a 1,25 cm del borde,
  así que se repite en todas las páginas.
- **Letra:** Calibri en Word. SICOT incrusta **Carlito**, que tiene las mismas
  métricas: cada renglón parte donde partiría en Word. El interlineado es el
  «1,15» de Word: 14,04 pt a 10 pt, 15,44 pt a 11 pt.
- **Clasificación de la información:** siempre «Pública» marcada, porque estos
  documentos se publican en el SECOP II.
- **Tablas:** filetes negros de ½ pt, sin relleno en los datos, encabezados de
  columna en gris #D9D9D9 y negrita.
- **Pie:** solo el número de página a la derecha (sin «Página X de N») y debajo
  el código con su versión, copiado con la puntuación de cada formato:
  «GCCON-F-018 V.04», «GCCON-F-031 V05», «GCCON-F-030 V05».

## Decisiones propias de cada formato

**GCCON-F-018 Acta de Inicio.** El logo está anclado al margen izquierdo en el
`.docx` (no centrado) y se respeta. El valor se escribe como en el acta real,
«DIEZ MILLONES DE PESOS ($10.000.000 COP)», y las fechas en letras («17 de
junio de 2025»). El texto narrativo se copia tal cual, con el «cedula» sin
tilde del formato. Firman dos: supervisor a la izquierda y representante legal
a la derecha. El hueco de firma tiene tres renglones en vez de los dos del
original, para que la firma electrónica estampada se lea.

**GCCON-F-031 Informe de Supervisión.** Desde el 10-12-2026 sigue la versión
**V05** del formato (antes generaba la V04, que el supervisor del Centro
reportó como desactualizada contra un informe real diligenciado,
CO1.PCCNTR.10057820). El formato unifica bienes y servicios con prestación de
servicios personales, y su Generalidad 6 ordena eliminar lo que no
corresponda. SICOT supervisa suministros y compras, así que genera solo el
bloque de **bienes y servicios**: sin portada, sin «Generalidades» y sin la
parte de servicios personales. Las orientaciones en rojo se reemplazan por el
dato o por «[dato pendiente…]». Sin interventoría, que es lo normal en mínima
cuantía, el párrafo de multas omite la referencia a su informe. El numeral 6
es la «CERTIFICACIÓN DE ANTECEDENTES DEL CONTRATISTA» (fiscales, penales,
disciplinarios y de medidas correctivas), como en la V05 real; la V04 traía
ahí una «JUSTIFICACIÓN PARA LA MODIFICACIÓN» que la V05 ya no tiene.

El 31-12-2026 se comparó página por página con ese informe real y quedó así:

- **Apoyo a la supervisión.** Si el contrato lo tiene, firma en el segundo
  recuadro y sale en «Elaboró». En SICOT solo firma el supervisor: el recuadro
  del apoyo va en blanco para su firma.
- **Porcentaje de ejecución.** Se corta en dos decimales, no se redondea: con
  $856,44 de saldo dice 99,99 %, no 100 %.
- **Obligaciones generales.** El formulario propone las 16 usuales de los
  contratos del Centro de 2026, solo su texto. El supervisor las compara con
  las suyas; lo hecho y la evidencia los escribe él.
- **Obligación sin actividad.** Si la actividad dice «No se requirió…» o «No
  aplica…», la evidencia vacía queda en blanco, como en el real. Si hubo
  actividad y falta la evidencia, sigue diciendo «[dato pendiente]».
- **Fotos.** La columna de evidencia lleva fotos ya cargadas en el contrato:
  hasta 2 por fila y 8 por informe. Se reducen al tamaño de la celda y se
  les quita la información oculta, como las coordenadas; el original queda en
  Documentos.
- **Obligaciones ambientales.** El apartado sale solo si el contrato las trae.
- **Varios informes por contrato.** Cada uno se distingue por su número. No se
  puede firmar dos veces el mismo número; el siguiente propone como inicio el
  día después del periodo anterior.

Diferencias que quedan a propósito: SICOT numera los apartados del 1 al 8 (el
real salta del 2 al 3.1 por un descuido), marca «Pública», quita la mención a
la interventoría, escribe la fecha de suscripción en cifras y no deja filas
vacías en las tablas.

**GIL-F-010 Acta de Recibo.** Es una hoja de Excel, no un documento de Word:
se dibuja casilla por casilla (`HojaActaDeRecibo`) con la geometría medida en
la impresión real (Excel la imprime al 55 %). SICOT la dibuja al 60 % y
centrada, con la misma geometría y la letra algo más legible. El texto que no
cabe en su casilla se reduce de letra hasta 4,5 pt antes de salirse. Se
conserva «SATISFACCION» sin tilde, que es texto fijo del formato. El VALOR
TOTAL y la FECHA DE VENCIMIENTO son los actuales: el acta pide las
adiciones y prórrogas (como el GCCON-F-031) y, si hubo, el valor o la fecha
actual; sin esa declaración quedan pendientes, porque el acta no tiene
casilla donde se vea que el valor registrado podría no ser el vigente.

**Certificación de cumplimiento (ESUCON).** No tiene código oficial confirmado
y no se le inventa uno. Usa el logo negro, Arial (**Liberation Sans**) de
12 pt, no tiene pie de página, y el primer numeral va sin número ni «Que»,
como en los dos certificados reales. La tabla de imputación presupuestal se
sale de los márgenes en el original (de −2,4 a 614,4 pt); aquí va centrada de
18 a 594 pt para que no se corte al imprimir.

**GCCON-F-030 Informe Final.** En el ejemplar del que se tomó el modelo, el
número 3 se repite («3. ASPECTOS LEGALES» y «3. OBLIGACIONES DE LA ENTIDAD»).
SICOT numera seguido (3, 4 y 5) sin cambiar ningún título. La tabla de estado
financiero conserva su ancho total, pero la columna VALOR es un poco más ancha
para que «$20.000.000,00» en negrita quepa en un renglón. El apartado
«CONCLUSIÓN» que SICOT inventaba antes no existe en el formato y se quitó.

## Tablas que se llenan fila por fila

Desde el 30-09-2026 las tablas del Informe de Supervisión y del Informe Final
se llenan con una fila por obligación, amparo u orden de pago, como en el
Informe Final real CO1.PCCNTR.8426076 (15 obligaciones generales, 16
específicas, 3 de SST, 3 ambientales, 3 amparos y 2 órdenes de pago). Antes
cada una tenía una sola fila «[dato pendiente]» y el documento no se podía
presentar tal como salía. Qué tablas pide cada formato está en
`PlantillaDocumentoIA` (`tablas`) y lo publica `GET /api/ia/plantillas`.

- **GCCON-F-031:** obligaciones generales y específicas (obligación,
  actividades realizadas, producto o evidencia; a diferencia del F-030 aquí no
  hay «¿CUMPLIÓ?», porque el informe periódico relata lo hecho, no certifica
  el cierre), SIGA de SST y ambiental con el mismo formato de fila, y amparos
  de la garantía única.
- **GCCON-F-030:** obligaciones generales (con «¿CUMPLIÓ?» en mayúsculas, como
  el real), obligaciones específicas a continuación con su propio encabezado,
  SIGA de SST y ambiental, amparos y órdenes de pago. En «¿CUMPLIÓ?» la
  respuesta va en mayúsculas y negrita («SI CUMPLIO») y lo que el supervisor
  escriba después queda como lo escribió, igual que en el real. Las órdenes de
  pago tienen que sumar el valor total pagado: si todas se leen como cifras y
  no suman, la generación se rechaza antes de llamar al modelo, porque el
  documento se contradiría. Por lo mismo, con el objeto cumplido «a
  satisfacción» ninguna obligación general puede decir NO o PARCIALMENTE.
  El 2.5 (pagos de seguridad social) tiene su propio dato: sin él queda
  pendiente, y la frase del real («cumplió a cabalidad con el objeto y las
  obligaciones contractuales») solo va si el supervisor declaró los pagos y
  el objeto cumplido (auditoría del 02-10-2026).
- **Amparos:** si el supervisor los da, van solo los de su póliza, con la
  fecha y el valor en el formato de la tabla («$ 4.000.000,00»). Si no, la
  lista fija del formato con «[dato pendiente: vigencia y valor]»; antes esas
  celdas salían en blanco, y un documento firmado con huecos no dice que
  falte nada. Si la aseguradora es «No aplica», dicen «No aplica».
- Una celda vacía en una fila con datos sale «[dato pendiente]». Los saltos de
  línea que separan viñetas se respetan; los cortes de renglón de un texto
  copiado de un PDF (un salto seguido de minúscula) se unen. El número con
  que la obligación viene en el contrato («3. Entregar…») se quita, porque la
  tabla ya numera sus filas.
- El texto de cada obligación es del contrato: el panel lo ofrece ya escrito
  en el siguiente documento de ese contrato, también en otro equipo (desde el
  31-12-2026 lo guarda el servidor, en `datos_de_documentos`). Lo hecho en el
  periodo y su evidencia no: ofrecer la evidencia del mes pasado invita a
  firmarla como si fuera de este. Las cédulas y los datos de la cuenta
  bancaria no se guardan.

## Lo que SICOT añade, y lo dice

- Una línea pequeña y gris al pie, «Generado en SICOT el dd/mm/aaaa». Si el
  Copiloto redactó las observaciones, también lo dice.
- Los datos que el contrato no tiene (factura, póliza, cédulas…) se piden al
  supervisor antes de generar (`GET /api/ia/plantillas` dice cuáles pide cada
  formato). Los que deje vacíos salen como «[dato pendiente: …]» en **rojo**,
  que es la convención de los propios formatos para lo que falta diligenciar
  (GCCON-F-031, Generalidad 9).
- Un **borrador en Word** de los documentos GCCON y de la Certificación
  (`WordInstitucional`), con los mismos bloques del PDF, para corregirlo con el
  apoyo antes de firmar. No se guarda en el contrato y su pie dice «BORRADOR SIN
  FIRMA Y SIN VALIDEZ»: el oficial es el PDF firmado. La GIL-F-010 no lo tiene,
  porque es una hoja de cálculo.
- Al firmar, un recuadro con «Firmado electrónicamente en SICOT», el nombre,
  el código de la firma y la fecha y hora, en el hueco de firma que el PDF
  reservó (propiedad `SICOT-AnclaFirma`). La huella SHA-256 se calcula después
  de estampar, así que la verificación de integridad sigue valiendo.

## Recursos

Logos y fuentes están en `backend/src/main/resources/documentos/` con su
procedencia en `LEEME.md`. Las fuentes son libres (SIL OFL 1.1), sin costo
de licencia.
