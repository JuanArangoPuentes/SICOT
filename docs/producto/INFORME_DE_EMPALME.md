# SICOT — Informe de empalme

**Fecha:** 30 de noviembre de 2026 · **Versión del software:** 1.0.0 · **Para:** empalme con la supervisión

Este documento sirve para explicarle SICOT a alguien que no lo ha visto: qué
hace, cómo se usa, en qué estado está de verdad y qué falta. Todo lo que
aparece aquí está comprobado contra el código y contra el sistema corriendo; lo
que no se ha comprobado se dice que no se ha comprobado.

Es un resumen para la conversación de empalme. El manual de uso, pantalla por
pantalla y para cada rol, es el [Manual de usuario](./MANUAL_DE_USUARIO.md).

---

## 1. Qué es SICOT y qué problema resuelve

SICOT acompaña el **ciclo de vida de un contrato** en el Centro Tecnológico del
Mobiliario, desde que Contratación lo suscribe hasta que el expediente se
archiva. No reemplaza al SECOP II ni al SIGEP: los complementa.

El problema que ataca es concreto. El procedimiento oficial **GCCON-P-010** es
largo, los formatos son varios (GCCON-F-018, F-031, F-032, F-030, GIL-F-010,
ESUCON) y un supervisor que lleva varios contratos a la vez no tiene dónde ver,
de un vistazo, en qué punto va cada uno y qué le toca ahora. Lo que hoy suple
eso son hojas de cálculo personales y la memoria de cada quien.

SICOT pone ese recorrido en pantalla, avisa solo cuando algo vence y arma los
documentos formales con los datos que ya están registrados, para que el
supervisor los revise y los firme en vez de redactarlos desde cero.

**Un principio que atraviesa todo el proyecto:** el sistema no inventa datos.
Si no sabe algo, lo dice. Si un envío falló, lo dice. Si la IA propone un dato
extraído de un PDF, es una **propuesta** que una persona confirma, nunca un
hecho consumado.

---

## 2. Quién usa qué

Hay tres roles, y no son intercambiables.

| Rol | Quién es | Qué hace en SICOT | Desde dónde |
|---|---|---|---|
| **GESTION** | Unidad de Gestión Contractual | Carga la ficha del contrato y asigna el supervisor (lo invita por correo si no tiene cuenta) | Computador, desde el navegador |
| **SUPERVISOR** | El supervisor designado | Recorre los 6 pasos del contrato, carga evidencias, firma documentos | Teléfono (APK) o computador |
| **ADMINISTRADOR** | La Subdirección (o quien supervise a los supervisores) | Solo supervisa: ve el avance de cada supervisor y administra las cuentas y firmas con que trabajan | Computador |

El **supervisor** es quien más usa el sistema, y es el único para quien existe
una aplicación de teléfono. Eso es deliberado: su trabajo ocurre en bodega, en
obra, frente a la entrega — no en un escritorio.

---

## 3. Manual de uso — el recorrido del supervisor

Un contrato en SICOT tiene **6 pasos y 21 sub-pasos**, que son los del
procedimiento real, no una invención del programa.

### Paso 1 — INICIO · Designación de la supervisión (GCCON-F-032)

| Sub-paso | Qué es | Responsable |
|---|---|---|
| 1.1 | Suscripción y publicación del contrato en SECOP II | Unidad de Contratación |
| 1.2 | Designación del supervisor y del apoyo a la supervisión (GCCON-F-032) | Ordenador del gasto |
| 1.3 | Registro del contrato en SICOT y aviso al supervisor | Apoyo a la supervisión |

El supervisor **no hace nada aquí**: cuando Gestión le asigna el contrato, este
paso ya está cerrado y le llega el aviso.

### Paso 2 — INICIO · Acta de Inicio y arranque (GCCON-F-018)

