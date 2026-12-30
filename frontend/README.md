# SICOT — Frontend

Frontend de SICOT (React 19 + TypeScript 5.7 + Vite 8, con CSS propio por variables —ver ADR-004—), integrado contra el
backend real de Spring Boot — **sin datos simulados**: lo que se ve viene de la API o de un
estado vacío honesto cuando la API todavía no tiene información. Si una consulta falla, se
muestra el error; nunca un estado tranquilizador (ver §30 de
[`.github/copilot-instructions.md`](../.github/copilot-instructions.md)).

## Cómo correrlo

Requiere el backend corriendo en `http://localhost:8080` y PostgreSQL activo.

```bash
npm install
npm run dev
```

Abre http://localhost:8443.

## Comandos

| Comando | Qué hace |
|---|---|
| `npm run dev` | Servidor de desarrollo con recarga en caliente |
| `npm run typecheck` | `tsc --noEmit` — solo chequeo de tipos |
| `npm run build` | Chequeo de tipos **y** build de producción |
| `npm run preview` | Sirve el build de producción localmente |
| `npm run format` | Formatea con oxfmt |
| `npm run lint` | ESLint con las reglas de accesibilidad, `--max-warnings=0` (lo exige el CI) |
| `npm run test:run` | Las pruebas de Vitest una vez |
| `npm run test:coverage` | Las mismas pruebas con el umbral de cobertura que exige el CI |
| `npm run test:e2e` | Pruebas end-to-end con Playwright |

`build` incluye el chequeo de tipos a propósito: un error de tipos debe romper el build, no
colarse hasta producción.

### Pruebas end-to-end

`npm run test:e2e` levanta Vite automáticamente, pero **necesita además el backend, PostgreSQL
y las cuentas del perfil `dev` ya sembradas**. En el CI corre en el trabajo «Extremo a
extremo», que monta todo eso. Los specs están en `e2e/specs/`.

Hay **tres proyectos**: uno que prepara los datos y dos que se diferencian no por el navegador
sino por el tamaño de la pantalla, que es justo lo que comprueban:

| Proyecto | Qué corre | Cómo |
|---|---|---|
| `datos` | `e2e/setup/`: deja en la base los datos que necesitan los otros dos | Lo corren solos los otros dos, como dependencia |
| `chromium` | Todo menos el armazón móvil | `npx playwright test --project=chromium` |
| `movil` | Solo `e2e/specs/movil/`, con un teléfono emulado | `npx playwright test --project=movil` |

El proyecto `movil` no es un duplicado: afirma que se puede iniciar sesión pulsando el botón
real, que ninguna vista del Supervisor se desborda en horizontal y que se puede cerrar sesión.
Las tres cosas estaban rotas antes del 16 de septiembre de 2026, y ninguna producía un error —
la página cargaba igual, solo que había partes a las que no se llegaba.

### Prueba de mutación (a mano)

`stryker.config.mjs` corre la prueba de mutación sobre la cola de cambios sin red, las fechas
y la ficha del contrato: cambia el código a propósito y mira si alguna prueba lo nota. Stryker
no está en las dependencias (trae avisos moderados y no hace falta en el CI); se instala sin
tocar `package.json` ni el lock:

```
npm i --no-save @stryker-mutator/core@10.3.0 @stryker-mutator/vitest-runner@10.3.0
npx stryker run
```

Tarda unos 30 minutos. El 30-12-2026 quedó en 83,9 % (cola 80,7 %, fechas 96,9 %, ficha 86,7 %).

## La aplicación Android

El mismo frontend, empaquetado con Tauri y sin una segunda base de código
([`ADR-012`](../docs/decisiones/ADR-012-aplicacion-movil.md)). El proyecto de Android vive en
`src-tauri/gen/android` y **se versiona**; el motivo está en `src-tauri/.gitignore`.

Hace falta, además de la cadena de Rust:

- **JDK 21** (no 25: Gradle todavía no lo admite).
- **SDK de Android** con la **plataforma 36**, `build-tools;35.0.0` o superior,
  `platform-tools` y `ndk;27.2.12479018`. La plataforma la fija el propio
  proyecto de Gradle, que declara `compileSdk` y `targetSdk` = 36
  (`gen/android/app/build.gradle.kts`); aquí ponía 35, y seguir esa instrucción
  al pie de la letra dejaba a Gradle pidiendo una plataforma sin instalar. Las
  `build-tools` van aparte: comprobado con 35.0.0 en una máquina de desarrollo y
  con 36.0.0 en el CI, las dos compilan.
- Los destinos de Rust para Android: `aarch64-linux-android`, `armv7-linux-androideabi`,
  `i686-linux-android`, `x86_64-linux-android`.

Con `ANDROID_HOME`, `NDK_HOME` y `JAVA_HOME` apuntando a lo anterior:

```bash
npm run tauri android build -- --debug --apk --target aarch64
```

**No corra `npm run tauri android init`** sobre esta carpeta: `gen/android` ya está versionada
con ajustes hechos a mano (configuración de red, firma, iconos, permisos), e `init` la
regeneraría desde la plantilla.

