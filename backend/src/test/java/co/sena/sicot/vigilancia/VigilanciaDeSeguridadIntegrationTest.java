package co.sena.sicot.vigilancia;

import co.sena.sicot.PruebaDeIntegracion;
import co.sena.sicot.entity.EventoDeSeguridad;
import co.sena.sicot.entity.enums.GravedadDeEvento;
import co.sena.sicot.entity.enums.TipoEventoDeSeguridad;
import co.sena.sicot.repository.EventoDeSeguridadRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.data.domain.Limit;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.bean.override.mockito.MockitoSpyBean;

import java.time.Duration;
import java.time.Instant;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

/**
 * Lo que hace que un hecho de seguridad sobreviva al reinicio del contenedor, y
 * lo que impide que esta tabla sea ella misma un ataque.
 *
 * <p>Ese segundo punto es el que justifica la mitad del diseño: dos de los
 * tipos que se detectan los puede provocar cualquiera <b>sin autenticarse</b>,
 * así que una fila por hecho convertiría «mandar basura al puerto» en «llenar el
 * disco del servidor del Centro».
 */
class VigilanciaDeSeguridadIntegrationTest extends PruebaDeIntegracion {

    @Autowired
    private VigilanciaDeSeguridad vigilancia;

    @Autowired
    private EventoDeSeguridadRepository repositorio;

    @Autowired
    private JdbcTemplate jdbc;

    /**
     * Espía y no simulacro: el informe tiene que seguir haciendo su trabajo
     * (log y archivo); lo que se comprueba es CUÁNTAS VECES se le llama.
     */
    @MockitoSpyBean
    private co.sena.sicot.salud.InformeParaElTecnico informe;

    @Test
    @DisplayName("un bloqueo se escribe al momento: es la señal más clara de fuerza bruta")
    void loGraveSeEscribeAlMomento() {
        vigilancia.anotar(TipoEventoDeSeguridad.BLOQUEO_POR_INTENTOS, "203.0.113.9",
                "supervisor@soy.sena.edu.co", "Cinco intentos seguidos.");

        assertThat(repositorio.findAll()).hasSize(1);
        EventoDeSeguridad evento = repositorio.findAll().getFirst();
        assertThat(evento.getGravedad()).isEqualTo(GravedadDeEvento.GRAVE);
        assertThat(evento.getVeces()).isEqualTo(1);
        assertThat(evento.getOrigen()).isEqualTo("203.0.113.9");
        assertThat(evento.getUsuario())
                .as("la cuenta existe, así que el hecho queda ligado a ella")
                .isNotNull();
    }

    @Test
    @DisplayName("un correo que no es de nadie se guarda igual: eso es el dato del rociado")
    void unCorreoInexistenteSeGuardaSinCuenta() {
        vigilancia.anotar(TipoEventoDeSeguridad.INTENTO_FALLIDO, "203.0.113.9",
                "director.general@sena.edu.co", "No corresponde a ninguna cuenta.");

        EventoDeSeguridad evento = repositorio.findAll().getFirst();
        assertThat(evento.getCorreo()).isEqualTo("director.general@sena.edu.co");
        assertThat(evento.getUsuario()).isNull();
    }

    @Test
    @DisplayName("miles de peticiones mal formadas NO son miles de filas")
    void loInformativoSeAgrupa() {
        for (int i = 0; i < 5_000; i++) {
            vigilancia.anotar(TipoEventoDeSeguridad.PETICION_MALFORMADA, "203.0.113.9", null, null);
        }

        assertThat(repositorio.count())
                .as("con una fila por hecho, llenar el disco costaría minutos")
                .isZero();

        vigilancia.volcarAgrupados();

        assertThat(repositorio.findAll()).hasSize(1);
        assertThat(repositorio.findAll().getFirst().getVeces())
                .as("el conteo tiene que seguir siendo EXACTO: el informe suma veces, no filas")
                .isEqualTo(5_000);
    }

    @Test
    @DisplayName("el conteo del informe suma las ocurrencias, no las filas")
    void elConteoSumaOcurrencias() {
        for (int i = 0; i < 300; i++) {
            vigilancia.anotar(TipoEventoDeSeguridad.TOKEN_RECHAZADO, "203.0.113.9", null, null);
        }
        vigilancia.volcarAgrupados();

        var conteo = repositorio.conteoPorTipo(Instant.now().minus(Duration.ofHours(1)),
                Instant.now().plus(Duration.ofHours(1)));

        assertThat(conteo).hasSize(1);
        assertThat(((Number) conteo.getFirst()[1]).longValue())
                .as("contar filas diría «1 token rechazado» donde hubo trescientos")
                .isEqualTo(300);
    }

    @Test
    @DisplayName("rotar direcciones no hace crecer la memoria sin tope")
    void rotarOrigenesNoAgotaLaMemoria() {
        // Un atacante con un rango IPv6 puede usar una dirección distinta en
        // cada petición. Sin tope, el mapa en memoria crecería con cada una.
        for (int i = 0; i < 3_000; i++) {
            vigilancia.anotar(TipoEventoDeSeguridad.PETICION_MALFORMADA, "2001:db8::" + i, null, null);
        }

        vigilancia.volcarAgrupados();
        long ocurrencias = repositorio.findAll().stream().mapToLong(EventoDeSeguridad::getVeces).sum();

        assertThat(repositorio.count())
                .as("acotado, no una fila por dirección inventada")
                .isLessThan(3_000);
        assertThat(ocurrencias)
                .as("se pierde DE DÓNDE vinieron las últimas, no CUÁNTAS fueron")
                .isEqualTo(3_000);
        assertThat(repositorio.findAll())
                .anyMatch(e -> e.getOrigen() == null);
    }