| Sub-paso | Qué es |
|---|---|
| 2.1 | Firma y devolución del Acta de Inicio (GCCON-F-018) |
| 2.2 | Aviso a los profesionales SST y ambiental |
| 2.3 | Verificación de especificaciones en SECOP II |
| 2.4 | Contacto con el contratista y acuerdo de entregas |

Aquí empieza el trabajo real. El Acta de Inicio la elabora Contratación y se la
envía por correo, como en la realidad (SICOT dejó de generarla el 15-10-2026); en
el 2.1 el supervisor carga el acta firmada y la evidencia de haberla devuelto, y
con eso el contrato arranca. En el 2.3 el sistema consulta los datos abiertos del
SECOP y le muestra las diferencias contra lo que tiene registrado. En el 2.4
guarda las fechas de entrega acordadas y los contactos de SST y ambiental, que
antes no tenían dónde quedar.

### Paso 3 — INSPECCIÓN · Monitoreo y ejecución

| Sub-paso | Qué es |
|---|---|
| 3.1 | Verificación física de la entrega en bodega |
| 3.2 | Carga de evidencia fotográfica georreferenciada |
| 3.3 | Comparación cantidad/calidad vs. ficha técnica |
| 3.4 | Firma del Informe de Supervisión (GCCON-F-031) |

Este es el paso del teléfono: el supervisor está frente a la entrega, toma las
fotos desde la aplicación y las carga ahí mismo.

### Paso 4 — RECEPCIÓN · Acta de Recibo a Satisfacción

| Sub-paso | Qué es |
|---|---|
| 4.1 | Verificación de aportes a seguridad social (PILA) |
| 4.2 | Verificación de factura electrónica DIAN (FEV) |
| 4.3 | Firma del Acta de Recibo a Satisfacción (GIL-F-010) |

### Paso 5 — CERTIFICACIÓN · Cumplimiento y trámite de pago

| Sub-paso | Qué es |
|---|---|
| 5.1 | Verificación de vigencia de garantías |
| 5.2 | Revisión de orden de pago y CRP |
| 5.3 | Firma de la Certificación de cumplimiento |

### Paso 6 — CIERRE · Informe final y archivo (GCCON-F-030)

| Sub-paso | Qué es |
|---|---|
| 6.1 | Verificación de cumplimiento total del objeto contractual |
| 6.2 | Evaluación de modificaciones o adiciones (si aplica) |
| 6.3 | Firma del Informe Final de Supervisión (GCCON-F-030) |
| 6.4 | Cierre y archivo del expediente digital en SIGEP |

### Lo que ve el supervisor al abrir la aplicación

Una **bandeja de entrada** con tres cosas: en qué paso va su contrato, cuál es
el siguiente sub-paso, y las alertas pendientes. Abajo, una barra con Contrato,
Alertas, Documentos, Registros y Configuración.

Si tiene varios contratos, los cambia desde un selector arriba.

### Cómo firma un documento

SICOT arma el documento con los datos registrados y se lo muestra. Antes de
firmar hay un portillo —«Revisar antes de firmar»— donde puede cancelar, y
entonces el sub-paso queda abierto. Si firma, el documento queda con un sello de
integridad (SHA-256): si alguien altera el archivo después, SICOT lo detecta y
lo dice.

---

## 4. Manual de uso — Gestión y Administración

### Gestión Contractual

Carga la ficha del contrato. Puede hacerlo a mano o **subiendo el acta en PDF**:
la IA lee el documento y propone los campos —número de contrato, objeto,
contratista, NIT, representante legal, valor, fechas, lugar, registro
presupuestal— y Gestión los confirma o corrige. Nunca se guardan sin que alguien
los mire.

Después asigna el supervisor. Desde el 26 de octubre de 2026 puede hacerlo de
dos formas: eligiendo a uno que ya trabaja en SICOT, o **invitando a uno nuevo
por su correo**. En el segundo caso SICOT le crea la cuenta, le manda por correo
el usuario y la clave con los que entrará después de instalar el programa, y le
asigna el contrato, todo de una vez.