### En Windows, el segundo comando falla si no está activo el Modo Desarrollador

El síntoma es confuso porque llega **después** de compilar todo:

```
failed to build Android app: Failed to create a symbolic link from
"…\target\aarch64-linux-android\debug\libsicot_lib.so" to
"…\gen/android\app/src/main/jniLibs/arm64-v8a\libsicot_lib.so"
```

No es un problema del proyecto: Windows solo permite crear enlaces simbólicos a
un administrador o con el **Modo Desarrollador** activado. Activarlo en *Ajustes
→ Sistema → Para programadores* hace que el comando funcione tal cual.

Si no se puede activar —equipo administrado por la institución, por ejemplo—, la
vuelta es hacer a mano lo que el enlace haría, y llamar a Gradle saltándose la
tarea de Rust que ya se ejecutó:

```bash
cp src-tauri/target/aarch64-linux-android/debug/libsicot_lib.so \
   src-tauri/gen/android/app/src/main/jniLibs/arm64-v8a/
cd src-tauri/gen/android
./gradlew assembleArm64Debug -x rustBuildArm64Debug
```

El APK queda en `src-tauri/gen/android/app/build/outputs/apk/arm64/debug/`.

### Las dos compilaciones

| Compilación | Para qué | Firma |
| --- | --- | --- |
| Depuración (`--debug`) | El **APK de pruebas en red local**: acepta `http://` para hablar con un portátil sin certificado | La llave de depuración de la máquina que compila |
| Publicación | El **APK oficial**, el que se instala a los supervisores: solo habla `https://` | La llave del proyecto ([ADR-013](../docs/decisiones/ADR-013-firma-y-distribucion-del-apk.md)) |

Las dos las compila y las adjunta a cada versión el flujo
[`publicar-apk.yml`](../.github/workflows/publicar-apk.yml), que además comprueba con
`apksigner` que el oficial está firmado con la llave del proyecto y se detiene si no. La de
publicación se compila igual que la de depuración, sin `--debug`; sin las variables
`SICOT_ANDROID_KEYSTORE`, `SICOT_ANDROID_KEYSTORE_PASSWORD` y `SICOT_ANDROID_KEY_ALIAS` sale sin
firmar (`app-arm64-release-unsigned.apk`) y no se puede instalar: eso es a propósito, la llave
solo vive en los secretos del repositorio.

### Esto lo comprueba el CI desde el 17 de septiembre de 2026

El flujo de trabajo `Android` compila el APK de depuración para `aarch64` y dice
cuánto pesa. **Solo se ejecuta cuando cambia algo que puede romperlo**
—`frontend/src-tauri/**`, las dependencias del frontend o el propio flujo—,
porque compilar Rust en cruzado contra el NDK es caro y una compuerta lenta que
además corre cuando no hace falta acaba quitándose.

Vive en su propio fichero y no en `ci.yml` por un detalle de GitHub Actions que
conviene saber antes de intentar moverlo: el filtro `paths` se aplica al flujo de
trabajo entero, no a un job suelto.

**Tráfico sin cifrar:** comprobado en el manifiesto de los dos APK con
`aapt2 dump xmltree`, no deducido: la compilación de depuración declara
`android:usesCleartextTraffic=true` y la de publicación, `false`.
Una compilación de publicación contra un servidor sin TLS no podrá hablar con él; la pantalla de
Configuración lo avisa al escribir una dirección `http://`. El servidor oficial
(`https://sicot.medialab-sena.com`) tiene certificado público, y es la dirección con la que se
compilan el APK y el instalador oficiales mientras el usuario no escriba otra.

**iOS queda fuera**: exige macOS con Xcode y un programa de desarrollador de pago.

## Cuentas de acceso (desarrollo)

El login es real y valida contraseña contra el backend (BCrypt + JWT). Usuarios creados por
`DataInitializer` **solo bajo el perfil `dev`** (claves en [`backend/README.md`](../backend/README.md)):

- `administrador@soy.sena.edu.co` → Panel Administrador
- `gestion@soy.sena.edu.co` → Panel Gestión y Contratación
- `supervisor@soy.sena.edu.co` → Panel Supervisor

## Interfaz

La aplicación usa un **armazón común** (`components/AppShell.tsx`) para los tres roles: barra
lateral de navegación a la izquierda (contraíble, con contadores de pendientes), cabecera con el
título de la vista y el módulo del usuario, y el contenido a ancho completo.

El **tema por defecto es oscuro institucional** — azul pizarra profundo (`#111C28` de lienzo,
`#0B131D` en barra lateral y cabecera; nunca negro puro) con el verde SENA como acento. Todos los
colores salen de variables CSS que `prefs.tsx` escribe sobre `:root`, así que los presets de
Configuración (Azul Institucional Oscuro, Grafito Oscuro, Claro Institucional, Alto Contraste)
cambian la aplicación entera, incluida la pantalla de login.

