-- ═══════════════════════════════════════════════════════════════════════════
-- La contraseña que asigna otra persona se cambia al entrar.
--
-- Cuando el Administrador crea una cuenta o restablece una contraseña, y cuando
-- Gestión invita a un supervisor, la contraseña la genera SICOT, la ve otra
-- persona y sale por correo. Se llamaba «temporal» pero nada obligaba a
-- cambiarla. Desde aquí la cuenta queda marcada y, mientras lo esté, la sesión
-- solo sirve para poner una contraseña propia (ContrasenaTemporalFilter).
--
-- Arranca en FALSE para todas las cuentas existentes: desplegar esto no le pide
-- nada a nadie que ya esté trabajando. Solo añade una columna con valor por
-- omisión, así que la versión anterior de SICOT sigue funcionando con ella si
-- el servidor tiene que volver atrás.
-- ═══════════════════════════════════════════════════════════════════════════

ALTER TABLE usuarios
    ADD COLUMN contrasena_temporal BOOLEAN NOT NULL DEFAULT FALSE;
