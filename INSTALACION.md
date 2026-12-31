# Instalación de SICOT

Este repositorio es el **árbol completo del proyecto**, listo para levantarlo.
Solo lleva lo versionado: no incluye `.env`, ni dependencias descargadas, ni
nada compilado. Todo eso se genera en el primer arranque.

**De dónde sacarlo.** Con `git clone`, sobre `master`, que es la rama de
producción (desde la 1.0.0, `master` es exactamente lo que está publicado):

```bash
git clone https://github.com/JuanArangoPuentes/SICOT.git sicot
```

En el servidor **tiene que ser un clon**, no una copia descargada: la
actualización automática del paso 5 trae cada versión nueva con git y se niega
a instalarse sobre una carpeta que no lo sea. Las etiquetas (`v1.0.0`…) sirven
para consultar el código de una versión concreta, no para instalar el servidor.

Para la guía de la salida a producción del 01-12-2026, paso a paso y con lo que
hay que comprobar en cada uno, vea
[`docs/operacion/SALIDA_A_PRODUCCION.md`](docs/operacion/SALIDA_A_PRODUCCION.md).

Si lo que busca es entender qué hace SICOT antes de instalarlo, empiece por
[`README.md`](README.md); esta guía asume que ya decidió montarlo.

---

## Lo que hay que tener instalado

**Para probarlo en un PC (opción A):** Docker Desktop, abierto y corriendo. Nada
más: ni Java, ni Node, ni PostgreSQL. Las tres cosas viven dentro de los
contenedores.

**En el servidor del Centro (opción B):** Linux con systemd (el del Centro es
Ubuntu 24.04), Docker Engine con el complemento `compose`, `git`, `flock` (del
paquete `util-linux`, ya viene en Ubuntu) y `gnupg` si se va a cifrar el
respaldo. Los instaladores de los pasos 4 y 5 comprueban esto y dicen qué falta.

Para desarrollar sobre el código sí hacen falta Java 25 y Node 22 — eso está en
[`backend/README.md`](backend/README.md) y [`frontend/README.md`](frontend/README.md).

---

## Opción A — Probarlo en una sola máquina

Es el entorno de desarrollo de SICOT. Desde esta carpeta:

```bash
docker compose up -d --build
```

La primera vez tarda varios minutos: compila el backend y el frontend. Cuando
termine:

| Dirección | Qué es |
| --- | --- |
| http://localhost:8443 | La aplicación |
| http://localhost:8080/swagger-ui.html | La API, documentada y navegable |
| http://localhost:8081 | Adminer, para mirar la base de datos |

Las cuentas de prueba están en [`backend/README.md`](backend/README.md). **Solo
existen en este modo** y sus contraseñas son públicas: no sirven para un
despliegue real, y el sistema está hecho para que no puedan colarse en uno.

Para apagarlo: `docker compose down`. Para apagarlo y borrar también los datos:
`docker compose down -v`.

---

## Opción B — Instalarlo en el servidor del Centro

Aquí sí hay que configurar antes de arrancar, y el sistema **se niega a arrancar
si falta algo**. Es deliberado: un servidor institucional en pie al que nadie
puede entrar, o que firma sesiones con una clave publicada en internet, es peor
que un arranque que falla diciendo qué falta.

### 1. Cree el archivo `.env`

Copie `.env.example` a `.env` en esta misma carpeta, ciérrelo para que solo su
dueño pueda leerlo y rellénelo:

```bash
cp .env.example .env && chmod 600 .env
```

El `.env` guarda en texto plano la contraseña de la base, la clave con la que se
firman las sesiones y la del correo. Sin el `chmod`, cualquier cuenta del
servidor puede leerlas (ver
[`GESTION_DE_SECRETOS.md`](docs/operacion/GESTION_DE_SECRETOS.md)).

Los valores que no puede dejar como están:

| Variable | Qué poner |
| --- | --- |
| `COMPOSE_PATH_SEPARATOR` y `COMPOSE_FILE` | Descomente las dos líneas: `:` y `docker-compose.yml:docker-compose.prod.yml`. Con ellas, todo `docker compose …` de esta carpeta usa el archivo de producción aunque no escriba los `-f` |
| `SPRING_PROFILES_ACTIVE` | `prod`, o déjela comentada. **Nunca** `dev` |
| `DB_PASSWORD` | Una contraseña nueva, no la de desarrollo |
| `JWT_SECRET` | Genérela: `openssl rand -base64 48` |
| `FIRMA_HMAC_SECRET` | Otra distinta, generada igual: `openssl rand -base64 48`. Endurece la huella de cada documento firmado. **Nunca** la misma que `JWT_SECRET`: son candados de dos cosas distintas. Sin ella, `docker compose` se niega a arrancar y lo dice |
| `SICOT_DOMINIO` | El nombre con el que se abrirá SICOT (el que el DNS del Centro resuelve a este servidor) o su IP |
| `SICOT_TLS` | `internal` (ya viene así) si ese nombre solo existe en la red del Centro, **aunque esté bajo un dominio real** como `sena.edu.co`. Solo si el nombre es público y los puertos 80 y 443 se alcanzan desde Internet, ponga un correo de contacto: Caddy pedirá entonces el certificado a Let's Encrypt. Con un correo y un nombre interno, el sitio se queda sin certificado |
| `CORS_ALLOWED_ORIGINS` | `https://` y el valor de `SICOT_DOMINIO`, **nunca** `localhost`. No añada la aplicación de escritorio ni el APK: el backend los acepta siempre |
| `SICOT_ADMIN_EMAIL` y `SICOT_ADMIN_PASSWORD` | Descomente las dos líneas: la primera cuenta de administrador (ver paso 3) |
| `RESPALDO_DIRECTORIO` | Descomente la línea: la carpeta **del servidor** donde se guardarán los respaldos. Créela antes de arrancar (`mkdir -p /ruta/a/respaldos`): sin ella el sistema no arranca (ver paso 4) |

**Opcional, la firma criptográfica de SICOT** (`FIRMA_CLAVE_PRIVADA` y, si se
quiere sello de tiempo, `FIRMA_TSA_URL`). Sin ellas SICOT arranca y firma con la
huella y el HMAC de siempre; con ellas, cada documento firmado lleva además una
firma que un tercero puede comprobar sin SICOT. Cómo generar la clave, dónde
guardar la copia y cómo rotarla está en
[`docs/operacion/FIRMA_CRIPTOGRAFICA.md`](docs/operacion/FIRMA_CRIPTOGRAFICA.md).
Guarde la copia de la clave **fuera del servidor**: si se pierde, lo firmado
sigue verificándose, pero lo nuevo ya no se firma con la misma clave.

`VITE_API_URL` no se toca en el servidor: `docker-compose.prod.yml` lo deja
vacío a propósito, porque el proxy sirve la aplicación y la API desde la misma
dirección. Lo que escriba en el `.env` para esa variable no se usa.

El aviso que recibe un supervisor al ser designado (paso 1 del proceso real)
lleva el enlace para descargar SICOT y la dirección que debe escribir en
Configuración al abrirlo por primera vez. La dirección sale sola de
`SICOT_DOMINIO` (`https://` y el dominio). El enlace apunta por defecto a la
última versión publicada en GitHub; si el Centro distribuye el instalador desde
otro sitio, defina `SICOT_ENLACE_DESCARGA_SUPERVISOR` en el `.env` con esa
dirección.

Lo de `COMPOSE_FILE` no es comodidad. Sin él, un comando escrito deprisa sin
los `-f` —el de rotar un secreto en plena filtración, por ejemplo— recrea el
backend con el archivo de desarrollo: o no arranca, o arranca en `dev` con el
secreto de sesión publicado en el repositorio, y en los dos casos con el puerto
8080 abierto en claro fuera del proxy. Compruébelo antes de seguir:
`docker compose config --services` tiene que listar `proxy`.

### 2. Levántelo con el archivo de producción

```bash
docker compose up -d --build
```

Con el `COMPOSE_FILE` del paso 1 es lo mismo que
`docker compose -f docker-compose.yml -f docker-compose.prod.yml up -d --build`.

