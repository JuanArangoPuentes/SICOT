# Salida a producción de la 1.0.0

Guía para el **01-12-2026**, con el servidor del Centro (`servidorMedialab`)
encendido. Cada paso dice qué hacer, **qué tiene que verse** para seguir y qué
hacer si no se ve. Está escrita para seguirla en orden y marcar cada casilla.

Todo lo que no necesitaba el servidor quedó hecho el 30-11-2026 en la rama
`release/v1.0.0` (ver [`docs/versiones/v1.0.0.md`](../versiones/v1.0.0.md)).

> **Lo que conviene tener presente todo el día.** El servidor se actualiza solo:
> cada diez minutos mira `master` y, si avanzó, respalda, reconstruye y
> comprueba que SICOT quedó sano; si no quedó sano, **vuelve solo** a la versión
> anterior ([`ACTUALIZACION_AUTOMATICA.md`](ACTUALIZACION_AUTOMATICA.md)). Por
> eso la salida a producción **es** la fusión a `master`: no hay un «desplegar»
> aparte. Y por eso esa fusión se hace hoy, con el servidor prendido y alguien
> mirando, y no ayer.

---

## 0. Antes de fusionar: el servidor está sano y al día

Desde el servidor (o pidiéndoselo a su sesión de Claude):

```bash
cd ~/sicot
docker ps --format '{{.Names}}\t{{.Status}}' | grep sicot-
systemctl list-timers sicot-auto-actualizar.timer sicot-respaldo.timer
tail -n 20 /var/log/sicot-auto-actualizar.log
ls -lt ~/sicot-respaldos | head -3
df -h ~ | tail -1
timedatectl | grep 'Time zone'
```

- [ ] Los seis contenedores `sicot-*` dicen `Up … (healthy)` (o `Up` los que no
      tienen comprobación de salud).
- [ ] Los dos temporizadores tienen una próxima ejecución programada.
- [ ] El registro del auto-actualizador no termina en `ABORTADO` ni en
      `VUELTA ATRÁS`.
- [ ] Hay un respaldo de hoy (el temporizador lo pone al día al encender, con
      unos minutos de margen).
- [ ] Queda espacio en disco de sobra (más de 20 GB libres: la reconstrucción
      de imágenes los necesita por un rato).
- [ ] El respaldo previo a cada despliegue va a la misma carpeta que el diario.
      El auto-actualizador usa `/var/backups/sicot` si se instaló sin
      `SICOT_RESPALDOS`, y esa carpeta no la vigila el backend:
      `grep SICOT_RESPALDOS /etc/systemd/system/sicot-auto-actualizar.service`
      y `ls -lt /var/backups/sicot 2>/dev/null | head -3`. Si es otra carpeta,
      reinstalarlo con `sudo SICOT_RESPALDOS=$HOME/sicot-respaldos ./scripts/instalar-auto-actualizacion.sh`
      (es idempotente).
- [ ] La zona horaria es `America/Bogota`. Si dice UTC, el respaldo «de las
      02:00» corre a las 21:00 de Bogotá: `sudo timedatectl set-timezone America/Bogota`.

Si algo de esto falla, se arregla **antes** de fusionar:
[`CUANDO_ALGO_FALLA.md`](CUANDO_ALGO_FALLA.md).

## 1. Tres pendientes del servidor que se arrastran desde noviembre

Los encontró la revisión del 17-11-2026 y los tres necesitan `sudo`, así que
los corre Juan. Compruebe primero si siguen pendientes.

- [ ] **La línea vieja del respaldo en el `crontab`.** El respaldo ya lo hace
      `sicot-respaldo.timer`; la línea `0 2 * * *` del `crontab` de `medialab`
      sobra (era la única línea de ese `crontab`):

      ```bash
      crontab -l
      crontab -l > ~/sicot-crontab-antes-de-quitar-respaldo.txt && crontab -r
      ```

- [ ] **`SICOT_ADMIN_EMAIL` y `SICOT_ADMIN_PASSWORD` siguen en el `.env`.**
      Solo se usan con la tabla de usuarios vacía, y ya tiene cuentas. Bórrelas
      del `.env` (no hace falta reiniciar nada).

