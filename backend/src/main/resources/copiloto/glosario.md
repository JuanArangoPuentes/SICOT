# SICOT — Glosario

Términos del proceso contractual y del sistema, en orden alfabético. Solo están
los que aparecen en el código de SICOT o en `docs/producto` y `docs/formatos`.
El uso de cada pantalla está en el [Manual de usuario](./MANUAL_DE_USUARIO.md).

---

**Acta de Inicio (GCCON-F-018).** Documento con el que arranca la ejecución del
contrato. La elabora Contratación y la firman el supervisor y el representante
legal del contratista. SICOT no la genera: el supervisor la carga firmada en el
sub-paso 2.1, junto con la evidencia de que la devolvió.

**Acta de Recibo a Satisfacción (GIL-F-010).** Formato con el que el supervisor
recibe formalmente los bienes (cantidad, calidad y especificaciones). SICOT la
genera y el supervisor la firma en el sub-paso 4.3.

**Alerta.** Aviso que SICOT muestra en la bandeja y en la vista Alertas, con su
gravedad (urgente, atención, informativo, a tiempo). La mayoría las emite el
motor de automatizaciones.

**Apoyo a la supervisión.** Persona designada junto al supervisor en el
GCCON-F-032. En el proceso real es quien carga el contrato en SICOT con el rol
GESTION.

**Bandeja de entrada.** Vista inicial del supervisor: en qué etapa va su
contrato, el avance y los pendientes (alertas, cronograma, documentos por
firmar, firma faltante).

**Cambios sin enviar.** Franja que lista los cambios hechos sin red que todavía
no llegaron al servidor, o que el servidor no aceptó, con las opciones de
volver a intentar o descartar.

**CDP (certificado de disponibilidad presupuestal).** Certificado que respalda
que hay presupuesto para el contrato antes de comprometerlo. SICOT lo pide como
dato (número y fecha) al generar los documentos que lo citan.

**Certificación de cumplimiento (ESUCON).** Certificado del supervisor que
respalda el trámite de pago. SICOT la genera y el supervisor la firma en el
sub-paso 5.3.

**Cola de cambios.** Lista guardada en el equipo del supervisor con lo que hizo
sin conexión (cerrar o avanzar sub-pasos, fechas de entrega, contactos de SST y
ambiental, alertas leídas). Se envía en orden al servidor cuando vuelve la red.

**Contrato activo.** Estado en que SICOT vigila el plazo del contrato. Un
contrato nace en Borrador y pasa a Activo al cerrarse el sub-paso 2.1, o cuando
Gestión lo activa a mano. Otros estados: Suspendido, Finalizado y Cancelado.

**Copia local.** Copia del expediente que SICOT guarda en el equipo del
supervisor para poder mostrarlo sin conexión, con una franja que dice de cuándo
es.

**Copiloto.** Asistente del supervisor dentro de SICOT. Las preguntas del
proceso y las órdenes de navegación las contesta el propio sistema, sin modelo;
las preguntas abiertas van al modelo de IA del servidor. Propone y explica;
nunca firma ni cierra un sub-paso.

**CRP (Certificado de Registro Presupuestal), o RP.** Registro que compromete el
presupuesto del contrato. El supervisor revisa la orden de pago y su CRP en el
sub-paso 5.2; SICOT guarda el número de registro presupuestal del contrato.

**Datos abiertos del SECOP II.** Conjuntos de datos públicos y gratuitos del
SECOP II. De ahí SICOT trae la ficha del contrato, las garantías, el registro de
proveedores y la lista de archivos del proceso. La descarga de esos archivos no
es alcanzable desde un programa y queda para una versión futura.

**Dato pendiente.** Marca en rojo, «[dato pendiente: …]», que SICOT pone en un
documento generado donde falta un dato que ni el contrato ni el supervisor
dieron.

**Designación de supervisor (GCCON-F-032).** Acto con el que el ordenador del
gasto designa por escrito al supervisor y al apoyo a la supervisión. Es el
documento que Gestión carga en SICOT para crear el contrato (etapa 1).

**Estudio previo.** Documento del proceso, publicado en el SECOP II, donde
figuran los profesionales de SST y ambiental. El supervisor puede cargarlo en el
sub-paso 2.2 para que SICOT le proponga sus correos; no se guarda.

**Etapa.** Cada uno de los 6 grandes pasos del contrato en SICOT: Designación,
Acta de Inicio y arranque, Inspección, Recepción, Certificación y Cierre. En
pantalla también se llama «Paso».

**Evidencia fotográfica.** Fotos de la entrega que el supervisor carga en los
sub-pasos 3.1 y 3.2. Se envían sin reducir para conservar la fecha y la
ubicación que el teléfono escribe en el archivo.

**Fechas de entrega acordadas.** Fechas que el supervisor pacta con el
contratista y registra en el sub-paso 2.4, dentro del plazo del contrato. El
2.4 no se cierra sin al menos una, y SICOT recuerda cada entrega.

**FEV (factura electrónica de venta).** Factura electrónica de la DIAN que el
supervisor verifica en el sub-paso 4.2.

**Firma electrónica.** Firma que el Administrador le asigna a cada usuario y
con la que el supervisor firma los documentos formales. Puede estar vigente o
revocada; sin una vigente no se puede firmar.

