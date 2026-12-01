package co.sena.sicot.vigilancia;

import co.sena.sicot.PruebaDeIntegracion;
import co.sena.sicot.entity.Ingreso;
import co.sena.sicot.entity.Usuario;
import co.sena.sicot.entity.enums.ClienteDeAcceso;
import co.sena.sicot.entity.enums.MotivoDeCierreDeIngreso;
import co.sena.sicot.repository.IngresoRepository;
import co.sena.sicot.repository.UsuarioRepository;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.jdbc.core.JdbcTemplate;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatCode;

/**
 * El rastro de accesos, que es la mitad del informe semanal.
 *
 * <p>Lo que más se comprueba aquí es la <b>duración</b>, porque es el dato que
 * se puede falsear sin que nadie lo note: si se calculara con la caducidad del
 * token, una visita de diez minutos saldría como ocho horas y el informe
 * parecería decir que el Centro usa SICOT a jornada completa.
 */
class RastroDeIngresosIntegrationTest extends PruebaDeIntegracion {

    @Autowired
    private RastroDeIngresos rastro;

    @Autowired
    private IngresoRepository repositorio;

    @Autowired
    private UsuarioRepository usuarios;

    @Autowired
    private JdbcTemplate jdbc;

    @Test
    @DisplayName("abrir anota quién, desde dónde y con qué")
    void abrirAnotaLoQueHaceFaltaParaElInforme() {
        String jti = UUID.randomUUID().toString();

        rastro.abrir(supervisor(), jti, "10.0.0.7",
                new Dispositivo(ClienteDeAcceso.ESCRITORIO, "Escritorio · Windows"));

        Ingreso guardado = repositorio.findByJti(jti).orElseThrow();
        assertThat(guardado.getOrigen()).isEqualTo("10.0.0.7");
        assertThat(guardado.getCliente()).isEqualTo(ClienteDeAcceso.ESCRITORIO);
        assertThat(guardado.getDispositivo()).isEqualTo("Escritorio · Windows");
        assertThat(guardado.estaAbierto()).isTrue();
        assertThat(guardado.duracionConActividad())
                .as("recién abierta todavía no duró nada, y decir otra cosa sería inventar")
                .isZero();
    }

    @Test
    @DisplayName("la duración es tiempo CON ACTIVIDAD, no la caducidad del token")
    void laDuracionSaleDeLaActividadYNoDeLaCaducidad() {
        String jti = UUID.randomUUID().toString();
        rastro.abrir(supervisor(), jti, "10.0.0.7", null);

        // El caso corriente: trabajó 20 minutos, cerró el portátil y se fue. El
        // token vale ocho horas, así que la sesión sigue «abierta» hasta que
        // caduca; la pasada de cierre la encuentra pasado ese plazo.
        envejecer(jti, Duration.ofHours(9), Duration.ofHours(9).minus(Duration.ofMinutes(20)));
        rastro.cerrarAbandonadas();

        Ingreso cerrado = repositorio.findByJti(jti).orElseThrow();
        assertThat(cerrado.getMotivoFin()).isEqualTo(MotivoDeCierreDeIngreso.CADUCIDAD);
        // LO QUE IMPORTA: 20 minutos, que es lo que trabajó. No nueve horas,
        // que es lo que estuvo el token por ahí sin usarse.
        assertThat(cerrado.duracionConActividad())
                .isBetween(Duration.ofMinutes(19), Duration.ofMinutes(21));
        assertThat(cerrado.getFin())
                .as("el fin es la última actividad real, no el momento de la pasada de cierre")
                .isEqualTo(cerrado.getUltimaActividad());
    }

    @Test
    @DisplayName("la actividad se anota como mucho una vez cada cinco minutos")
    void laActividadNoEscribeEnCadaPeticion() {
        String jti = UUID.randomUUID().toString();
        rastro.abrir(supervisor(), jti, "10.0.0.7", null);
        Instant despuesDeAbrir = repositorio.findByJti(jti).orElseThrow().getUltimaActividad();

        // Cien peticiones seguidas, como un supervisor trabajando.
        for (int i = 0; i < 100; i++) {
            rastro.huboActividad(jti);
        }

        assertThat(repositorio.findByJti(jti).orElseThrow().getUltimaActividad())
                .as("sin el freno, esto serían 100 escrituras en la base para mover una fecha")
                .isEqualTo(despuesDeAbrir);
    }

    @Test
    @DisplayName("pasado el intervalo, la actividad sí se mueve")
    void pasadoElIntervaloLaActividadSeMueve() {
        String jti = UUID.randomUUID().toString();
        rastro.abrir(supervisor(), jti, "10.0.0.7", null);
        Instant antes = repositorio.findByJti(jti).orElseThrow().getUltimaActividad();

        // Se envejece la fila Y se olvida lo recordado en memoria, que es lo que
        // pasa de verdad cuando llega una petición un rato después.
        envejecerActividad(jti, RastroDeIngresos.GRANULARIDAD.plusMinutes(1));
        rastro.reiniciar();
        rastro.huboActividad(jti);

        assertThat(repositorio.findByJti(jti).orElseThrow().getUltimaActividad())
                .as("una sesión viva tiene que seguir contando pasado el intervalo")
                .isAfter(antes.minusSeconds(1));
    }