- [ ] **La contraseña de la base no es la de desarrollo.** El código de la 1.0.0
      todavía no lo comprueba al arrancar (pendiente B10 de la auditoría),
      precisamente para no tumbar el despliegue si lo fuera. Mírelo sin
      imprimirla: `grep -c '^DB_PASSWORD=sicot_dev_password$' ~/sicot/.env`
      tiene que dar `0`. Si da `1`, cambiarla exige hacerlo a la vez en la base
      (`docker exec -it sicot-db psql -U sicot -d sicot -c "ALTER USER sicot PASSWORD '…'"`)
      y en el `.env`, y recrear el backend; ver
      [`GESTION_DE_SECRETOS.md`](GESTION_DE_SECRETOS.md).

- [ ] **`gh` no está instalado.** Sin él, cuando un despliegue falla y vuelve
      atrás, el auto-actualizador no puede abrir la incidencia en GitHub y el
      aviso se queda en el registro. O se instala y se autentica
      (`sudo apt-get install -y gh && gh auth login`), o se acepta mirar el
      registro a mano después de cada fusión (paso 3).

## 2. Recomendado: cifrar el respaldo

El respaldo es la base entera, con datos personales (Ley 1581 de 2012), y hoy
se guarda en claro. Desde la 1.0.0 el script lee la configuración del `.env`
del clon, como siempre dijo el manual
([`BACKUP_Y_RESTAURACION.md`](BACKUP_Y_RESTAURACION.md)).

La forma más simple, con frase de paso:

```bash
sudo install -d -m 700 -o medialab /etc/sicot
sudo sh -c 'openssl rand -base64 32 > /etc/sicot/respaldo.pass'
sudo chmod 600 /etc/sicot/respaldo.pass && sudo chown medialab /etc/sicot/respaldo.pass
echo 'SICOT_RESPALDO_GPG_CLAVE_ARCHIVO=/etc/sicot/respaldo.pass' >> ~/sicot/.env
```

- [ ] **Guarde una copia de la frase fuera del servidor** (en el gestor de
      contraseñas de Juan). Sin ella, ningún respaldo cifrado se puede
      restaurar.
- [ ] Haga **después de la fusión** (paso 3) un respaldo a mano y compruebe que
      sale `.dump.gpg`: `sudo systemctl start sicot-respaldo.service && ls -lt ~/sicot-respaldos | head -2`.
      Antes de la fusión el script del servidor todavía es el de la 0.10.0 y no
      lee el `.env`.

Si prefiere clave pública, la guía está en el mismo documento; la clave va en
**los dos** llaveros (el de `medialab` y el de root).

## 3. Fusionar y dejar que se despliegue

1. [ ] En GitHub, el PR de `release/v1.0.0` hacia `master` tiene **todos los
       chequeos en verde**.
2. [ ] Fusionarlo (botón *Merge pull request*).
3. [ ] En el servidor, no esperar los diez minutos:

       ```bash
       sudo systemctl start sicot-auto-actualizar.service
       tail -f /var/log/sicot-auto-actualizar.log
       ```

   Tiene que verse, en este orden: `INICIO`, `RESPALDO hecho`, la
   reconstrucción y un final sin `VUELTA ATRÁS`. La primera reconstrucción de
   la 1.0.0 tarda varios minutos (backend y frontend se compilan desde cero).

4. [ ] La base quedó en la migración 27 (V25, cierre de sesión real; V26, el
       origen AGENTE en la bitácora; V27, el rastro de accesos, los hechos de
       seguridad y las muestras de rendimiento del informe semanal; las tres
       solo añaden tablas, columnas o índices). La V25 a la V27 pudieron haber
       llegado ya con el #199, que se fusionó a `master` el 01-12-2026:

       ```bash
       docker exec sicot-db psql -U sicot -d sicot -c \
         "select version, success from flyway_schema_history order by installed_rank desc limit 3;"
       ```

**Si vuelve atrás solo:** el registro dice por qué. El servidor sigue sirviendo
la 0.10.0 y los datos están intactos (Flyway corre al arrancar, y si el arranque
falla no hay migración a medias que valga: hay un respaldo de un minuto antes).
Diagnosticar con `docker logs sicot-backend --tail 200`, arreglar en una rama,
fusionar el arreglo y reintentar con `sudo SICOT_FORZAR=1 ./scripts/auto-actualizar-sicot.sh`.

## 4. Comprobar desde fuera

```bash
curl -s https://sicot.medialab-sena.com/actuator/health
```

