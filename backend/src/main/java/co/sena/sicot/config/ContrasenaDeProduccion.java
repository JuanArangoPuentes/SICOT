package co.sena.sicot.config;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Impide que el perfil {@code prod} arranque con la contraseña de conveniencia
 * de la base de desarrollo.
 *
 * <h2>El problema que resuelve</h2>
 * {@code application.properties} define
 * {@code spring.datasource.password=${DB_PASSWORD:sicot_dev_password}} para
 * que un arranque sin ningún {@code .env} siga funcionando contra el Postgres
 * de {@code docker-compose.yml}. El perfil {@code prod} de Compose sí exige
 * {@code DB_PASSWORD} ({@code :?}), pero nada impide escribir ahí, literalmente,
 * esa misma contraseña de conveniencia — y entonces Spring la usa sin ninguna
 * queja: la base queda con la contraseña que cualquiera puede leer en
 * {@code docker-compose.yml}, en un despliegue que se cree protegido.
 *
 * <p>Mismo criterio que {@code JwtService#claveValidada} y
 * {@link AdministradorInicial}: mejor un arranque que falla con un mensaje
 * claro que un sistema en pie con una contraseña pública.
 *
 * <p>Esta comprobación no sustituye revisar qué contraseña tiene hoy la base
 * de un servidor ya desplegado — eso es un cambio sobre datos que ya existen,
 * y lo decide quien administra ese servidor, no este componente.
 */
@Component
@Profile("prod")
public class ContrasenaDeProduccion {

    /** Igual que el valor de conveniencia de {@code docker-compose.yml} y de {@code application.properties}. */
    static final String CONTRASENA_DE_DESARROLLO = "sicot_dev_password";

    public ContrasenaDeProduccion(@Value("${spring.datasource.password}") String contrasena) {
        if (CONTRASENA_DE_DESARROLLO.equals(contrasena)) {
            throw new IllegalStateException(
                    "DB_PASSWORD es la contraseña de conveniencia de desarrollo (\""
                            + CONTRASENA_DE_DESARROLLO + "\"), publicada en docker-compose.yml. "
                            + "El backend no arranca en producción con ella.\n\n"
                            + "Defina una contraseña propia en el .env del despliegue. Si la base ya "
                            + "existe con esta, cámbiela ahí también antes de arrancar:\n"
                            + "  ALTER USER sicot WITH PASSWORD '<una contraseña nueva>';");
        }
    }
}
