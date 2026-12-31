# SICOT — Manual de usuario

**Sistema de supervisión de contratos del SENA — Centro Tecnológico del Mobiliario**

Al día con SICOT tal como queda para la entrega del MVP (enero de 2027),
revisado el 24-12-2026. Incluye lo que cambió después de la 1.1.1.

Este manual explica cómo se usa SICOT, rol por rol, con los nombres que usted
verá en pantalla. Lo que el sistema todavía no hace se dice aquí tal cual, para
que nadie lo busque en vano. Las palabras del proceso (GCCON-F-031, CRP,
sub-paso, cola de cambios…) se explican en el [Glosario](./GLOSARIO.md).

---

## 1. Para qué sirve SICOT

SICOT acompaña la supervisión de un contrato desde que se designa al supervisor
hasta que se archiva el expediente. No reemplaza al SECOP II: lo complementa.

- **Pone el proceso en pantalla.** Cada contrato tiene **6 etapas y 21
  sub-pasos**, los del procedimiento GCCON-P-010 y del proceso real del Centro.
  El supervisor ve en qué punto va y qué le toca ahora.
- **Arma los documentos formales** (Informe de Supervisión, Acta de Recibo a
  Satisfacción, Certificación de cumplimiento e Informe Final) con los datos ya
  registrados, para que el supervisor los revise y los firme en vez de
  redactarlos desde cero.
- **Avisa solo** cuando un plazo se acerca, cuando el cronograma se atrasa o
  cuando llega una fecha de entrega acordada.
- **Lee documentos con un asistente de IA** que corre en el servidor del Centro.
  Lo que la IA lee o redacta es siempre una **propuesta** que una persona revisa
  y confirma: la IA no firma, no cierra sub-pasos y no decide.

Hay tres roles y cada cuenta tiene uno:

| Rol | Quién | Qué hace en SICOT |
|---|---|---|
| **GESTION** | Unidad de Gestión Contractual / apoyo a la supervisión | Carga los contratos y designa al supervisor |
| **SUPERVISOR** | El supervisor designado | Recorre los sub-pasos, carga evidencias, genera y firma documentos |
| **ADMINISTRADOR** | Quien supervisa a los supervisores | Sigue el avance de los supervisores y administra cuentas y firmas |

---

## 2. Cómo entrar

### 2.1 Desde dónde

Lo más corto es el navegador: funciona en cualquier computador o teléfono y no
hay que instalar nada. Todas las formas usan el mismo servidor del Centro y la
misma cuenta:

| Dónde | Cómo se abre |
|---|---|
| **Navegador** (cualquier equipo) | Entre a **https://sicot.medialab-sena.com** |
| **iPhone y iPad** | Entre a esa dirección en Safari e instálela (abajo) |
| **Android** | Instale el archivo `.apk`, o instálela desde Chrome |
| **Windows** | Instale `SICOT_<versión>_x64-setup.exe`, o instálela desde Edge o Chrome |
| **Mac** | Instálela desde Safari. Las versiones que lo traigan tienen también un `.dmg` |
| **Linux** | Instálela desde Chrome o Edge. Las versiones que lo traigan tienen también `.AppImage` y `.deb` |

**Instalar SICOT desde el navegador.** Queda con su icono y se abre sin la
barra del navegador. Los pasos del equipo en que está se ven en la pantalla de
acceso, en **Instalar SICOT en este equipo**, o en **Configuración →
Instalar**:

- **iPhone o iPad**: en Safari, botón Compartir → **Añadir a pantalla de
  inicio** → **Añadir**.
- **Mac**: en Safari, menú **Archivo** → **Añadir al Dock**.
- **Windows, Linux o Mac con Chrome o Edge**: icono de instalar al final de la
  barra de direcciones → **Instalar**.
- **Android**: en Chrome, menú de los tres puntos → **Instalar aplicación**.

Instalada así necesita conexión para abrirse. Las aplicaciones de Windows y de
Android sí abren sin red (sección 4.9).

Los instaladores se descargan de la página de versiones publicadas, que es la
misma dirección que le llega en el correo de designación.

**Descargar documentos en un iPhone.** Si al pulsar **Descargar** aparece «El
archivo está listo», toque **Guardar o compartir** y elija **Guardar en
Archivos**, imprimirlo o enviarlo.

### 2.2 La dirección del servidor en la aplicación de escritorio o de Android

Desde la 1.0.0, el instalador y el APK oficiales vienen con la dirección del
servidor del Centro (`https://sicot.medialab-sena.com`): una instalación nueva
entra sin configurar nada. Solo hay que cambiarla si el área de sistemas le da
otra (por ejemplo, para un servidor de pruebas en la red local):

1. En la pantalla **Acceso al sistema**, debajo del botón, aparece
   **Servidor:** seguido de una dirección subrayada. Púlsela.
2. Se abre **Configuración**, en la sección **Servidor**.
3. En **Dirección del servidor** escriba la que le indicó el área de sistemas o
   la que trae su correo de designación (para el Centro:
   `https://sicot.medialab-sena.com`).
4. Pulse **Guardar dirección**. Verá «Guardada. Se usará en la próxima consulta
   al servidor.»

Debajo, **Conectando ahora a…** muestra contra qué servidor está trabajando la
instalación. Si escribe una dirección que empieza por `http://`, la pantalla le
advierte de inmediato que el tráfico no va cifrado (la aplicación oficial de
Android no puede usar esas direcciones). En el navegador web no hace falta este
paso: la página ya sabe a qué servidor hablar.

### 2.3 Iniciar sesión

1. Escriba su **Correo institucional** y su contraseña.
2. Pulse **Ingresar →**.