Si el correo no sale —porque no hay servidor de correo configurado— la pantalla
lo dice y muestra la clave para que Gestión la entregue en mano, avisando de que
no se vuelve a mostrar. Un supervisor que ya tiene cuenta conserva la suya.

El contrato queda **activo** cuando el supervisor cierra el paso 2.1 (acta de
inicio firmada y devuelta); Gestión solo lo activa a mano si el contrato ya
venía en ejecución. Eso importa: solo los contratos activos entran en las
reglas de calendario, es decir, solo esos se vigilan.

### Administración

Es la Subdirección, y su panel es solo de supervisión: el **avance de cada
supervisor** (la vista de entrada, con el semáforo de los contratos), las
cuentas de usuario y las firmas electrónicas, que también se asignan desde la
tarjeta del supervisor que no la tiene.

---

## 5. Lo que el sistema hace solo

Hay un motor de automatizaciones con **siete reglas**. No usa el modelo de IA:
son reglas en Java con plantillas de texto, de modo que funcionan en un servidor
sin Ollama instalado.

| Regla | Cuándo dispara |
|---|---|
| `vencimiento-proximo` | 30, 15 y 7 días antes de terminar el plazo |
| `contrato-vencido` | Cuando el plazo pasó |
| `cronograma-atrasado` | Cuando el avance se queda detrás del tiempo consumido |
| `entrega-acordada` | Antes de cada fecha de entrega pactada con el contratista |
| `supervisor-asignado` | Al asignar supervisor a un contrato |
| `integridad-comprometida` | Si un documento firmado fue alterado |
| `resumen-semanal` | Resumen de los últimos 7 días, por contrato |

La cola es persistente y las tareas son idempotentes: si una regla ya emitió su
aviso, la siguiente ronda lo descarta en vez de duplicarlo.

**Comprobado el 27-10-2026:** una ronda encoló 9 tareas; 1 se ejecutó y 8 se
descartaron por repetidas, con 0 fallidas. El resumen que produjo es texto
calculado, no una plantilla con huecos: *«En el contrato CO1.PCCNTR.99015001
(plazo del 14/10/2026 al 15/12/2026), durante el periodo se cargó un documento.
El avance acumulado es de 4 de 21 subetapas (19%)».*

---

## 6. La inteligencia artificial: qué hace y qué no

SICOT usa un modelo que corre **en el servidor del Centro**, no en un servicio
de pago por Internet. Hoy es `qwen2.5:7b` sobre Ollama. Esto no es negociable en
el proyecto: nada de lo que SICOT necesita puede depender de una plataforma con
cuota o factura.

Hace dos cosas:

**Leer documentos.** Gestión sube el acta en PDF y la IA propone los campos.
Medido el 27-10-2026 sobre un acta institucional real: **11,4 segundos y 13
campos**, todos verificados uno por uno contra el texto del PDF. Ninguno
inventado.

**Acompañar al supervisor.** El Copiloto responde preguntas sobre el contrato.
Tiene dos caminos, y esa es la clave del diseño:

- Las preguntas del proceso —«¿en qué paso voy?», «¿qué me falta aquí?»— las
  contesta un camino determinista en **menos de 1 segundo, sin pasar por el
  modelo**. Son la mayoría.
- Las preguntas abiertas sí van al modelo: **unos 20 segundos hasta la primera
  palabra y 45–52 segundos en total** en el portátil de desarrollo. La respuesta
  se escribe en pantalla mientras se genera, para que no parezca colgado.

El motor de automatizaciones **tampoco** usa el modelo. Todo esto existe para
que baste una IA pequeña que corra en cualquier computador del Centro.

**Lo que la IA no hace:** no firma nada, no cierra sub-pasos por su cuenta y no
decide. Propone, y una persona confirma.

---

## 7. Estado del proyecto hoy

