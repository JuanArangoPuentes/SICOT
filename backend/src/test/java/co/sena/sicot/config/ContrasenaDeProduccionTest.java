package co.sena.sicot.config;

import ch.qos.logback.classic.spi.ILoggingEvent;
import ch.qos.logback.core.read.ListAppender;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.slf4j.LoggerFactory;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * {@code spring.datasource.password} trae
 * {@code ${DB_PASSWORD:sicot_dev_password}} como valor de conveniencia para
 * que el arranque sin {@code .env} siga funcionando en desarrollo. El perfil
 * {@code prod} de Compose exige {@code DB_PASSWORD}, pero nada impide
 * escribir ahí esa misma contraseña — y Spring la aceptaría sin queja.
 *
 * <p>{@link ContrasenaDeProduccion} avisa en vez de rehusarse a arrancar,
 * porque {@code docker-compose.ensayo.yml} usa el perfil {@code prod} con
 * esta misma contraseña a propósito: un rechazo firme rompería ese ensayo.
 * Por eso esta prueba comprueba el aviso (con un {@code ListAppender}, igual
 * que {@code VerificacionDelModeloIaTest}), no una excepción.
 */
class ContrasenaDeProduccionTest {

    private ListAppender<ILoggingEvent> registro;
    private ch.qos.logback.classic.Logger logger;

    @BeforeEach
    void prepararRegistro() {
        registro = new ListAppender<>();
        registro.start();
        logger = (ch.qos.logback.classic.Logger) LoggerFactory.getLogger(ContrasenaDeProduccion.class);
        logger.addAppender(registro);
    }

    @AfterEach
    void quitarRegistro() {
        logger.detachAppender(registro);
    }

    @Test
    void avisaConLaContrasenaDeConvenienciaDeDesarrollo() {
        new ContrasenaDeProduccion("sicot_dev_password");

        assertThat(registro.list).hasSize(1);
        ILoggingEvent evento = registro.list.getFirst();
        assertThat(evento.getLevel().toString()).isEqualTo("WARN");
        assertThat(evento.getFormattedMessage())
                .contains("DB_PASSWORD")
                .contains("sicot_dev_password")
                .contains("ensayo");
    }

    @Test
    void noAvisaConUnaContrasenaPropia() {
        new ContrasenaDeProduccion("una-contrasena-real-generada-para-el-servidor");

        assertThat(registro.list).isEmpty();
    }

    @Test
    void esLaDeConvenienciaSoloConElValorExacto() {
        assertThat(ContrasenaDeProduccion.esLaDeConveniencia("sicot_dev_password")).isTrue();
        assertThat(ContrasenaDeProduccion.esLaDeConveniencia("otra-cosa")).isFalse();
        assertThat(ContrasenaDeProduccion.esLaDeConveniencia(null)).isFalse();
    }
}