    @Test
    @DisplayName("si el volcado falla, el recuento se pierde en vez de contarse dos veces")
    void elVolcadoVaciaAntesDeEscribir() {
        vigilancia.anotar(TipoEventoDeSeguridad.TOKEN_RECHAZADO, "203.0.113.9", null, null);
        vigilancia.volcarAgrupados();
        vigilancia.volcarAgrupados();

        assertThat(repositorio.count())
                .as("un número de menos es un hueco; uno de más es un informe que miente")
                .isEqualTo(1);
    }

    @Test
    @DisplayName("la purga borra lo viejo: son datos personales con plazo")
    void laPurgaBorraLoViejo() {
        vigilancia.anotar(TipoEventoDeSeguridad.BLOQUEO_POR_INTENTOS, "203.0.113.9", null, "viejo");
        vigilancia.anotar(TipoEventoDeSeguridad.BLOQUEO_POR_INTENTOS, "203.0.113.10", null, "reciente");
        jdbc.update("UPDATE eventos_de_seguridad SET fecha = ? WHERE detalle = 'viejo'",
                java.sql.Timestamp.from(Instant.now().minus(Duration.ofDays(400))));

        vigilancia.purgar();

        assertThat(repositorio.findAll()).extracting(EventoDeSeguridad::getDetalle)
                .containsExactly("reciente");
    }

    @Test
    @DisplayName("solo lo sospechoso y lo grave entra en «direcciones insistentes»")
    void elRuidoInformativoNoEnsuciaElListado() {
        for (int i = 0; i < 100; i++) {
            vigilancia.anotar(TipoEventoDeSeguridad.PETICION_MALFORMADA, "198.51.100.1", null, null);
        }
        vigilancia.anotar(TipoEventoDeSeguridad.INTENTO_FALLIDO, "203.0.113.9", "a@b.co", null);
        vigilancia.volcarAgrupados();

        var insistentes = repositorio.origenesMasInsistentes(
                Instant.now().minus(Duration.ofHours(1)), Instant.now().plus(Duration.ofHours(1)),
                Limit.of(10));

        assertThat(insistentes)
                .as("el sondeo automático de internet taparía lo que de verdad hay que mirar")
                .hasSize(1);
        assertThat(insistentes.getFirst()[0]).isEqualTo("203.0.113.9");
    }

    @Test
    @DisplayName("veinte bloqueos seguidos no son veinte correos")
    void elAvisoInmediatoTieneFreno() {
        // Un ataque contra veinte cuentas dispararía veinte avisos del mismo
        // tipo en un minuto. El técnico dejaría de leerlos justo cuando
        // importan, y SICOT estaría usando su propio correo para inundarse.
        for (int i = 0; i < 20; i++) {
            vigilancia.anotar(TipoEventoDeSeguridad.BLOQUEO_POR_INTENTOS,
                    "203.0.113." + i, "cuenta" + i + "@sena.edu.co", "Tope alcanzado.");
        }

        org.mockito.Mockito.verify(informe, org.mockito.Mockito.times(1))
                .informarHechoDeSeguridad(org.mockito.ArgumentMatchers.anyString(),
                        org.mockito.ArgumentMatchers.anyString());
        assertThat(repositorio.count())
                .as("lo que se suprime es el CORREO, no el registro: los veinte quedan anotados")
                .isEqualTo(20);
    }

    @Test
    @DisplayName("un tipo grave distinto sí avisa, aunque otro acabe de avisar")
    void otroTipoGraveSiAvisa() {
        vigilancia.anotar(TipoEventoDeSeguridad.BLOQUEO_POR_INTENTOS, "203.0.113.9", null, null);
        vigilancia.anotar(TipoEventoDeSeguridad.INTEGRIDAD_COMPROMETIDA, null, null,
                "El acta 12 ya no coincide con su huella.");

        // El freno es POR TIPO: callar un documento alterado porque hace un rato
        // hubo un bloqueo sería perder el hecho más grave que SICOT detecta.
        org.mockito.Mockito.verify(informe, org.mockito.Mockito.times(2))
                .informarHechoDeSeguridad(org.mockito.ArgumentMatchers.anyString(),
                        org.mockito.ArgumentMatchers.anyString());
    }

    @Test
    @DisplayName("lo sospechoso NO avisa por correo: sería ruido de cada semana")
    void loSospechosoNoAvisaPorCorreo() {
        vigilancia.anotar(TipoEventoDeSeguridad.INTENTO_FALLIDO, "203.0.113.9", "a@b.co", null);

        org.mockito.Mockito.verify(informe, org.mockito.Mockito.never())
                .informarHechoDeSeguridad(org.mockito.ArgumentMatchers.anyString(),
                        org.mockito.ArgumentMatchers.anyString());
        assertThat(repositorio.count())
                .as("queda anotado igual, y sale agrupado en el informe del lunes")
                .isEqualTo(1);
    }

    @Test
    @DisplayName("anotar nunca lanza: se llama desde caminos de error")
    void anotarNuncaLanza() {
        assertThatCode(() -> {
            vigilancia.anotar(null, null, null, null);
            vigilancia.anotar(TipoEventoDeSeguridad.INTENTO_FALLIDO, null, null, "x".repeat(10_000));
        }).doesNotThrowAnyException();
    }
}