| | |
|---|---|
| Versión | 1.0.0 (sale a producción el 1 de diciembre de 2026) |
| Primer commit | 17 de agosto de 2026 |
| Commits | 697 (al 30-11-2026) |
| Backend | 253 archivos Java, ~32.800 líneas (sin contar las pruebas) |
| Frontend | 143 archivos TypeScript, ~30.600 líneas (con las pruebas) |
| Pruebas automáticas | **1 625 en el backend (una omitida), 1 000 en el frontend y 40 de extremo a extremo** — todas en verde en `develop` el 24-12-2026 |
| Migraciones de base de datos | 20 (V1 y V9 a V27) |
| Endpoints de la API | 63 en 18 controladores, inventariados y vigilados por una prueba |
| Decisiones registradas (ADR) | 18 |

**Qué hay publicado y descargable** en las *Releases* del repositorio
(`JuanArangoPuentes/SICOT`): el instalador de Windows, el APK oficial firmado,
un APK de pruebas que acepta `http://` para la red local, y el proyecto entero
para montar el servidor.

**Dónde corre:** el servidor del Centro está publicado en
`https://sicot.medialab-sena.com` por un túnel de Cloudflare y se pone al día
solo desde la rama `master` (ADR-017).

---

## 8. Qué está hecho y comprobado

- El recorrido completo de los 6 pasos y 21 sub-pasos.
- Generación y firma de los documentos formales, con sello de integridad.
- El motor de automatizaciones, con sus siete reglas.
- La IA: extracción desde PDF y Copiloto conversacional.
- Aplicación de Android (APK oficial firmado) e instalador de Windows, ambos
  publicados.
- **La aplicación de escritorio se actualiza sola** al abrirla: consulta la
  última versión publicada, comprueba su firma e instala (ADR-017). En el
  teléfono, Android no deja instalar nada sin la autorización de quien lo
  tiene, así que ahí SICOT avisa de que hay versión nueva y da la dirección
  para bajarla.
- **El servidor también se actualiza solo**: un temporizador mira cada diez
  minutos si hay versión nueva; si la hay, respalda, reconstruye y vuelve solo
  a la anterior si SICOT no queda sano
  ([actualización automática](../operacion/ACTUALIZACION_AUTOMATICA.md)).
- Invitación de supervisores por correo desde Gestión.
- **Trabajo sin red del supervisor** (ADR-015, desde la 0.8.0):
  - una copia local de lectura, con una franja que dice de cuándo es lo que se
    está viendo;
  - una cola de cambios que guarda en el equipo cerrar o avanzar un sub-paso,
    las fechas de entrega, los contactos de SST y ambiental y marcar una alerta
    como leída, y los envía en orden cuando vuelve la red, con la hora del
    equipo en que se hicieron;
  - entrar sin red con la contraseña recordada, durante un máximo de 72 horas
    desde el último contacto con el servidor;
  - la franja de los cambios sin enviar, que dice qué no entró y por qué, con
    «Volver a intentar» y «Descartar el mío».

  Cargar, generar y firmar documentos siguen exigiendo red.
- **Dos equipos se ven casi al instante** (ADR-016): si el supervisor tiene el
  contrato abierto en el teléfono y en el computador, o Gestión cambia algo que
  él está mirando, la otra pantalla se pone al día sola, sin recargar.
- **Salud del sistema y respaldo vigilado.** El servidor sabe qué partes de sí
  mismo están funcionando (la IA, el correo, el respaldo), intenta levantar lo
  que se cae y deja un informe para el técnico en el log, en un archivo y por
  correo. Quien está trabajando ve una franja que le dice qué no le va a
  funcionar y qué sí puede seguir haciendo. El respaldo diario lo instala
  `scripts/instalar-respaldo.sh` como el temporizador `sicot-respaldo.timer`, y
  el servidor comprueba cada tres horas que el más reciente no pase de 24 horas.