    @Test
    @DisplayName("una sesión ya cerrada NO se puede reabrir con una petición en vuelo")
    void unaSesionCerradaNoResucita() {
        String jti = UUID.randomUUID().toString();
        rastro.abrir(supervisor(), jti, "10.0.0.7", null);
        rastro.cerrar(jti, MotivoDeCierreDeIngreso.CIERRE);
        Instant finAlCerrar = repositorio.findByJti(jti).orElseThrow().getUltimaActividad();

        // Un token revocado todavía puede llegar en una petición en vuelo. Si
        // eso moviera la actividad, el informe alargaría la duración de una
        // sesión que ya terminó.
        envejecerActividad(jti, RastroDeIngresos.GRANULARIDAD.plusMinutes(1));
        Instant trasEnvejecer = repositorio.findByJti(jti).orElseThrow().getUltimaActividad();
        rastro.huboActividad(jti);

        assertThat(repositorio.findByJti(jti).orElseThrow().getUltimaActividad())
                .isEqualTo(trasEnvejecer);
        assertThat(finAlCerrar).isNotNull();
    }

    @Test
    @DisplayName("cerrar es idempotente: un motivo de cierre no lo sobrescribe la purga")
    void cerrarEsIdempotente() {
        String jti = UUID.randomUUID().toString();
        rastro.abrir(supervisor(), jti, "10.0.0.7", null);

        rastro.cerrar(jti, MotivoDeCierreDeIngreso.CIERRE);
        envejecerActividad(jti, Duration.ofDays(2));
        rastro.cerrarAbandonadas();

        assertThat(repositorio.findByJti(jti).orElseThrow().getMotivoFin())
                .as("la persona SÍ cerró sesión; decir «caducó» borraría ese hecho")
                .isEqualTo(MotivoDeCierreDeIngreso.CIERRE);
    }

    @Test
    @DisplayName("revocar la cuenta cierra TODAS sus sesiones abiertas")
    void revocarCierraTodas() {
        Usuario usuario = supervisor();
        rastro.abrir(usuario, UUID.randomUUID().toString(), "10.0.0.7", null);
        rastro.abrir(usuario, UUID.randomUUID().toString(), "10.0.0.9", null);

        rastro.cerrarTodasDe(usuario.getId(), MotivoDeCierreDeIngreso.REVOCACION);

        assertThat(repositorio.abiertasDe(usuario.getId())).isEmpty();
        assertThat(repositorio.findAll())
                .extracting(Ingreso::getMotivoFin)
                .containsOnly(MotivoDeCierreDeIngreso.REVOCACION);
    }

    @Test
    @DisplayName("la purga borra el rastro viejo: son datos personales con plazo")
    void laPurgaBorraLoViejo() {
        String viejo = UUID.randomUUID().toString();
        String reciente = UUID.randomUUID().toString();
        rastro.abrir(supervisor(), viejo, "10.0.0.7", null);
        rastro.abrir(supervisor(), reciente, "10.0.0.8", null);
        jdbc.update("UPDATE ingresos SET inicio = ? WHERE jti = ?",
                java.sql.Timestamp.from(Instant.now().minus(Duration.ofDays(400))), viejo);

        rastro.purgar();

        assertThat(repositorio.findByJti(viejo)).isEmpty();
        assertThat(repositorio.findByJti(reciente)).isPresent();
    }

    @Test
    @DisplayName("nada de esto puede hacer fallar la petición de una persona")
    void anotarNuncaLanza() {
        // Un jti nulo, un usuario nulo, una sesión que no existe: en el camino
        // real esto no debería pasar, y si pasa no puede impedir que alguien
        // entre a SICOT o cierre su sesión.
        assertThatCode(() -> {
            rastro.abrir(null, "x", "10.0.0.7", null);
            rastro.huboActividad(null);
            rastro.huboActividad("no-existe");
            rastro.cerrar("no-existe", MotivoDeCierreDeIngreso.CIERRE);
            rastro.cerrarTodasDe(null, MotivoDeCierreDeIngreso.CIERRE);
        }).doesNotThrowAnyException();

        assertThat(repositorio.count()).isZero();
    }

    private Usuario supervisor() {
        return usuarios.findByEmail("supervisor@soy.sena.edu.co").orElseThrow();
    }

    /**
     * Deja la fila como si su última actividad hubiera sido hace tanto, y olvida
     * lo que el servicio recuerda en memoria sobre ella. Por SQL porque mover
     * una fecha hacia atrás no es algo que el código de producción pueda hacer
     * —ni deba— y es la única forma de simular el paso del tiempo.
     */
    private void envejecerActividad(String jti, Duration cuanto) {
        envejecer(jti, cuanto, cuanto);
    }

    /**
     * Las dos fechas por separado, que es lo que permite representar el caso de
     * verdad: una sesión que empezó hace nueve horas y cuya última actividad fue
     * veinte minutos después.
     */
    private void envejecer(String jti, Duration haceCuantoEmpezo, Duration haceCuantoFueLoUltimo) {
        jdbc.update("UPDATE ingresos SET inicio = ?, ultima_actividad = ? WHERE jti = ?",
                java.sql.Timestamp.from(Instant.now().minus(haceCuantoEmpezo)),
                java.sql.Timestamp.from(Instant.now().minus(haceCuantoFueLoUltimo)), jti);
    }
}