**Franja de avisos.** Banda bajo el encabezado que avisa lo que no funciona en
ese momento (IA, correo, conexión, cambios sin enviar, actualización) y qué se
puede seguir haciendo.

**GCCON-F-030 — Informe Final de Supervisión.** Informe con el que el
supervisor cierra su supervisión (sub-paso 6.3). No es el acta de liquidación.

**GCCON-F-031 — Informe de Supervisión.** Informe de control de la ejecución,
inspección física, novedades y avances. SICOT genera el bloque de bienes y
servicios y el supervisor lo firma en el sub-paso 3.4.

**GCCON-M-002 — Manual de Supervisión e Interventoría.** Manual institucional
de la supervisión. Las etapas 3 a 6 de SICOT siguen este manual y el
procedimiento GCCON-P-010.

**GCCON-P-010.** Procedimiento oficial de gestión contractual del SENA que
estructura las etapas y sub-pasos de SICOT.

**GRF-F-089 — Oficio de Pago.** Comunicación interna para el trámite de pagos.
La firma el ordenador del gasto, no el supervisor.

**Huella SHA-256.** Resumen criptográfico del PDF firmado que SICOT guarda al
firmar. Si el archivo cambia después, la huella deja de coincidir y el
documento aparece como «Alterado».

**Integridad del documento.** Resultado de comparar la huella SHA-256: Íntegro,
Alterado, Sin huella registrada (firmado antes de que existiera la huella) o No
se pudo verificar (el servidor no respondió).

**Lista de chequeo documental.** Formatos oficiales que enumeran los documentos
exigidos en cada modalidad o trámite (por ejemplo, GCCON-F-053 para mínima
cuantía y GRF-F-088 para registro de obligaciones). SICOT los tiene como
catálogo consultable por su API.

**Motor de automatizaciones.** Parte de SICOT que emite avisos sin intervención
de nadie: vencimiento próximo, contrato vencido, cronograma atrasado, entrega
acordada, supervisor asignado, integridad comprometida y resumen semanal. Son
reglas fijas, no usan el modelo de IA.

**NIT (Número de Identificación Tributaria).** Número con el que la DIAN
identifica al contratista. SICOT lo guarda en los datos del contrato y con él
toma el teléfono y el correo del contratista del registro de proveedores del
SECOP II.

**Nota de entrada.** Comprobante que expide el almacén del Centro cuando
ingresa los bienes recibidos. El Informe de Supervisión la cita con su número y
su fecha.

**Ordenador del gasto.** Funcionario que designa al supervisor (GCCON-F-032) y
firma el Oficio de Pago (GRF-F-089).

**PILA.** Planilla con la que se comprueban los aportes a seguridad social del contratista, en el sub-paso 4.1.

**Registro de proveedores del SECOP II.** Conjunto de datos abiertos de donde
SICOT toma el teléfono y el correo del contratista con su NIT.

**Registros.** Bitácora del contrato: cada acción con su fecha, tipo y
responsable. Se puede filtrar y descargar en CSV.

**Revisión del paso.** Revisión de apoyo que hace el Copiloto sobre lo que el
supervisor cuenta que hizo antes de cerrar una etapa. No es obligatoria: el
supervisor puede confirmar sin ella.

**Rol.** Tipo de cuenta en SICOT: GESTION (carga contratos y designa
supervisor), SUPERVISOR (recorre el contrato y firma) y ADMINISTRADOR (sigue el
avance y administra cuentas y firmas).

**RUT (Registro Único Tributario).** Registro de la DIAN que identifica al
contratista ante los impuestos y trae su NIT. Lo entrega el contratista o está
en el SECOP II.

**SECOP II.** Plataforma pública donde se publica el contrato y su expediente
oficial. SICOT lo complementa, no lo reemplaza.

**Semáforo del cronograma.** Indicador de si el paso en curso va a tiempo, en
riesgo o atrasado frente al tiempo consumido del contrato. Lo ven el supervisor
y el Administrador.

**Sesión sin conexión.** Entrada a SICOT sin red con la contraseña recordada en
el equipo. Solo para el último supervisor que entró con red en ese equipo y
durante 72 horas desde el último contacto con el servidor.

**SIGEP.** Sistema donde se cierra y archiva el expediente digital del contrato
(sub-paso 6.4), a cargo de la Unidad de Contratación.

**Solicitud de pedido.** Excel con los bienes, cantidades y valores que el
supervisor adjunta al correo del contratista en el sub-paso 2.4. Los bienes se
pegan de la oferta económica y SICOT controla que no superen el valor del
contrato.

**SST (seguridad y salud en el trabajo).** Profesionales de SST y ambiental a
quienes el supervisor avisa del inicio del contrato y de las entregas (sub-paso
2.2).

**Sub-paso.** Cada tarea concreta de una etapa, numerada (2.1, 3.4…). Un
contrato tiene 21. Se cierra con «Marcar completado» o, si lleva documento, con
«Firmar documento».

**Trabajo sin conexión.** Capacidad del supervisor de seguir trabajando sin red:
ver la copia local, entrar con la contraseña recordada y dejar cambios en la
cola. Cargar, generar y firmar documentos siguen exigiendo conexión.