`prefs.tsx` versiona el tema guardado (`THEME_VERSION`): al cambiar la paleta base, las
preferencias de color que quedaron en `localStorage` se descartan y se conservan solo las que no
son de apariencia (copiloto, notificaciones). Sin eso, un equipo que ya había usado SICOT
seguiría viendo la paleta anterior restaurada desde el navegador.

El panel del Supervisor abre en la **Bandeja de entrada**, que es deliberadamente sobria: un
saludo, en qué paso va el contrato (indicador compacto de etapas) y la lista de alertas y
pendientes — alertas no leídas del backend, cronograma calculado con las fechas reales, sub-pasos
abiertos de la etapa en curso, documentos sin firmar y la firma electrónica faltante. Nada de
tableros: la bandeja responde "¿qué tengo que hacer?" en dos segundos.

Todo lo cuantitativo vive en la vista **Contrato**: barra de recorrido de extremo a extremo con el
paso actual marcado, indicadores (avance global, etapas cerradas, sub-pasos por cerrar, vigencia),
ficha completa del contrato, acordeón de etapas y tablero de gráficas. El **Copiloto** ocupa una
columna propia de altura completa a la derecha y se puede plegar desde la cabecera cuando se
necesita el ancho para leer la ficha o las gráficas.

Ningún control de la interfaz es decorativo: todo botón visible ejecuta su acción. Lo que no
existe todavía se dice con texto, no con un botón deshabilitado.

## Estructura

```
src/
├── App.tsx                    Orquestador raíz: enruta entre pantallas y monta los providers
├── main.tsx                   Punto de entrada de React
├── index.css                  Estilos globales y variables CSS (sin Tailwind, ADR-004)
├── prefs.tsx                  Contexto de preferencias/tema (persistidas en localStorage)
│
├── types/
│   └── domain.ts              Tipos compartidos: Tab, AdminTab, Step, SubStep, ChatMsg…
│
├── data/
│   └── contractFlow.ts        Proceso GCCON-P-010: documento por subetapa, tutorial, catálogo de documentos
│
├── screens/                   Una pantalla completa por archivo
│   ├── LoginScreen.tsx
│   ├── SupervisorPanel.tsx    Orquesta las cinco vistas del supervisor (bandeja, contrato,
│   │                           alertas, documentos, registros) e incluye helpers privados:
│   │                           StepCircle, ProgressBar, AlertCard y los estados
│   │                           vacío/carga/error de "sin contrato asignado"
│   └── GestionPanel.tsx
│
├── components/                Piezas de UI reutilizables entre pantallas
│   ├── AppShell.tsx           Armazón común: barra lateral izquierda + cabecera + contenido
│   ├── AdminPanel.tsx
│   ├── AvatarLayer.tsx
│   ├── Registros.tsx
│   ├── Settings.tsx
│   ├── icons.tsx              Iconos SVG en línea (reemplazaron a los emoji)
│   ├── ui.tsx                 Chip, Modal, SenaLogo, StageJourney, StatCard, UserMenu…
│   └── supervisor/            Vistas del panel del supervisor
│       ├── Bandeja.tsx        Bandeja de entrada: pendientes reales + situación actual
│       ├── ContratoInfo.tsx   Ficha completa del contrato asignado
│       └── ContratoGraficas.tsx  Tablero de indicadores (recharts) del contrato
│
└── services/                  Capa de acceso al backend — TODA transformación va aquí
    ├── api/
    │   ├── client.ts          fetch envuelto: token JWT, manejo de 401, ApiError
    │   └── types.ts           DTOs del backend, espejo 1:1 de las respuestas reales
    ├── authService.ts         login
    ├── contratoService.ts     contratos
    ├── etapaService.ts        etapas y sub-etapas
    ├── documentoService.ts    documentos, extracción IA, generación, firma, chat del copiloto
    ├── alertaService.ts       alertas
    ├── registroService.ts     bitácora de auditoría
    ├── usuarioService.ts      usuarios
    ├── firmaService.ts        firmas electrónicas
    ├── mappers.ts             DTO del backend → modelo de la UI
    ├── format.ts              formato de moneda (COP) y fechas
    └── session.ts             sesión persistida en localStorage
```

`services/` es la frontera: la UI nunca habla directamente con `fetch` ni transforma datos
crudos del backend dentro del JSX.

## Convenciones

- **La vista activa vive en la URL**, con React Router
  ([ADR-007](../docs/decisiones/ADR-007-enrutado-y-enlaces-profundos.md)):
  `/supervisor/:vista`, `/gestion`, `/admin/:vista`. No hay ningún tipo `Screen`
  ni variable de estado que decida la pantalla; una vista desconocida cae en la
  de por defecto en vez de romper.
- **Capa HTTP con `fetch`**, sin Axios.
- **El backend es la autoridad**: el frontend no inventa estados, reglas de negocio ni datos.
- **Iconos SVG en línea** (`components/icons.tsx`), no emoji.
- El diseño visual existente se considera aprobado — ver §6 de `copilot-instructions.md`.