- [ ] Responde `{"status":"UP"}`.
- [ ] La pantalla de acceso de `https://sicot.medialab-sena.com` dice **SICOT v1.0.0**.
- [ ] Entra una cuenta de cada rol (ADMINISTRADOR, GESTION, SUPERVISOR) y ve
      su panel. Ninguna franja de avisos de salud en rojo.
- [ ] Desde el panel de un supervisor, el Copiloto responde a una pregunta
      sobre un contrato (la primera respuesta puede tardar: el modelo se
      carga en memoria).

## 5. Publicar la versión: instalador de Windows y APK

Con `master` desplegado y sano:

1. [ ] *Actions → Publicar escritorio → Run workflow*, con `v1.0.0`. El flujo
       crea la etiqueta sobre `master`, compila y firma el instalador, crea la
       versión de GitHub con las notas de
       [`docs/versiones/v1.0.0.md`](../versiones/v1.0.0.md) y adjunta el `.exe`,
       el `.msi`, la firma y el `latest.json`.
2. [ ] *Actions → Publicar APK → Run workflow*, con `v1.0.0`. (Una versión
       creada por otro flujo no dispara este flujo sola: GitHub no encadena
       flujos lanzados con su propio token.) Adjunta el APK oficial firmado.
       El de pruebas en red local queda como artefacto del flujo, no en la
       versión (desde el 15-12-2026).
3. [ ] La versión `v1.0.0` queda marcada como **Latest** y trae:
       `SICOT_1.0.0_x64-setup.exe`, su `.sig`, `SICOT_1.0.0_x64_es-ES.msi`,
       `latest.json` y `SICOT_1.0.0_android-arm64.apk`. Si la versión
       publicada ya trae el `…-pruebas-red-local.apk`, bórrelo de la versión:
       es depurable y no debe estar al alcance de los supervisores.
4. [ ] Opcional: adjuntar a mano `documentos-de-prueba-SICOT.zip` (el de la
       0.9.0 sirve tal cual) si se van a hacer pruebas con contratos ficticios.

## 6. Los equipos de los supervisores

- [ ] **Escritorio con la 0.10.0:** al abrir SICOT aparece la franja verde de
      actualización y queda en la 1.0.0 sin hacer nada más. Compruébelo en un
      equipo antes de dar el día por cerrado.
- [ ] **Escritorio con la 0.9.0 o anterior:** no traen el actualizador; hay que
      instalarles el `SICOT_1.0.0_x64-setup.exe` encima, una última vez.
- [ ] **Android:** la aplicación avisa de que hay versión nueva y da el enlace;
      instalar el APK exige la autorización del dueño del teléfono.

## 7. La prueba en un teléfono real

La prueba manual del APK ([`PRUEBA_MANUAL_APK.md`](PRUEBA_MANUAL_APK.md)) es la
compuerta que el proyecto se puso antes de publicar. Con la 1.0.0 instalada en
un teléfono real, recorrer y anotar con fecha:

- [ ] Los puntos **18 a 21** (sin red con la aplicación cerrada, entrada sin red
      con la contraseña recordada, propagación entre teléfono y computador,
      cambiar la contraseña desde el teléfono), que nunca se han recorrido.
- [ ] Repetir el **7, el 11 y el 17** (la respuesta en vivo del Copiloto), que
      solo se recorrieron en el emulador.

## Si hay que volver atrás a mano

El auto-actualizador vuelve atrás solo si la 1.0.0 no queda sana. Si queda sana
pero aparece un fallo grave que obliga a volver a la 0.10.0:

1. En GitHub, **revertir la fusión** en `master` (botón *Revert* del PR). El
   servidor despliega el revertido en la siguiente vuelta, como cualquier otra
   versión.
2. La V25 a la V27 se quedan en la base: solo añaden tablas, una columna,
   índices y un valor permitido, y la versión anterior arranca con ellas. Flyway ignora por
   defecto las migraciones aplicadas que el código no conoce (las «futuras»),
   e Hibernate solo comprueba que existan las columnas que sus entidades usan:
   una tabla o una columna de más no rompe esa validación.
3. Si hiciera falta volver también los datos, el respaldo que el
   auto-actualizador hizo justo antes de desplegar está en `~/sicot-respaldos`;
   la restauración es manual y deliberada:
   [`BACKUP_Y_RESTAURACION.md`](BACKUP_Y_RESTAURACION.md).