- Si se equivoca varias veces seguidas, SICOT detiene los intentos un rato y le
  dice cuántos minutos faltan para volver a probar.
- **¿Olvidó su contraseña?** SICOT no tiene restablecimiento por cuenta propia:
  pídale una nueva al Administrador, que se la envía a su correo institucional.
- Las cuentas las crea el Administrador, o Gestión cuando invita a un supervisor
  nuevo: los datos de acceso llegan por correo.
- **La primera vez**, y cada vez que el Administrador le restablezca la
  contraseña,
  la contraseña que recibió es temporal: al entrar con ella se abre **Elija su
  contraseña** y no se puede seguir (ni recargando la página) hasta poner una
  propia de al menos 12 caracteres. Después entra directo a su panel.

### 2.4 Cambiar la contraseña

1. Pulse su nombre, arriba a la derecha (el **menú del usuario**).
2. Elija **Cambiar contraseña**.
3. Escriba la **Contraseña actual**, la **Contraseña nueva (al menos 12
   caracteres)** y **Repita la contraseña nueva**.
4. Pulse **Cambiar contraseña**.

Al cambiarla se cierran las sesiones que tenga abiertas en otros equipos: allí
tendrá que entrar con la nueva. Si entró sin conexión (sección 4.9), la
contraseña no se puede cambiar hasta que vuelva la red.

En el mismo menú está **Cerrar sesión**.

### 2.5 Lo que es igual para todos los roles

- **La barra lateral** (en el teléfono, la fila de abajo) lleva a cada vista.
  **Contraer el menú** la deja solo con íconos.
- **Configuración**, al pie de la barra (en el teléfono, **Ajustes**), tiene
  estas secciones:
  - **Apariencia**: el **tamaño de la letra** (Normal, Grande o Muy grande, que
    amplía toda la pantalla) y los temas de color.
  - **Personalizar**: los colores uno por uno, el tipo y el grosor de la letra.
    **Volver a los valores de fábrica** deshace esos cambios y conserva el
    nombre y el avatar de su Copiloto.
  - **Mi Copiloto IA**: nombre y avatar del asistente, y dónde aparece.
  - **Instalar**: cómo dejar SICOT con su icono (solo en el navegador).
  - **Servidor**: la dirección del servidor (solo en la aplicación instalada).

  Los cambios de apariencia se guardan solos en ese equipo.
- **La aplicación de Windows se actualiza sola** al abrirla: muestra
  «Actualizando SICOT a la versión…» y, al terminar, **Reiniciar ahora**. En
  Android, Mac y Linux la instala usted: SICOT avisa «Hay una versión nueva de
  SICOT» y da el enlace para descargarla e instalarla encima. En el navegador no
  hay nada que actualizar.

---

## 3. GESTION — Cargar contratos y designar al supervisor

Su panel se llama **Contratos** («Carga de fichas, registro y asignación al
supervisor»). La tabla **REGISTRO DE CONTRATOS** muestra cada contrato con su
número, objeto, supervisor, estado, valor, vigencia y las acciones.

### 3.1 Cargar un contrato nuevo a partir de sus documentos

1. Pulse **Cargar nueva ficha** en la barra lateral. Se abre **Cargar nueva
   ficha de contrato**.
2. Oprima el recuadro **Elija los documentos o arrástrelos aquí**, o suelte los
   archivos encima. Acepta **PDF o Word (.docx), hasta 6 archivos y 20 MB entre
   todos**. Si alguno no sirve, SICOT dice cuál y por qué antes de empezar.
3. **Qué cargar.** El **Acta de Inicio** firmada (GCCON-F-018) y, si la tiene,
   la **Designación** (GCCON-F-032). También sirven el contrato y la
   notificación al supervisor. Si todavía no tiene ningún documento, pulse
   **Escribir los datos a mano**.
4. SICOT muestra **Analizando N documentos…** y los segundos que lleva. Casi
   siempre son unos pocos. Si el documento no dice claramente el objeto o el
   tipo de contrato, puede tardar hasta un minuto y medio. **Cancelar** vuelve a
   la elección de archivos.
5. SICOT dice **qué documento es cada archivo**:
   - **✓ Acta de Inicio (GCCON-F-018 V.06)**: lo reconoció y tomó sus datos.
   - **⚠ Parece una factura electrónica…**: no sirve para registrar el
     contrato. Pulse **Elegir otro archivo**.
   - **⚠ No pudimos leerlo porque…**: es una imagen escaneada, tiene contraseña
     o está dañado. SICOT le dice qué hacer y qué datos quedan por escribir.

   Si está bien, pulse **Revisar los datos**.
6. Compare los datos con el documento. Los que llevan **\*** son obligatorios:
   **Número de contrato**, **Objeto** y **Valor**. Cada campo dice de dónde
   salió: **leído del acta**, **del SECOP II**, **no venía en los documentos** o
   **cambiado por usted**.
7. Debajo del formulario está la lista de archivos que se guardarán con el
   contrato. Con **×** quita uno. Si SICOT no pudo leer alguno, dígale en
   **¿Qué documento es?** si es el Acta de Inicio o la Designación: así el
   supervisor la encuentra en su paso.
8. Pulse **Crear el contrato**. Verá **Contrato creado.** y cuántos documentos
   quedaron adjuntos. Si alguno no entró, la ventana lo nombra y ofrece
   **Reintentar**: el contrato sí quedó creado.

Lo que deba saber:

- **Traer los datos del SECOP.** Con el número del contrato escrito, este botón
  llena los campos vacíos con lo que publica el SECOP II. No cambia lo que ya
  estaba escrito, y dice qué llenó y qué no se publica (por ejemplo, la fecha de
  inicio y el registro presupuestal). Es la forma rápida de registrar un
  contrato cuya acta es un escaneo.
- **Si el documento y el SECOP II no coinciden** en el valor, el NIT, la fecha de
  terminación o el tipo, el campo muestra los dos. Queda el del documento
  mientras usted no pulse **Usar el del SECOP II**.
- **La designación no trae valor, plazo ni fechas.** SICOT los busca en el SECOP
  II con el número del contrato.
- **El teléfono del contratista** no viene en ningún documento del contrato:
  SICOT lo toma del registro de proveedores del SECOP II cuando lo encuentra.
- **Un PDF escaneado (una imagen) todavía no se puede leer**, pero sí queda
  guardado con el contrato.
- **De una factura, una póliza o un informe no se toman datos**, aunque los
  cargue junto con el acta.
- **Si el contrato ya está en SICOT**, la ventana lo dice y ofrece agregarle los
  documentos en vez de crearlo dos veces (apartado 3.2).
- **El valor** se puede escribir con puntos o comas de miles y con el signo de
  pesos; debajo del campo se ve en pesos la cifra que SICOT entendió.
- **Una fecha incompleta o que no existe** se dice antes de guardar, junto a su
  campo.
- **Si el servidor rechaza un dato**, el motivo aparece en la ventana y lo
  escrito se conserva.
- **Un toque fuera de la ventana no la cierra**. Se cierra con **×** o con la
  tecla Escape. **Empezar de nuevo con otros archivos** pide confirmación si ya
  escribió algo.

### 3.2 Agregar el acta u otro documento a un contrato que ya existe

Lo habitual es registrar el contrato con la designación y que el acta firmada
llegue días después.

1. En la fila del contrato, pulse **Cargar acta u otro documento** y elija el
   archivo. En un contrato finalizado o cancelado el botón no aparece.
2. SICOT muestra lo que trae el documento:
   - **Datos que el contrato no tenía**: vienen marcados. Desmarque los que no
     quiera guardar.
   - **Datos que no coinciden**: «Hoy: …» y «El acta dice: …». Queda el de hoy
     mientras usted no elija el otro.
3. Pulse **Guardar en el contrato**. Los datos aceptados y el archivo quedan
   guardados. Si no aceptó ningún dato, el botón dice **Guardar solo los
   archivos**.

Si el documento es de otro contrato, SICOT lo dice y no guarda nada. Si no
encuentra el número en el archivo, le pide que lo compruebe usted.

El acta queda como **Acta de Inicio (cargada por Gestión)**. El supervisor la ve
en su paso 2.1 y puede usarla sin volver a subirla.

### 3.3 Designar al supervisor

Si el supervisor nombrado en la designación ya es usuario de SICOT, queda
preseleccionado. Para asignarlo o cambiarlo después:

1. En la fila del contrato, pulse **Asignar supervisor** (o **Cambiar
   supervisor** si ya tenía uno).
2. Elija una de las dos formas:
   - **Uno que ya trabaja en SICOT**: escójalo en la lista **Supervisor** y
     pulse **Guardar**.
   - **Invitar a uno nuevo por su correo**: escriba **Nombre completo**,
     **Correo** y **Teléfono** y pulse **Invitar y asignar**. SICOT le crea la
     cuenta, le envía por correo el usuario y la clave, y le asigna el contrato.
3. Si la designación nombra a alguien que todavía no tiene cuenta, al crear el
   contrato SICOT abre directamente la invitación con su nombre ya escrito.

Al asignar, el paso 1 queda cerrado y el supervisor recibe en su bandeja el aviso
de designación. El mismo aviso sale por correo, con el enlace para descargar
SICOT y la dirección del servidor que debe escribir en Configuración la primera
vez.

**Si el correo no sale** (por ejemplo, porque el servidor de correo no está
disponible), la pantalla lo dice y muestra la clave: **Entréguele usted estos
datos.** La clave no se vuelve a mostrar; si cierra la ventana sin copiarla,
habrá que restablecerla desde Administración. SICOT no envía mensajes de texto
(SMS).

### 3.4 Corregir los datos de un contrato

1. Pulse **Editar** en la fila del contrato. Se abre **Corregir <número>**.
2. Cambie lo necesario y pulse **Guardar los cambios**. **Traer los datos del
   SECOP** también sirve aquí: llena solo lo que esté vacío.

Se guarda exactamente lo que escriba: lo que deje vacío queda vacío y aparecerá
como pendiente en los documentos que se generen. Lo que no toque se conserva
tal cual. El supervisor no se cambia desde esta ventana, y un toque fuera de
ella no la cierra (use **×** o Escape).

### 3.5 Activar un contrato

Un contrato nace en **Borrador**. SICOT lo pasa a **Activo** solo cuando el
supervisor cierra el sub-paso 2.1 (Acta de Inicio firmada y evidencia de que la
devolvió). Si el contrato ya venía en ejecución, actívelo usted: **Activar** en
la fila del contrato y luego **Activar el contrato**.

Importa porque los avisos de vencimiento próximo (por defecto 30, 15 y 7 días
antes del fin), de contrato vencido y de cronograma atrasado solo vigilan los
contratos activos. Volver a borrador no es posible.

---

## 4. SUPERVISOR — Recorrer el contrato

### 4.1 Las vistas del panel

