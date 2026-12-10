package co.sena.sicot.config;

import org.junit.jupiter.api.Test;

import static org.assertj.core.api.Assertions.assertThatCode;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/**
 * {@code spring.datasource.password} trae
 * {@code ${DB_PASSWORD:sicot_dev_password}} como valor de conveniencia para
 * que el arranque sin {@code .env} siga funcionando en desarrollo. El perfil
 * {@code prod} de Compose exige {@code DB_PASSWORD}, pero nada impide
 * escribir ahí esa misma contraseña — y Spring la aceptaría sin queja. Esta
 * prueba instancia {@link ContrasenaDeProduccion} directamente, sin Spring,
 * igual que {@code JwtServiceTest} con {@code JwtService}: el componente
 * recibe la contraseña ya resuelta por constructor.
 */
class ContrasenaDeProduccionTest {

    @Test
    void rechazaLaContrasenaDeConvenienciaDeDesarrollo() {
        assertThatThrownBy(() -> new ContrasenaDeProduccion("sicot_dev_password"))
                .isInstanceOf(IllegalStateException.class)
                .hasMessageContaining("DB_PASSWORD")
                .hasMessageContaining("sicot_dev_password");
    }

    @Test
    void arrancaSinQuejaConUnaContrasenaPropia() {
        assertThatCode(() -> new ContrasenaDeProduccion("una-contrasena-real-generada-para-el-servidor"))
                .doesNotThrowAnyException();
    }
}
