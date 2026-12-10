package co.sena.sicot.config;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.context.annotation.Profile;
import org.springframework.stereotype.Component;

/**
 * Avisa, sin detener el arranque, si el perfil {@code prod} va a usar la
 * contraseña de conveniencia de la base de desarrollo.
 *
 * <h2>El problema que resuelve</h2>
 * {@code application.properties} define
 * {@code spring.datasource.password=${DB_PASSWORD:sicot_dev_password}} para
 * que un arranque sin ningún {@code .env} siga funcionando contra el Postgres
 * de {@code docker-compose.yml}. El perfil {@code prod} de
 * {@code docker-compose.prod.yml} sí exige {@code DB_PASSWORD}, pero nada
 * impide escribir ahí, literalmente, esa misma contraseña de conveniencia —
 * y Spring la usa sin ninguna queja.
 *
 * <h2>Por qué avisa en vez de rehusarse a arrancar</h2>
 * Es el hallazgo B10 de la auditoría de la salida a producción
 * ({@code docs/historico/AUDITORIA_2026-11-30.md}), que quedó «pendiente a
 * propósito» por dos razones que siguen vigentes:
 * <ol>
 *   <li>Negarse a arrancar exige saber antes qué contraseña tiene hoy la base
 *       de un servidor ya desplegado. Si se creó con esta, el despliegue
 *       fallaría y el auto-actualizador volvería atrás él solo, sin que nadie
 *       lo haya pedido ni lo esté mirando.</li>
 *   <li>{@code docker-compose.ensayo.yml} activa el perfil {@code prod} a
 *       propósito —para parecerse a producción— pero no define
 *       {@code DB_PASSWORD}, así que hereda esta misma contraseña
 *       deliberadamente: es un ensayo local, de usar y destruir, que no
 *       necesita aislar sus credenciales. Un rechazo firme aquí también
 *       rompería ese ensayo.</li>
 * </ol>
 * El aviso deja la visibilidad que pedía B10 sin ese riesgo. Convertirlo en
 * un rechazo que detenga el arranque es decisión de quien confirme antes la
 * contraseña real del servidor — ver el hallazgo citado.
 */
@Component
@Profile("prod")
public class ContrasenaDeProduccion {

    private static final Logger log = LoggerFactory.getLogger(ContrasenaDeProduccion.class);

    /** Igual que el valor de conveniencia de {@code docker-compose.yml} y de {@code application.properties}. */
    static final String CONTRASENA_DE_DESARROLLO = "sicot_dev_password";

    public ContrasenaDeProduccion(@Value("${spring.datasource.password}") String contrasena) {
        if (esLaDeConveniencia(contrasena)) {
            log.warn("DB_PASSWORD es la contraseña de conveniencia de desarrollo (\"{}\"), "
                    + "publicada en docker-compose.yml. Si este NO es el ensayo de "
                    + "docker-compose.ensayo.yml, defina una contraseña propia en el .env del "
                    + "despliegue y cámbiela también en la base: "
                    + "ALTER USER sicot WITH PASSWORD '<una contraseña nueva>';",
                    CONTRASENA_DE_DESARROLLO);
        }
    }

    static boolean esLaDeConveniencia(String contrasena) {
        return CONTRASENA_DE_DESARROLLO.equals(contrasena);
    }
}