| Vista | Para qué |
|---|---|
| **Bandeja de entrada** | Pendientes y situación actual de su contrato |
| **Contrato** | Recorrido del proceso, ficha completa y Copiloto |
| **Alertas** | Seguimiento en vivo del contrato |
| **Documentos** | Documentos formales del proceso GCCON-P-010 |
| **Registros** | Bitácora de acciones ejecutadas sobre el contrato |

Si tiene varios contratos, elija en cuál trabaja en el selector **Contrato en
supervisión**, arriba. SICOT recuerda su elección. Si todavía no tiene ninguno,
verá **No tiene un contrato asignado** hasta que Gestión le asigne uno.

Si abre el mismo contrato en dos equipos (el teléfono y el computador), o
Gestión cambia algo que usted está mirando, la otra pantalla se pone al día
sola.

### 4.2 La bandeja de entrada

Muestra en qué etapa va su contrato, cuánto avanza y la lista **Alertas y
pendientes**: alertas del contrato, el cronograma del paso en curso, documentos
por firmar y, si le falta, el aviso **Falta su firma electrónica**. Cada
pendiente tiene su acción (**Ir a firmar**, **Abrir sub-paso**…) y las alertas
se descartan con **Marcar como leída**.

La vigencia se cuenta en días del calendario del Centro (hora de Colombia), no
desde la medianoche de otro huso: el día de la fecha de fin la tarjeta dice
**Último día**, y un paso vencido dice «1 día de atraso», «2 días de atraso»…

### 4.3 Las 6 etapas y los 21 sub-pasos

En **Contrato**, la sección **Etapas y sub-pasos** muestra el recorrido.

| Etapa | Sub-pasos |
|---|---|
| **1. INICIO — Designación de la supervisión (GCCON-F-032)** | 1.1 Suscripción y publicación del contrato en SECOP II · 1.2 Designación del supervisor y del apoyo a la supervisión (GCCON-F-032) · 1.3 Registro del contrato en SICOT y aviso al supervisor |
| **2. INICIO — Acta de Inicio y arranque (GCCON-F-018)** | 2.1 Firma y devolución del Acta de Inicio (GCCON-F-018) · 2.2 Aviso a los profesionales SST y ambiental · 2.3 Verificación de especificaciones en SECOP II · 2.4 Contacto con el contratista y acuerdo de entregas |
| **3. INSPECCIÓN — Monitoreo y Ejecución** | 3.1 Verificación física de la entrega en bodega · 3.2 Carga de evidencia fotográfica georreferenciada · 3.3 Comparación cantidad/calidad vs. ficha técnica · 3.4 Firma del Informe de Supervisión (GCCON-F-031) |
| **4. RECEPCIÓN — Acta de Recibo a Satisfacción** | 4.1 Verificación de aportes a seguridad social (PILA) · 4.2 Verificación de factura electrónica DIAN (FEV) · 4.3 Firma del Acta de Recibo a Satisfacción (GIL-F-010) |
| **5. CERTIFICACIÓN — Cumplimiento y Trámite de Pago** | 5.1 Verificación de vigencia de garantías · 5.2 Revisión de orden de pago y CRP · 5.3 Firma de la Certificación de cumplimiento |
| **6. CIERRE — Informe Final y Archivo (GCCON-F-030)** | 6.1 Verificación de cumplimiento total del objeto contractual · 6.2 Evaluación de modificaciones o adiciones (si aplica) · 6.3 Firma del Informe Final de Supervisión (GCCON-F-030) · 6.4 Cierre y archivo del expediente digital en SIGEP |

**La etapa 1 no es suya:** cuando Gestión le asigna el contrato, ya está
cerrada. Usted empieza en el 2.1.

**Cómo se cierra un sub-paso.** Cada sub-paso tiene un botón: **Marcar
completado** o, si en él se firma un documento, **Firmar documento**. Cuando es
el último pendiente de la etapa, el Copiloto le pide que cuente brevemente qué
hizo o verificó y lo revisa con usted. **Esa revisión es de apoyo, no
obligatoria**: puede pulsar **Confirmar Paso N como completado** (con o sin
esperar la revisión) o **Cancelar, quiero revisar algo antes**.

### 4.4 Lo que se hace en cada sub-paso de la etapa 2

**2.1 Firma y devolución del Acta de Inicio.** SICOT no genera el acta: la
elabora Contratación y se la envía por correo. Fírmela, devuélvala respondiendo
ese correo y cargue en el sub-paso las dos piezas con **Cargar**:

- **Acta de Inicio firmada** (PDF).
- **Evidencia de que la devolvió** (pantallazo o PDF del correo enviado).

Si Gestión ya cargó el acta, el sub-paso se lo dice con la fecha. Pulse **Ver**
para revisarla y **Usar esta, ya está firmada** si es la que usted firmó: no hay
que subirla otra vez. Si se equivocó de archivo, pulse **Cargar otra**: el
sub-paso muestra el más reciente y el anterior queda guardado en el contrato.

El sub-paso no se cierra sin las dos; lo exige el servidor, no solo la pantalla.
Al cerrarlo, el contrato queda **Activo**. Cada pieza admite hasta 20 MB: si el
archivo pesa más, SICOT lo dice antes de subirlo, para que lo exporte o lo
comprima de nuevo.

**2.2 Aviso a los profesionales SST y ambiental.** En **Profesionales de SST y
ambiental** registre a cada uno (rol, nombre opcional y correo) y pulse
**Agregar**. Si descarga del SECOP el estudio previo y lo carga con **Buscar los
correos en el estudio previo**, SICOT le propone los correos que encuentra, con
el fragmento donde aparecen; usted elige. El archivo se lee y no se guarda. Con
los contactos registrados, **Ver el borrador del correo** le arma el aviso de
inicio, que puede **Copiar el correo** o **Abrir en mi correo** para enviarlo
desde su cuenta.