Frente a la opción A, esto cambia cuatro cosas: PostgreSQL deja de publicar su
puerto al exterior, Adminer no arranca, Ollama corre en su propio contenedor
(ver [«Sobre el asistente de IA»](#sobre-el-asistente-de-ia)) y un proxy Caddy
termina TLS delante de todo (ver
[`docs/decisiones/ADR-009-terminacion-tls.md`](docs/decisiones/ADR-009-terminacion-tls.md)).

### 3. Entre y cambie la contraseña

Con la base vacía, el backend crea la cuenta que declaró en `SICOT_ADMIN_*`.
Entre con ella y **cámbiela**: menú de su usuario (arriba a la derecha) →
**Cambiar contraseña**. Cree enseguida, desde *Usuarios*, una **segunda cuenta
de ADMINISTRADOR** para otra persona de confianza: con una sola, si esa
contraseña se pierde no queda nadie que pueda restablecerla desde SICOT (ver
[`CUANDO_ALGO_FALLA.md`](docs/operacion/CUANDO_ALGO_FALLA.md)). Cualquier cuenta, de cualquier rol, cambia la suya así;
al hacerlo se cierran sus sesiones en otros equipos. «Resetear clave», en
*Usuarios*, es otra cosa: el administrador le asigna a **otra** persona una
contraseña temporal al azar. Después retire
esas dos variables del `.env`: solo se usan cuando no hay ningún usuario, y
Compose sigue funcionando sin ellas (actualizar, ver logs, sacar la raíz de la
CA para los teléfonos).

### 4. Programe el respaldo

Esto no es opcional. `scripts/respaldo-sicot.sh` está probado, y este paso lo
deja corriendo solo:

```bash
sudo ./scripts/instalar-respaldo.sh /ruta/a/respaldos
```

Instala `sicot-respaldo.timer`, hace un respaldo en ese momento para no esperar
a la primera cita, y avisa si el usuario dueño del clon no puede usar Docker o
si quedó una línea vieja en el `crontab`.

**Por qué un temporizador y no la línea del `crontab` que pedía este manual
hasta el 11-11-2026.** Ese día se revisó el servidor del Centro y llevaba
**seis días sin un solo respaldo**, con el cron activo y la línea bien escrita.
La causa no era el script: era que ese equipo **está apagado a las 02:00**. Se
prende por la mañana y se apaga por la noche, y cron, cuando pierde una cita
porque la máquina no estaba, no la recupera: la salta y espera al día
siguiente, para siempre. `Persistent=true` sí la recupera: al encender, si la
cita se perdió, el respaldo corre enseguida. Es el mismo mecanismo por el que
la actualización automática del paso 5 sí funcionaba en ese servidor mientras
el respaldo no.

La carpeta tiene que ser la misma `RESPALDO_DIRECTORIO` del paso 1. La cita se
lee en la hora del servidor, así que conviene que `timedatectl` diga la del
Centro y no UTC: si no, el respaldo de «las 2» corre a las 21:00 de Bogotá.
El backend ve esa carpeta en solo lectura y, al arrancar y **cada tres horas**,
avisa en el log si el respaldo más reciente supera las 24 horas comprometidas,
o si no hay ninguno. (Comprobaba a las 04:00 hasta el 11-11-2026, y resultó
tener el mismo defecto que el cron: a esa hora el equipo está apagado.) Hasta
que se haga el primero, ese aviso de «no hay NINGÚN respaldo» es correcto:
describe exactamente lo que está pasando.

Por eso `RESPALDO_DIRECTORIO` es obligatoria y el despliegue de producción no
arranca sin ella. Antes era opcional y, además, Compose no se la pasaba al
backend: aunque se definiera, el sistema avisaba de que faltaba y no vigilaba
nada. El compromiso de recuperación quedaba siendo una intención.

**Cifre el respaldo.** El volcado es la base entera, con datos personales (Ley
1581 de 2012). Defina en el `.env` `SICOT_RESPALDO_GPG_DESTINATARIO` (clave
pública, recomendado) o `SICOT_RESPALDO_GPG_CLAVE_ARCHIVO`: el script las lee
de ahí tanto en el respaldo diario como en el previo a cada actualización. La
clave pública va en los dos llaveros, el del dueño del clon y el de root
(`sudo gpg --import …`), porque esos dos respaldos los corren usuarios
distintos. Y si hay otro disco o equipo, `SICOT_RESPALDO_DESTINO_REMOTO` para
la copia fuera del servidor.

El detalle de restauración, del cifrado y de la copia remota está en
[`docs/operacion/BACKUP_Y_RESTAURACION.md`](docs/operacion/BACKUP_Y_RESTAURACION.md).
Ahí está también lo que este respaldo **no** cubre y hay que guardar aparte, una
vez y fuera del servidor: el `.env` y la autoridad de certificados de Caddy.
Sin esa autoridad, un servidor reinstalado genera otra, y ningún teléfono ni
equipo de escritorio vuelve a conectar hasta instalarle la nueva.

### 5. Déjelo actualizarse solo

```bash
sudo ./scripts/instalar-auto-actualizacion.sh
```

Desde ese momento el servidor mira cada diez minutos si `master` avanzó y, si
avanzó, respalda, reconstruye y comprueba que SICOT quedó sano; si no quedó
sano, vuelve solo a la versión anterior. Nadie tiene que entrar a hacer
`git pull`.

Antes de esto, el servidor se quedaba atrás sin que nada lo dijera: el 10 de
noviembre de 2026 servía la 0.8.0 con la 0.9.0 publicada tres días antes. El
detalle, y cómo mirarlo o pararlo, está en
[`docs/operacion/ACTUALIZACION_AUTOMATICA.md`](docs/operacion/ACTUALIZACION_AUTOMATICA.md)
y el porqué en [ADR-017](docs/decisiones/ADR-017-actualizacion-automatica.md).

### Publicarlo por un túnel de Cloudflare (opcional)

Sirve cuando el servidor no puede abrir los puertos 80 y 443 a Internet, o el
nombre de SICOT no está en el DNS del Centro, pero sí hay un dominio gestionado
en Cloudflare. El conector corre como un contenedor más de SICOT
(`docker-compose.tunel.yml`) y abre una conexión **saliente**. Desde fuera se
entra por `https://<SICOT_DOMINIO>` con el certificado público de Cloudflare,
así que **ni los teléfonos ni los equipos de escritorio tienen que instalar la
raíz de Caddy**. Es gratuito.

**No instale `cloudflared` en el equipo** con el comando que propone el panel.
`cloudflared service install` escribe siempre el mismo servicio del sistema
(`cloudflared.service`) y choca con cualquier otro túnel del servidor. Además,
el paquete apt reemplaza el binario que esos otros túneles usan. Aquí solo hace
falta la clave del túnel.

1. **En el panel de Cloudflare:** *Networking → Tunnels → Create a tunnel*.
   Póngale nombre (por ejemplo `sicot`) y copie la clave: es lo que va después
   de `--token` (o de `service install`) en el comando que muestra la página.
   El identificador del túnel se crea al abrir esa página: no la abra en otro
   equipo para copiar la clave, porque crearía otro túnel.
2. **En el `.env` del servidor:**

   | Variable | Valor |
   | --- | --- |
   | `COMPOSE_FILE` | `docker-compose.yml:docker-compose.prod.yml:docker-compose.tunel.yml` |
   | `SICOT_TUNEL_TOKEN` | La clave del paso anterior |
   | `SICOT_DOMINIO` | El nombre público, por ejemplo `sicot.medialab-sena.com` |
   | `SICOT_TLS` | `internal`. El certificado público lo pone Cloudflare; el de Caddy solo cifra el tramo dentro del servidor |
   | `CORS_ALLOWED_ORIGINS` | `https://` y el mismo nombre |
   | `SICOT_PUERTO_HTTP` y `SICOT_PUERTO_HTTPS` | Solo si el 80 o el 443 ya son de otro programa, por ejemplo `127.0.0.1:8090` y `127.0.0.1:8443` |

3. **Arranque** con `docker compose up -d` y mire el conector:
   `docker compose logs tunel`. Tiene que decir `Registered tunnel connection`
   (normalmente cuatro veces). En ese momento el panel muestra el conector
   conectado y se activa **Continue**.
4. **La ruta, en el panel:** *Routes → Add route → Published application*:

   | Campo | Valor |
   | --- | --- |
   | Subdomain y Domain | Los de `SICOT_DOMINIO` |
   | Path | Vacío |
   | Service URL | `https://sicot-proxy:443` |
   | *Additional application settings → TLS → Origin Server Name* | El mismo `SICOT_DOMINIO` |
   | *Additional application settings → TLS* | Active la opción que desactiva la verificación del certificado (*No TLS Verify*) |

   `https` y no `http`: Caddy responde al `http` con una redirección a `https`,
   y por el túnel eso es un bucle. La verificación se desactiva porque el
   certificado de Caddy es de su autoridad local; ese tramo no sale del
   servidor. No toque los registros DNS que ya existan en el dominio: la ruta
   crea el suyo.
5. **Compruébelo** desde fuera del Centro (un teléfono con datos móviles):
   `https://<SICOT_DOMINIO>` tiene que abrir sin aviso de certificado. Desde
   el servidor, `curl -s https://<SICOT_DOMINIO>/actuator/health` responde
   `{"status":"UP"}`. En el APK y en la aplicación de escritorio, la dirección
   de *Configuración → Servidor* es esa misma.

6. **Fuerce `https` en el borde.** En el panel: *SSL/TLS → Edge
   Certificates → **Always Use HTTPS***. Sin esto, `http://<SICOT_DOMINIO>`
   **sirve SICOT en texto claro** hasta Cloudflare: el proxy del servidor sí
   redirige, pero el borde contesta antes y nadie llega a ese redirect.
   Comprobado el 10-11-2026 contra el servidor real: `http://` devolvía 200 con
   la aplicación entera, y la API respondía por el mismo camino. La cabecera
   `Strict-Transport-Security` que emite Caddy solo protege a quien ya entró una
   vez por `https`, así que no cubre la primera visita de un supervisor que
   escriba el nombre a secas. Es la misma clase de fallo que ADR-009 vino a
   cerrar, reaparecida un escalón más afuera.

Dos cosas que conviene saber:

- **La IP de cada persona sigue llegando al backend.** El conector tiene una IP
  fija y es el único en quien confía Caddy para leer `X-Forwarded-For`
  (cabecera del `Caddyfile`). Sin eso, el límite de intentos fallidos por
  origen vería a todo Internet como un solo equipo y, con veinte errores de
  cualquiera, nadie podría entrar durante quince minutos. Si la red del túnel
  choca con otra de Docker (`Pool overlaps` al arrancar), cambie las tres
  variables `SICOT_TUNEL_*` del `.env.example`; no quite la IP fija.
- **Si el servidor pierde Internet, nadie llega a él**, tampoco desde la red
  del Centro, porque el nombre apunta a Cloudflare. Las aplicaciones de
  escritorio y el APK siguen trabajando sin red (ADR-015) y envían los cambios
  al volver la conexión.

**Para cambiar la clave** (si se filtró, o al entregar el servidor): en el
panel, el túnel → *Overview → Refresh token*. Ponga la nueva en
`SICOT_TUNEL_TOKEN` y ejecute `docker compose up -d tunel`. La anterior deja de
abrir conexiones nuevas.

---

## Sobre el asistente de IA

El copiloto usa **Ollama** corriendo en la misma máquina, gratuito y sin enviar
nada fuera. Es **opcional**: sin el modelo, SICOT funciona completo y las
funciones de IA responden con un error honesto en vez de fingir.

**En el servidor (opción B)** Ollama ya viene: `docker-compose.prod.yml` lo
levanta en su propio contenedor, sin puertos abiertos a la red. Solo falta
descargar el modelo, una vez (unos 5 GB; queda guardado en un volumen):

```bash
docker compose exec ollama ollama pull qwen2.5:7b
```

No instale Ollama aparte en el servidor para SICOT: en Linux, el backend en
Docker no alcanzaría un Ollama instalado como servicio, y la forma rápida de
arreglarlo (`OLLAMA_HOST=0.0.0.0`) deja la IA abierta, sin contraseña, a toda la
red del Centro. Cuente con unos 8 GB de memoria libres para la IA, además de lo
que usa el resto de SICOT.

**En la opción A**, instale [Ollama](https://ollama.com) en el propio equipo y
descargue el modelo con `ollama pull qwen2.5:7b`.

El nombre del modelo tiene que coincidir con `OLLAMA_MODEL` del `.env`
(`qwen2.5:7b` en `.env.example`). Si descarga otro, cambie también esa línea.
Los tiempos de espera y la memoria que retiene el modelo se ajustan en el mismo
`.env`: están comentados en `.env.example`.

Dos cosas medidas que conviene saber antes de prometerle nada a nadie:

- Sobre CPU, **la primera pregunta sobre un contrato tarda más de dos minutos**.
  Las siguientes sobre el mismo contrato bajan a segundos, porque el contexto
  queda cacheado — y la aplicación lo precalienta al abrir el contrato para que
  esa espera ocurra mientras el supervisor lee la ficha.
- Las preguntas de «¿en qué paso voy?» **no pasan por el modelo**: se responden
  con los datos del contrato, al instante y sin posibilidad de equivocarse.

El porqué de las dos decisiones, con las mediciones, está en
[`docs/decisiones/ADR-006-modelo-de-ia.md`](docs/decisiones/ADR-006-modelo-de-ia.md).

---

## Si algo no arranca

| Síntoma | Dónde mirar |
| --- | --- |
| El backend no arranca y el log habla de `JWT_SECRET` | Falta esa variable en el `.env`, o no es Base64 de 32 bytes |
| `docker compose` dice «Defina FIRMA_HMAC_SECRET en el .env» | Falta esa variable: vea la tabla del paso 1 |
| El backend no arranca y el log habla de la clave de firma | `FIRMA_CLAVE_PRIVADA` no es una clave EC P-256 o RSA de al menos 2048 bits en Base64 de una línea; el mensaje dice qué tipos sirven. Si no la necesita, déjela vacía |
| El backend no arranca y el log habla de migraciones | Una migración falló a medias o su checksum cambió. **No borre nada.** Guarde `docker compose logs backend > migracion.log` y siga [`docs/operacion/BACKUP_Y_RESTAURACION.md`](docs/operacion/BACKUP_Y_RESTAURACION.md): la base sigue ahí y el respaldo del paso 4 permite volver atrás |
| La aplicación carga pero no muestra nada | El cortafuegos bloquea 443 o 80, los dos únicos puertos que publica el proxy. `VITE_API_URL` no es la causa en el servidor: en producción va vacío a propósito |
| Las funciones de IA dan 503 | El log del backend lo dice al arrancar. «NO está descargado»: falta el `pull` de arriba, o `OLLAMA_MODEL` no coincide con lo descargado. «No se pudo consultar el catálogo»: el backend no alcanza a Ollama (`docker compose ps ollama` en el servidor) |

Para ver qué pasa: `docker compose ps` y `docker compose logs -f backend`.

En el servidor del Centro **nunca** se usa `docker compose down -v`: esa `-v`
borra el volumen con los contratos, los documentos firmados y la auditoría. Solo
tiene sentido en la opción A, donde los datos son de prueba. Para reiniciar
servicios en producción basta `docker compose restart` o `down` sin `-v`.

---

## La aplicación de escritorio del supervisor

Este paquete monta el **servidor**. El supervisor no lo necesita, y tampoco está
obligado a instalar nada: puede entrar con el navegador de cualquier equipo.
Desde ahí mismo se instala en iPhone, Mac, Linux, Windows y Android (la pantalla
de acceso lo explica en **Instalar SICOT en este equipo**). Para que el
navegador ofrezca instalarla, el servidor tiene que estar por `https://`.

Quien prefiera la aplicación propia tiene un archivo por sistema en la página de
versiones:

| Sistema | Archivo | Se actualiza sola |
| --- | --- | --- |
| Windows | `SICOT_<versión>_x64-setup.exe` | Sí |
| Mac (procesador de Apple o Intel) | `SICOT_<versión>_universal.dmg` | No: avisa y da el enlace |
| Linux de 64 bits | `SICOT_<versión>_amd64.AppImage` o `SICOT_<versión>_amd64.deb` | No: avisa y da el enlace |

Los de Mac y Linux los compila un flujo aparte después de publicar la versión
(`.github/workflows/escritorio-mac-y-linux.yml`), así que aparecen unos minutos
más tarde y no están en las versiones anteriores a ese flujo. **Todavía no se
han probado en un equipo real.**

Esa aplicación es la misma SICOT en su propia ventana, y habla con el servidor
que usted acaba de montar. **Trabaja también sin red** desde la v0.8.0
([`ADR-015`](docs/decisiones/ADR-015-trabajo-sin-conexion-del-supervisor.md),
que sustituye lo que decía ADR-001): guarda una copia de lo que el supervisor
vio con conexión, deja entrar con la contraseña recordada durante 72 horas y
envía los cambios al volver la red. Firmar, generar y cargar documentos siguen
exigiendo conexión con el servidor.

Los instaladores publicados traen la dirección del servidor oficial
(`https://sicot.medialab-sena.com`). Si este servidor es otro, dígale al
supervisor **su dirección**: la escribe una vez en *Configuración → Servidor*, y
esa manda sobre la que trae el instalador.

Windows advertirá de un «editor desconocido» al instalarlo. Es esperable: el
instalador todavía no está firmado con un certificado de código, que es de
pago. Se continúa con *Más información → Ejecutar de todas formas*.

**En Mac**, la primera vez el sistema dice que no puede comprobar la aplicación:
no está registrada ante Apple, que también es de pago. Cierre ese aviso, abra
*Ajustes del Sistema → Privacidad y seguridad* y pulse **Abrir de todos modos**
junto a SICOT. Solo se hace una vez.

**En Linux**, el `.deb` se abre con el instalador de programas. El `.AppImage` no
se instala: en sus propiedades, permita ejecutarlo como programa y ábralo.

**Si el servidor usa el certificado propio de Caddy** (el caso más probable en
un Centro, ver ADR-009), el equipo del supervisor tiene que confiar en él, igual
que el teléfono. La aplicación de escritorio usa el almacén de certificados de
Windows y, a diferencia de un navegador, no muestra una página de advertencia
que aceptar: sin la raíz instalada, el acceso falla y SICOT lo dice. Una vez por
equipo, con el archivo `raiz-sicot.crt` del apartado del teléfono:

- doble clic en el archivo → **Instalar certificado** → **Usuario actual** →
  **Colocar todos los certificados en el siguiente almacén** → **Entidades de
  certificación raíz de confianza** → Aceptar el aviso de seguridad; o
- en PowerShell, sin permisos de administrador:
  `certutil -user -addstore Root raiz-sicot.crt`.

Después se cierra y se vuelve a abrir SICOT. Con un dominio con certificado
público, nada de esto hace falta, y tampoco si el servidor se publica por el
túnel de Cloudflare (ver «Publicarlo por un túnel de Cloudflare»).

Para probar la aplicación en otro computador de la misma red contra el portátil
de desarrollo (sin certificado, por `http://`), ver
[`docs/operacion/PROBAR_EN_OTRO_DISPOSITIVO.md`](docs/operacion/PROBAR_EN_OTRO_DISPOSITIVO.md).

Para compilarlo usted mismo, el empaquetado vive en `frontend/src-tauri/` y
está documentado en [`README.md`](README.md); exige la cadena de Rust y las
*Build Tools* de Visual Studio, que este paquete no necesita.

## SICOT en el teléfono

**Estado desde la versión 0.4.0: hay una aplicación de Android instalable, firmada
y publicada en esta misma página de versiones.** Se probó el trabajo completo del
supervisor dentro de ella —entrar, bandeja, contrato, copiloto, descargar un acta
firmada, exportar registros— en un emulador de Android 15. Lo que no se ha hecho
todavía es probarla en un teléfono de verdad, y conviene decirlo así antes de
prometerle nada a nadie.

La otra forma sigue valiendo: **abrir SICOT en el navegador del teléfono**,
apuntando a la dirección del servidor del Centro. **En iPhone y iPad es la única
manera**: en Safari, botón Compartir → *Añadir a pantalla de inicio*, y SICOT
queda con su icono. Tampoco esto se ha probado aún en un iPhone real.

### Para el supervisor: instalarla

1. Descargue `SICOT_<versión>_android-arm64.apk` de la versión publicada.
2. Ábralo. Android pedirá permiso para **instalar aplicaciones de fuentes
   desconocidas** desde el navegador o el gestor de archivos: concédalo para esa
   aplicación. Play Protect puede avisar de que no conoce la aplicación; es
   esperable, porque no se publica en Google Play (ADR-013), y es el mismo tipo
   de aviso que el de «editor desconocido» del instalador de escritorio.
3. Al abrir SICOT, pulse la dirección que aparece junto a **Servidor:**, al pie
   de la pantalla de acceso, y escriba la dirección `https://…` del servidor de
   su Centro. Su área de sistemas se la dará.

Las actualizaciones se instalan encima, sin desinstalar, y conservan la
dirección del servidor. Eso funciona porque todas las versiones van firmadas con
la misma llave; el porqué está en
[`ADR-013`](docs/decisiones/ADR-013-firma-y-distribucion-del-apk.md).

### Para el área de sistemas: el certificado del Centro

Con `SICOT_TLS=internal` —el valor por defecto, y el caso más probable en un
Centro—, Caddy cifra con un certificado de su propia autoridad local. Un navegador pide confiar en él una vez. **La aplicación no:
sin instalar esa autoridad en el teléfono, no podrá conectarse**, y lo dirá en
la pantalla de acceso.

1. Saque la raíz de Caddy del servidor:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.prod.yml \
     cp proxy:/data/caddy/pki/authorities/local/root.crt ./raiz-sicot.crt
   ```
2. Pásela al teléfono (cable, correo institucional, memoria USB).
3. En el teléfono: **Ajustes → Seguridad y privacidad → Más ajustes de seguridad
   → Cifrado y credenciales → Instalar un certificado → Certificado de CA**.
   Android avisará de que «sus datos no serán privados» y pedirá el bloqueo de
   pantalla: es el aviso estándar de cualquier certificado de organización. Elija
   el archivo.
4. Queda en *Credenciales de confianza → Usuario*.

Solo hay que hacerlo una vez por teléfono. Si el Centro tiene un nombre público
y `SICOT_TLS` con un correo (certificado de Let's Encrypt), nada de esto hace
falta.

**El nombre del servidor importa.** Desde el 15-12-2026 el APK oficial acepta
una autoridad instalada en el teléfono solo para servidores cuyo nombre termina
en `.internal`, `.local`, `.home.arpa` o `.test` —nombres reservados a redes
privadas, que no existen en Internet—. Para cualquier otro nombre, el servidor
oficial incluido, solo confía en las autoridades del sistema: así una autoridad
instalada en el teléfono (la de un antivirus, la de una red de hotel) no puede
interceptar la conexión con el servidor oficial. Con `SICOT_TLS=internal`, dé al
servidor en el DNS del Centro un nombre como `sicot.centro.internal` y ponga ese
mismo nombre en `SICOT_DOMINIO`. Con una IP o con un nombre bajo un dominio real
(`sicot.algo.sena.edu.co`) y la autoridad de Caddy, el APK oficial no se
conectará; use entonces un certificado público, o el navegador del teléfono. El
porqué está en `frontend/src-tauri/gen/android/app/src/main/res/xml/network_security_config.xml`.

### Lo que no hay, y por qué

| Qué falta | Por qué |
| --- | --- |
| Publicación en Google Play | Exige una cuenta de pago a nombre de alguien: decisión institucional, prohibida por ADR-012 sin ella |
| Teléfonos de 32 bits | Se publica para arm64, que cubre los teléfonos de los últimos años |
| Aplicación de iPhone en la App Store | Exige un programa de desarrollador de pago. En su lugar, SICOT se instala desde Safari |
| Firmar, generar o cargar documentos sin conexión | Desde la v0.8.0 el resto del trabajo del supervisor sí se hace sin red y se envía al volver (ADR-015); estas tres acciones no, porque el documento y su firma los produce el servidor |
| Seguir esperando al copiloto con la aplicación cerrada | Android corta las conexiones de las aplicaciones en segundo plano. Si el supervisor sale mientras el copiloto piensa, SICOT lo dice y vuelve a preguntar al volver |

### Dos avisos que ahorran diagnósticos difíciles

**`http://` no funciona en la aplicación.** Android bloquea el tráfico sin cifrar
en las compilaciones de publicación. La aplicación lo avisa en cuanto se escribe
una dirección `http://`, antes de intentar nada.

**«No se pudo conectar con el servidor» con una dirección `https://`** casi
siempre es el certificado del apartado anterior sin instalar. La propia pantalla
de acceso lo indica.

La lista de comprobación manual antes de publicar una versión —lo que las
pruebas automáticas no pueden ver en un teléfono— está en
[`docs/operacion/PRUEBA_MANUAL_APK.md`](docs/operacion/PRUEBA_MANUAL_APK.md).
