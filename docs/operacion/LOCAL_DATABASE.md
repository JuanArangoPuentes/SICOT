# Base de datos de desarrollo

La base de desarrollo de SICOT es la del contenedor **`sicot-db`** (PostgreSQL 18),
que levanta `docker-compose.yml` junto con el resto del sistema. Se publica solo en
**`127.0.0.1:5433`**: se llega a ella desde el mismo equipo, no desde la red.

| Dato | Valor |
| --- | --- |
| Equipo y puerto, desde el host | `127.0.0.1`, puerto `5433` |
| Equipo y puerto, desde otro contenedor de Compose | `db`, puerto `5432` |
| Base | `sicot` |
| Usuario | `sicot` |
| Contraseña | La de `DB_PASSWORD` en el `.env` (sin `.env`, `sicot_dev_password`) |

El esquema lo crea y lo mantiene **Flyway** al arrancar el backend. No se crean ni
se cambian tablas a mano. Qué tablas hay y qué migración hace qué está en
[MODELO_DE_DATOS.md](MODELO_DE_DATOS.md).

## Conectarse

**Con Adminer**, que viene en el mismo `docker-compose.yml` (contenedor
`sicot-adminer`): abra <http://127.0.0.1:8081>, elija PostgreSQL y entre con el
usuario `sicot`, la contraseña de `DB_PASSWORD` y la base `sicot`. El servidor,
`db`, ya viene escrito.

Adminer también escucha solo en `127.0.0.1`, porque no tiene más protección que la
contraseña de la base.

**Con `psql`**, dentro del contenedor, sin instalar nada:

```powershell
docker exec -it sicot-db psql -U sicot -d sicot
```

o desde el host, si tiene `psql` instalado:

```powershell
psql -h 127.0.0.1 -p 5433 -U sicot -d sicot
```

## No la confunda con un PostgreSQL nativo en el 5432

Si en el equipo hay además un PostgreSQL instalado aparte, ese escucha en el
**5432** y es **otra base**, con otros datos: un contrato creado en una no existe
en la otra. Puede incluso ser la de otro proyecto.

La trampa más común es el backend corrido fuera de Docker: con
`./mvnw spring-boot:run` y sin `DB_URL`, el backend usa
`jdbc:postgresql://localhost:5432/sicot`, es decir, la nativa. Para que use la del
contenedor:

```powershell
$env:DB_URL = "jdbc:postgresql://localhost:5433/sicot"
./mvnw spring-boot:run
```

Antes de concluir que «se borraron los datos», compruebe contra qué puerto apunta
el backend y en qué puerto está mirando usted.

## Antes de reconstruir, revise `flyway_schema_history`

Esta base la comparten todas las ramas que se prueban en el equipo. Por eso, en el
perfil `dev`, Flyway tolera migraciones aplicadas que el código de la rama no trae
(`spring.flyway.ignore-migration-patterns=*:missing,*:future` en
`backend/src/main/resources/application-dev.properties`): la base puede tener
aplicada una migración de otra rama que la suya todavía no conoce.

Antes de reconstruir el contenedor, y sobre todo antes de borrar su volumen, mire
qué tiene aplicado:

```sql
SELECT installed_rank, version, description, installed_on, success
  FROM flyway_schema_history
 ORDER BY installed_rank;
```

y compárelo con los archivos de `backend/src/main/resources/db/migration/` de la
rama que va a levantar. Si la base tiene migraciones que esa rama no trae, o alguna
con `success = false`, averigüe de dónde salieron antes de seguir.

`docker compose down -v` **borra el volumen y todos los datos de la base**, los de
todas las ramas. Solo se usa sobre una base que se quiera tirar, nunca sobre una
con información que importe. Para comparar el esquema de dos bases sin tocar
ninguna, hay una consulta lista en
[MODELO_DE_DATOS.md](MODELO_DE_DATOS.md#comparar-dos-bases).

Los usuarios de prueba (`administrador@`, `gestion@` y `supervisor@soy.sena.edu.co`)
los crea `DataInitializer` solo con el perfil `dev` y solo si la tabla de usuarios
está vacía. Ninguna migración inserta datos de ejemplo.