**2.3 Verificación de especificaciones en SECOP II.** SICOT consulta los datos
abiertos del SECOP II y muestra valor, plazo, fechas, obligación ambiental, lo
pagado y lo pendiente, las garantías registradas y cómo está inscrito el
contratista en el registro de proveedores. Lo que no coincide con lo registrado
en SICOT se señala en una tabla **En SICOT / En el SECOP II**. SICOT solo compara
lo que el SECOP publica: si no publica, por ejemplo, el representante legal o el
supervisor, lo dice («El SECOP II no publica…») y esos datos los verifica usted. La verificación
sigue siendo suya: **Cómo abrir este contrato en el SECOP II** le da los pasos,
con las capturas de Alex, para entrar con su usuario, buscar el contrato por su
número y abrirlo con **Detalle**; ahí, en **Documentos del Proveedor** y
**Documentos del contrato**, revisa cantidades y especificaciones. **Volver a
consultar** repite la consulta.

**2.4 Contacto con el contratista y acuerdo de entregas.**

- SICOT toma el correo del contratista del Acta de Inicio. Si falta el teléfono,
  **Traer el teléfono del SECOP II** lo busca en el registro de proveedores.
- **Solicitud de pedido (el Excel que se adjunta al correo).** Pegue los bienes
  desde la oferta económica con **Cargar los bienes de la oferta**; SICOT dice
  cuántas filas reconoció. Puede copiar las filas directamente de Excel, aunque
  alguna celda tenga varias líneas. Pulse **Guardar la solicitud** y luego
  **Descargar el Excel para adjuntar**. Si el pedido supera el valor del
  contrato, se lo dice, sin bloquearlo. Si en algún momento no se puede
  consultar la solicitud guardada, SICOT lo dice y ofrece **Volver a intentar**
  en vez de mostrarla vacía.
- **Fechas de entrega acordadas.** Pulse **Registrar las fechas acordadas**,
  escriba cada fecha y qué se entrega, y **Guardar las fechas**. Las fechas
  deben estar dentro del plazo del contrato (el servidor rechaza las que no) y
  **el sub-paso no se cierra sin al menos una**. SICOT le recordará cada entrega
  en la bandeja tres días antes y el mismo día. Si después Gestión corrige la
  vigencia y una entrega ya acordada queda fuera del plazo, SICOT lo avisa con
  el número de la entrega para que acuerde la nueva fecha con el contratista y
  la corrija.
- Con las fechas guardadas aparecen los borradores de confirmación al
  contratista y de aviso a SST y ambiental.

### 4.5 Evidencias y fotos (sub-pasos 3.1 y 3.2)

1. En el sub-paso, pulse **Tomar foto de la entrega** (en el teléfono abre la
   cámara) o **Elegir una foto**.
2. Revise la vista previa y pulse **Cargar evidencia** (o **Descartar**).
3. **Agregar otra** para seguir cargando.

La foto se envía tal como sale de la cámara, para conservar la fecha y la
ubicación que el teléfono guarda dentro del archivo; SICOT muestra lo que
encontró. Si la elige de la galería, Android puede haberle quitado la ubicación:
para conservarla, use **Tomar foto de la entrega**. Cargar fotos necesita
conexión con el servidor.

### 4.6 Generar y firmar documentos

Los sub-pasos 3.4, 4.3, 5.3 y 6.3 terminan en un documento formal: Informe de
Supervisión (GCCON-F-031), Acta de Recibo a Satisfacción (GIL-F-010),
Certificación de cumplimiento (ESUCON) e Informe Final de Supervisión
(GCCON-F-030).

1. Pulse **Firmar documento** en el sub-paso (o **Ir a firmar** desde la
   bandeja o desde Documentos).
2. En **Datos para <documento>** complete lo que el contrato no tiene (factura,
   póliza, obligaciones…) y pulse **Generar y revisar**. Lo que deje vacío
   saldrá en rojo como «dato pendiente». Lo que ya se sabe viene escrito: si
   dice **Según el SECOP II**, compárelo con su soporte.
3. Se abre **Revisar antes de firmar**. Abra **Ver borrador completo (PDF)** y
   léalo: firmado ya no se puede corregir. Si el Copiloto redactó sus notas y
   algo no dice lo mismo que usted escribió, pulse **Usar mis notas tal cual**.
   Las notas de siempre («ninguna», «sin observaciones», «todo bien», «sin
   novedad», «conforme»…) no se mandan a redactar: salen como «Sin
   observaciones.» o «Sin novedades.» al instante, sin esperar al modelo. Si
   añade algo más («ninguna, pero faltó una silla»), la nota sí se redacta.
4. Pulse **Firmar**, o **Cancelar** para dejar el sub-paso abierto.

**Si no termina de una vez.** SICOT guarda en este equipo lo que va escribiendo
y lo muestra al volver a abrir el formulario. Para descartarlo, pulse **Empezar
de nuevo**. Las cédulas y los datos de la cuenta bancaria no se guardan: hay que
escribirlos otra vez.

**Si quiere corregirlo en Word.** En **Revisar antes de firmar**, pulse
**Descargar en Word (sin firmar)**. Es un borrador para revisarlo con su apoyo:
lo que cambie en él no pasa a SICOT. El documento oficial es el PDF que firma
aquí. El Acta de Recibo no se descarga en Word.

#### El Informe de Supervisión

- **Obligaciones generales.** Vienen escritas las usuales de los contratos de
  2026. Compárelas con las de su contrato y corrija, agregue o quite las que
  hagan falta. Usted escribe lo que se hizo y su evidencia.