- **«Cambiar contraseña»**, desde el menú del usuario, para cada cuenta
  (desde la 0.9.0).
- **Panel del Administrador solo de supervisión** (desde la 0.9.0): el avance
  de los supervisores, las cuentas de usuario y las firmas.
- Consulta de los datos abiertos del SECOP II para contrastar la ficha.

---

## 9. Qué falta — por orden de importancia

### 9.1 Las capturas del SECOP (versión futura)

SICOT consulta los datos abiertos del SECOP II —la ficha del contrato, las
garantías, los datos del proveedor y el índice de sus archivos—, pero no descarga
los documentos que el SECOP publica: esa descarga responde 403 y SICOT no
intenta evadirla. Traer esas capturas al expediente queda para una versión
futura. Mientras tanto, el supervisor consulta los documentos en el SECOP y los
carga en SICOT como cualquier otro.

### 9.2 Salir de Spring Boot 3.5 (ADR-014)

**Hecho el 28-10-2026.** La línea 3.5 ya no recibía parches gratuitos y había
dos vulnerabilidades críticas cuyo único arreglo era pasar a Boot 4. El backend
está ahora en Spring Boot 4.2.1 (desde el 28-12-2026; soporte gratuito de la
línea 4.2 hasta el 31-12-2027, según endoflife.date), con Jackson 3, y la
compuerta de seguridad pasa sin excepciones. Lo que se encontró y cómo se
comprobó está al final de la ADR-014. El siguiente salto conviene planearlo antes
del 30-09-2027.

### 9.3 La prueba manual del APK

Son 21 puntos (20 vigentes: el 15, borrar un formato, se retiró el 06-11-2026)
y es la compuerta antes de llevar nada a `master`. Los cuatro añadidos desde la
0.8.0 —el 18 y el 19 (trabajo sin red), el 20 (dos equipos sobre el mismo
contrato) y el 21 («Cambiar contraseña»)— figuran «sin recorrer» en el teléfono,
y el 7, el 11 y el 17 hay que repetirlos sobre el código posterior al
05-11-2026, en un teléfono real y no en el emulador. El estado al día está en
[la lista de prueba manual](../operacion/PRUEBA_MANUAL_APK.md).

### 9.4 Envío por mensaje de texto

Gestión puede invitar a un supervisor por correo. **Por teléfono no**, y no está
previsto: mandar un SMS exige una pasarela de pago.

### 9.5 Lectura de documentos escaneados (OCR)

La extracción lee PDF con texto. Un acta escaneada como imagen no se lee.

### 9.6 Dependencias al día

Las propuestas de actualización las abre Dependabot (`.github/dependabot.yml`)
y hay que irlas revisando; no es trabajo que se termine, es mantenimiento.

---

## 10. Riesgos conocidos

**La IA es lenta en equipos modestos.** El portátil de desarrollo genera a unos
4 tokens por segundo. Con la máquina ocupada, una pregunta abierta llegó a
tardar 247 segundos y el tiempo de espera configurado son 240: **bajo carga, el
Copiloto se queda sin tiempo**. No es un defecto de programación sino de
capacidad de cómputo. Mitigado en parte porque las preguntas frecuentes no pasan
por el modelo.

**El encaminador determinista a veces se adelanta.** Una pregunta sobre ampliar
el plazo contractual fue atrapada por la palabra «plazo» y respondida con el
cronograma, que no era lo que se preguntaba. No es falso; es que no contesta.

**Un solo servidor.** SICOT y su IA corren en un único servidor del Centro,
publicado en `https://sicot.medialab-sena.com` por un túnel de Cloudflare. Si
ese equipo se apaga, nadie trabaja contra el servidor; el supervisor puede
seguir sin red dentro de los límites de ADR-015, y el respaldo diario es lo que
acota lo que se puede perder (ADR-002).

**Un solo constructor.** El proyecto lo lleva una persona. Las decisiones están
escritas junto al código —21 ADR— precisamente para que eso no se vuelva un
problema.