- **No se requirió en el periodo.** Pulse ese botón en las obligaciones que no
  tuvieron actividad; en esas la evidencia puede quedar vacía.
- **Fotos en la evidencia.** Cárguelas primero en el sub-paso 3.2. Luego pulse
  **Agregar foto de la entrega** en la obligación. Caben 2 por obligación y 8
  por informe.
- **Antecedentes.** Marque la casilla solo si ya consultó los antecedentes del
  contratista.
- **El informe del periodo siguiente.** Con el primero firmado, pulse **Hacer el
  informe siguiente (Nro. 02)** en **Documentos** o en el sub-paso 3.4. El número
  y el inicio del periodo vienen escritos, y el sub-paso sigue cerrado. Solo se
  puede con el contrato **Activo**.

**Para firmar necesita una firma electrónica asignada por el Administrador.**
Sin ella, SICOT le avisa «Falta su firma electrónica» y no deja firmar.

Al firmar, el PDF lleva el recuadro «Firmado electrónicamente en SICOT» y SICOT
guarda su **huella SHA-256**. En **Documentos**, cada archivo dice **Cargado** (lo subió alguien), **Sin
firmar** (lo generó SICOT y falta su firma) o **Firmado**. Los firmados muestran
además su estado de integridad: **Íntegro**, **⚠ Alterado** (el contenido cambió
después de firmado), **Sin huella registrada** (se firmó antes de que existiera
la huella) o **No se pudo verificar** (el servidor no respondió; no es un
veredicto). **Descargar** baja el PDF.

### 4.7 Alertas

La vista **Alertas** reúne el **Cronograma del paso activo** y los avisos del
contrato, con su gravedad: **URGENTE**, **ATENCIÓN**, **INFORMATIVO** o **A
TIEMPO**. Los genera el motor de automatizaciones sin intervención de nadie:

- vencimiento próximo del plazo (30, 15 y 7 días antes);
- contrato vencido;
- cronograma atrasado (el avance va detrás del tiempo consumido);
- entrega acordada (tres días antes y el mismo día);
- supervisor asignado;
- integridad comprometida (un documento firmado fue alterado);
- resumen semanal.

Los avisos de plazo solo corren con el contrato **Activo**.

### 4.8 El Copiloto

**Mostrar copiloto**, arriba en el panel, abre el asistente del contrato.

- **Preguntas del proceso** («¿Qué me falta en este paso?», o los botones
  GCCON-F-031, GIL-F-010, ESUCON y GCCON-F-030): las contesta el propio sistema
  con los datos del contrato, en menos de un segundo, y se marcan como
  **Respuesta del sistema**.
- **Preguntas comunes**: el saludo y el «gracias», el avance en porcentaje, los
  documentos del contrato, la fecha, qué es un término («¿qué es el CDP?») y
  cómo se hace algo en SICOT («¿cómo subo las fotos?», «¿dónde descargo el
  acta?»). También las contesta el sistema, al instante.
- **Órdenes**: «llévame al paso 3», abrir alertas o documentos. Las atiende sin
  el modelo.
- **Preguntas abiertas**: las que piden criterio sobre un caso («el contratista
  entregó incompleto, ¿qué hago?») van al modelo de IA del servidor y tardan
  más. La respuesta se escribe en pantalla mientras se genera. Si un mensaje
  mezcla una pregunta común y un caso, la común se contesta con los datos del
  sistema y solo el caso va al modelo.
- **Tutorial** recorre con usted los sub-pasos del paso activo.

En **Configuración → Mi Copiloto IA** puede cambiarle el nombre y el avatar, y
elegir si aparece como avatar flotante en la esquina del panel.

El Copiloto explica y propone; nunca firma ni cierra un sub-paso por usted.

### 4.9 Trabajar sin red

SICOT está pensado para el supervisor que trabaja en bodega o en campo.

**Qué puede hacer sin conexión con el servidor:**

- **Entrar** con su contraseña, si fue el último supervisor que entró con
  conexión en ese equipo y no han pasado más de **72 horas** desde la última
  vez que el equipo habló con el servidor con su cuenta. Pasado ese tiempo,
  conéctese a la red para volver a entrar. Esto es solo para supervisores, y en
  el navegador solo funciona con una dirección `https://`.
- **Ver su expediente** desde la copia guardada en el equipo. Una franja dice
  «Sin conexión con el servidor» y de cuándo es lo que está viendo.
- **Cerrar o avanzar sub-pasos, registrar fechas de entrega, registrar los
  contactos de SST y ambiental y marcar alertas como leídas.** Todo eso queda
  guardado en el equipo, en la cola de cambios, y el sub-paso se rotula
  **Pendiente de enviar**.

**Qué necesita conexión siempre:** cargar documentos y fotos, generar y firmar
documentos, consultar el SECOP II, hablar con el Copiloto y cambiar la
contraseña.

**Qué pasa al volver la red.** Aparece **Volvió la conexión con el servidor.**
Entre de nuevo con su contraseña: los cambios hechos sin red no se pierden al
salir, y al entrar con conexión se envían solos, en el orden en que se hicieron
y con la hora del equipo en que los hizo.

### 4.10 Cambios sin enviar

Mientras haya cambios guardados en el equipo, una franja lo dice: «N cambios
guardados en este equipo, pendientes de enviar al servidor».

- **Ver cuáles** muestra cada cambio y cuándo se hizo.
- **Enviar ahora** los envía sin esperar.
- Si el servidor **no aceptó** alguno, la franja se pone en rojo y dice **No
  entró:** con el motivo, y qué hay ahora en el servidor. Entonces elija:
  **Volver a intentar** (o **Enviar la mía de todos modos**, si en el servidor
  hay otra versión) o **Descartar el mío**.

La pantalla de acceso también avisa si en ese equipo quedaron cambios sin
enviar de una sesión anterior.

### 4.11 Registros

**Registros** es la bitácora del contrato: quién hizo qué y cuándo. Se filtra
por **Tipo** (Contrato, Etapa, Documento, Firma, Otro), **Responsable**,
**Desde** y **Hasta**; **Limpiar** quita los filtros y **Descargar registros
(CSV)** baja lo que se ve en pantalla. Las fechas y horas salen en la hora del
Centro, y un texto que empiece por «=», «+», «-» o «@» se guarda de modo que
Excel lo muestre como texto y no lo ejecute como fórmula.

---

## 5. ADMINISTRADOR — Supervisar a los supervisores

Su panel es solo de supervisión: no carga contratos ni firma documentos.

### 5.1 Avance de los supervisores

Es la vista de entrada, y se lee de arriba hacia abajo:

1. **La frase del día**: cuántos contratos hay activos, atrasados, en riesgo y
   suspendidos, con su fecha.
2. **Las cifras**: **Atrasados**, **En riesgo** y **A tiempo**, y si los hay
   **Sin datos de plazo**, **Suspendidos** y **En borrador**. Pulse una para
   dejar en pantalla solo esos contratos; púlsela otra vez para verlos todos.
3. **Por resolver**: contratos sin supervisor, supervisores con contratos y sin
   firma, y pasos cerrados sin su documento. También se pulsan.
4. **La tabla**: una fila por contrato, primero lo que pide más atención, con
   el supervisor, la etapa, el avance, el estado, los días **sin movimiento** y
   qué falta. Pulse un contrato para ir a su tarjeta.
5. **Las tarjetas**, una por supervisor: en qué paso va cada contrato, la
   próxima entrega acordada, la última actividad y **Ver detalle del contrato**,
   que despliega los pasos y los documentos (Firmado, Pendiente de firma, Por
   generar, Paso cerrado sin documento, Aún no corresponde).

Sobre los estados:

- El semáforo es el mismo que ve el supervisor. Un contrato con el plazo
  vencido y pasos abiertos siempre está **Atrasado**.
- Un contrato **suspendido** no se evalúa: sale como **Suspendido**, ni a tiempo
  ni atrasado.

**Buscar supervisor, contrato o contratista** filtra la tabla y las tarjetas; no
hace falta escribir las tildes.

**Descargar informe (PDF)** baja el mismo resumen y la misma tabla, con la fecha
y la hora, para llevarlo a una reunión o archivarlo. Trae todos los contratos,
aunque haya un filtro puesto.

El número junto a **Avance de los supervisores**, en el menú, son los contratos
atrasados. La vista se pone al día sola cuando un supervisor avanza.

### 5.2 Usuarios

**Usuarios** lista las cuentas con su nombre, correo y estado.

**Crear una cuenta:**

1. Pulse **+ Nuevo usuario**. Se abre **Crear nuevo supervisor / gestor**.
2. Escriba **Nombre completo**, **Correo institucional del SENA** (debe
   terminar en `@sena.edu.co` o `@soy.sena.edu.co`) y **Número de teléfono**, y
   elija el **Rol en SICOT**: Supervisor, Gestor de Contratación o
   Administrador.
3. Pulse **Crear usuario**. SICOT envía los datos de acceso al correo. Si el
   correo no sale, la pantalla lo dice: copie la contraseña que aparece y
   entréguela usted.

**Restablecer la contraseña:**

1. En la fila del usuario, pulse **Restablecer contraseña**. Se abre una ventana
   que muestra la contraseña temporal que se asignará.
2. Confirme el **Teléfono de contacto** y pulse **Restablecer y enviar**.
3. La contraseña anterior deja de servir de inmediato. Verá «Correo enviado a…»
   o, si el correo falló, la indicación de copiar la contraseña y entregarla de
   forma segura.

**Desactivar / Reactivar** suspende o devuelve el acceso de una cuenta. Una
cuenta desactivada no puede entrar (la pantalla de acceso responde
«Credenciales inválidas.»). SICOT no deja desactivar a un supervisor que tiene
contratos en curso: el aviso dice cuántos son, para que Gestión se los
reasigne antes.

### 5.3 Firmas electrónicas

**Firmas electrónicas** lista la firma de cada usuario, su código, la fecha de
asignación y su estado (**Vigente** o **Revocada**). Es la firma con que cada
supervisor firma sus documentos dentro de SICOT; no reemplaza un certificado
digital de una entidad certificadora.

- **+ Asignar firma** abre **Asignar firma electrónica**: elija la **Cuenta** y
  pulse **Asignar firma**. También se asigna con **Asignar firma** en la fila
  de la cuenta (en **Usuarios**), que abre la ventana con esa cuenta ya
  elegida, y desde la tarjeta del supervisor que no la tiene.
- Si la cuenta ya tenía una firma, la nueva la reemplaza: la anterior queda
  **Revocada** y cada cuenta tiene una sola firma vigente.
- **Revocar** / **Restaurar** la desactiva o la devuelve.

Si la lista de cuentas o de firmas no se pudo consultar, la vista lo dice y
ofrece **Reintentar**, sin necesidad de recargar la página.

Sin firma vigente, el supervisor no puede firmar sus documentos.

---

## 6. Preguntas frecuentes

**¿SICOT reemplaza al SECOP II?**
No. Consulta sus datos abiertos para contrastar la ficha, pero el expediente
oficial sigue siendo el del SECOP II.