---

## 11. Cómo se instala y cómo se prueba

**El servidor** corre con Docker: `docker compose up -d` levanta la base de
datos, el backend y el frontend. La IA corre aparte, con Ollama, en el mismo
equipo. Una vez instalado, se pone al día solo (ver
[actualización automática](../operacion/ACTUALIZACION_AUTOMATICA.md)).

**En otro computador:** se instala `SICOT_<versión>_x64-setup.exe` y se le
indica la dirección del servidor en la pantalla de acceso. Desde ahí, la
aplicación se actualiza sola al abrirse.

**En un teléfono:** se instala el APK. El oficial solo habla `https://`; para
probar contra un portátil en la red local existe el APK de pruebas, que acepta
`http://`. En los dos casos hay que escribir la dirección del servidor antes de
entrar.

El detalle está en `docs/operacion/PROBAR_EN_OTRO_DISPOSITIVO.md` y en
`INSTALACION.md`.

---

## 12. Preguntas que probablemente le harán

**¿Esto reemplaza al SECOP?**
No. SICOT consulta los datos abiertos del SECOP II para contrastar la ficha,
pero el expediente oficial sigue siendo el del SECOP.

**¿Dónde quedan los datos?**
En el servidor del Centro, y la IA corre en ese mismo servidor. El único
servicio externo de por medio es el túnel de Cloudflare por el que se publica
la dirección `https://sicot.medialab-sena.com`: una conexión que sale del
servidor, sin puertos abiertos a Internet.

**¿Cuánto cuesta?**
Nada en licencias. Es una decisión del proyecto: ninguna pieza depende de una
plataforma de pago.

**¿Funciona sin internet?**
Sin internet sí, mientras haya red local contra el servidor. Sin **ninguna**
red, el supervisor puede entrar con su contraseña recordada hasta 72 horas
desde el último contacto con el servidor, ver su expediente y avanzar los
sub-pasos, las fechas de entrega, los contactos y las alertas; todo eso se
envía solo cuando vuelve la red (ADR-015). Cargar, generar y firmar documentos
sí necesitan red.

**¿La IA decide algo?**
No. Propone datos extraídos de documentos y responde preguntas. Firmar, cerrar
un sub-paso y aprobar es siempre de una persona.

**¿Qué pasa si el modelo se equivoca?**
Lo que propone se muestra para confirmar, nunca se guarda solo. Y en el
acompañamiento, las respuestas del proceso —qué falta, en qué paso va— no las
da el modelo sino el propio sistema, con los datos registrados.

**¿Está listo para producción?**
La 1.0.0 es la primera versión que se declara en producción, el 1 de diciembre
de 2026. La migración de Spring Boot (ADR-014) y el trabajo sin red (ADR-015),
que en octubre eran lo pendiente, ya están hechos. Lo que queda abierto está en
la sección 9.

---

## Dónde está todo lo demás

| Qué busca | Dónde |
|---|---|
| Cómo se usa, pantalla por pantalla | [`docs/producto/MANUAL_DE_USUARIO.md`](./MANUAL_DE_USUARIO.md) |
| Por qué se decidió algo | `docs/decisiones/` — 21 ADR |
| El proceso real, con los formatos | `docs/producto/PROCESO_REAL_EN_SICOT.md` |
| Instalar en el Centro | `INSTALACION.md` |
| Probar en otro equipo o teléfono | `docs/operacion/PROBAR_EN_OTRO_DISPOSITIVO.md` |
| La lista de prueba manual del APK | `docs/operacion/PRUEBA_MANUAL_APK.md` |
| Los endpoints de la API | `docs/api/INVENTARIO_ENDPOINTS.md` |
| El modelo de datos | `docs/operacion/MODELO_DE_DATOS.md` |
| Copias de seguridad | `docs/operacion/BACKUP_Y_RESTAURACION.md` |