**¿SICOT descarga los documentos que publica el SECOP II?**
Todavía no. Muestra la ficha, las garantías, los datos del proveedor y la lista
de archivos del proceso con el enlace de cada uno, pero bajar esos documentos al
expediente queda para una versión futura. Mientras tanto, ábralos en el SECOP II
y cargue en SICOT los que necesite.

**Tengo varios contratos, ¿cómo cambio de uno a otro?**
Con el selector **Contrato en supervisión**, arriba en el panel. Un contrato
nuevo se suma a los que ya tiene.

**¿La IA decide algo?**
No. Propone datos leídos de los documentos y responde preguntas. Firmar, cerrar
un sub-paso y aprobar es siempre de una persona.

**¿Me llega un mensaje de texto cuando me asignan un contrato?**
No. El aviso llega a la bandeja de SICOT y por correo. SICOT no envía SMS.

**¿Puedo cargar un acta escaneada?**
Se adjunta, pero no se lee: la lectura funciona con PDF que tienen texto. Los
datos de un documento escaneado se escriben a mano.

**¿Por qué no puedo cerrar el 2.1 o el 2.4?**
El 2.1 exige el acta firmada y la evidencia de que la devolvió; el 2.4 exige al
menos una fecha de entrega acordada. La pantalla dice qué falta.

**Firmé un documento con un error, ¿lo corrijo?**
Un documento firmado no se modifica: si se alterara, SICOT lo marcaría como
**Alterado**. Por eso **Revisar antes de firmar** pide leer el borrador
completo antes.

**¿Puedo hacer más de un Informe de Supervisión?**
Sí, uno por periodo. Con el anterior firmado, pulse **Hacer el informe
siguiente** en **Documentos**. No se pueden firmar dos con el mismo número.

---

## 7. Si algo no funciona

### 7.1 La franja de avisos

Debajo del encabezado, SICOT muestra franjas cuando algo no va bien. No hace
falta que avise a nadie: cuando una parte del servidor falla, el técnico ya
recibió el aviso, y la franja dice cuánto tiempo lleva así.

| Lo que dice la franja | Qué significa | Qué puede hacer |
|---|---|---|
| «El asistente de IA no está disponible.» | El modelo de IA del servidor no responde | Siga trabajando: los pasos, los documentos y las firmas no dependen de él |
| «No se pudieron enviar correos.» | El servidor de correo falla | Lo que guardó quedó guardado; el aviso por correo a la otra persona no salió |
| «Sin conexión con el servidor.» | Está viendo la copia del equipo | Ver sección 4.9 |
| «N cambios guardados en este equipo…» | Hay cambios hechos sin red | Ver sección 4.10 |
| «Volvió la conexión con el servidor.» | La red volvió | Entre de nuevo con su contraseña |
| «Hay una versión nueva de SICOT» / «No se pudo actualizar» | Actualización de la aplicación | En Android, Mac y Linux, descárguela del enlace; si falla, sigue funcionando la versión instalada. Sin Internet no aparece ningún aviso: la aplicación busca la versión nueva la próxima vez que la abra con red |

### 7.2 No puedo entrar

- **La pantalla dice que no hay conexión.** Revise en **Servidor:** (debajo del
  botón de ingreso) que la dirección sea la correcta, y que el equipo tenga red.
- **Contraseña rechazada.** Tras varios intentos SICOT espera unos minutos.
  Si la olvidó, pídale una nueva al Administrador.
- **Sin red y pasaron más de 72 horas**, o la cuenta no es la última que entró
  en ese equipo: hay que conectarse para entrar.

### 7.3 La IA está lenta o apagada

- **Leer documentos** (Gestión): si el documento no rotula sus datos, la lectura
  con IA puede tardar varios minutos. Si falla, SICOT lo dice y los datos se
  diligencian a mano en la confirmación.
- **Copiloto** (Supervisor): las preguntas del proceso no pasan por el modelo y
  responden al instante aunque la IA esté apagada. Las preguntas abiertas
  pueden tardar; con el servidor muy ocupado pueden quedarse sin tiempo.
  Vuelva a preguntar en un momento.
- **En el teléfono**, mantenga SICOT abierto y en pantalla mientras espera una
  respuesta: si cambia de aplicación, el teléfono corta la conexión y SICOT la
  vuelve a pedir al volver.

### 7.4 Un botón dice «No se pudo…»

SICOT no oculta los errores: si algo no se guardó, lo dice con el motivo. Cuando
el servidor rechaza un dato, el mensaje nombra el campo y qué le falta (por
ejemplo, una contraseña demasiado corta), también en la lista de cambios sin
enviar. La mayoría ofrece **Reintentar** o **Volver a consultar**. Si el error
se repite, avise al área de sistemas con el texto exacto del mensaje.

---

## Más información

| Qué | Dónde |
|---|---|
| Términos del proceso y del sistema | [Glosario](./GLOSARIO.md) |
| El proceso real paso a paso, con lo que hace SICOT | [Proceso real en SICOT](./PROCESO_REAL_EN_SICOT.md) |
| Resumen del sistema para el empalme | [Informe de empalme](./INFORME_DE_EMPALME.md) |
| Los formatos oficiales que genera SICOT | [Formatos](../formatos/README.md) |
| Qué hace el sistema cuando una pieza se cae (para el técnico) | [Cuando algo falla](../operacion/CUANDO_ALGO_FALLA.md) |
| Instalar en otro computador o teléfono | [Probar en otro dispositivo](../operacion/PROBAR_EN_OTRO_DISPOSITIVO.md) |
