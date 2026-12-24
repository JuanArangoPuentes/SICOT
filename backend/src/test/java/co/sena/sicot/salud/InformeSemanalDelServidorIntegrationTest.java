package co.sena.sicot.salud;

import co.sena.sicot.PruebaDeIntegracion;
import co.sena.sicot.entity.Ingreso;
import co.sena.sicot.entity.MuestraDeRendimiento;
import co.sena.sicot.entity.Usuario;
import co.sena.sicot.entity.enums.ClienteDeAcceso;
import co.sena.sicot.entity.enums.MotivoDeCierreDeIngreso;
import co.sena.sicot.entity.enums.TipoEventoDeSeguridad;
import co.sena.sicot.repository.IngresoRepository;
import co.sena.sicot.repository.MuestraDeRendimientoRepository;
import co.sena.sicot.repository.UsuarioRepository;
import co.sena.sicot.vigilancia.VigilanciaDeSeguridad;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

import static org.assertj.core.api.Assertions.assertThat;

/**
 * El informe semanal, y la única regla que no puede romper: <b>no inventar
 * nada</b>.
 *
 * <p>Por eso esta clase no comprueba «que el informe se genere». Comprueba que
 * los números que escribe son exactamente los que hay en las tablas, que donde
 * no hay datos lo DICE en vez de poner un cero, y que siempre lleva al final
 * los límites de lo que afirma. Un informe de estado que exagera o tranquiliza
 * es peor que no tener informe, porque alguien va a decidir con él.
 */
class InformeSemanalDelServidorIntegrationTest extends PruebaDeIntegracion {

    @Autowired
    private InformeSemanalDelServidor informe;

    @Autowired
    private IngresoRepository ingresos;

    @Autowired
    private MuestraDeRendimientoRepository muestras;

    @Autowired
    private UsuarioRepository usuarios;

    @Autowired
    private VigilanciaDeSeguridad vigilancia;

    private final Instant desde = Instant.now().minus(Duration.ofDays(2));
    private final Instant hasta = Instant.now().plus(Duration.ofDays(1));

    @Test
    @DisplayName("sin ningún dato lo dice, y advierte de que un cero no es lo mismo")
    void sinDatosNoFingeQueNoPasoNada() {
        String texto = informe.redactar(desde, hasta);

        assertThat(texto).contains("No hay NINGÚN dato de esta semana");
        assertThat(texto)
                .as("un cero se lee como «todo bien»; «no se midió» es otra cosa")
                .contains("Eso no significa que no pasara nada");
        assertThat(texto).contains("No se registró ningún ingreso");
        assertThat(texto).contains("No se detectó ningún hecho de seguridad");
        assertThat(texto).contains("NO HAY MUESTRAS de rendimiento");
    }

    @Test
    @DisplayName("los ingresos salen con su dispositivo, su origen y su tiempo real")
    void losIngresosSalenConLoQueDeVerdadSeGuardo() {
        Usuario supervisor = usuarios.findByEmail("supervisor@soy.sena.edu.co").orElseThrow();
        // Una sesión de 45 minutos de actividad, cerrada por la persona.
        guardarIngreso(supervisor, "10.0.0.7", ClienteDeAcceso.ESCRITORIO, "Escritorio · Windows",
                Duration.ofMinutes(45), MotivoDeCierreDeIngreso.CIERRE);
        // Y una de 15 que caducó sola.
        guardarIngreso(supervisor, "10.0.0.8", ClienteDeAcceso.ANDROID, "Android · app de SICOT",
                Duration.ofMinutes(15), MotivoDeCierreDeIngreso.CADUCIDAD);

        String texto = informe.redactar(desde, hasta);

        assertThat(texto).contains("2 ingresos de 1 persona");
        assertThat(texto).contains("aplicación de escritorio");
        assertThat(texto).contains("aplicación de Android");
        assertThat(texto).contains("Escritorio · Windows");
        assertThat(texto).contains("10.0.0.7");
        // 45 + 15 = 60 minutos, y se lee como lo diría una persona.
        assertThat(texto).contains("1 h 0 min");
        // En singular. La versión anterior de esta aserción decía «1 cerradas» y
        // daba por bueno el error, que es lo que pasa cuando se comprueban
        // fragmentos sin leer nunca el texto completo.
        assertThat(texto).contains("1 cerrada por la persona");
    }

    @Test
    @DisplayName("el tiempo se presenta como «con actividad» y con su precisión, no como un dato exacto")
    void elTiempoSePresentaConSuPrecision() {
        guardarIngreso(usuarios.findByEmail("supervisor@soy.sena.edu.co").orElseThrow(),
                "10.0.0.7", ClienteDeAcceso.NAVEGADOR, "Windows · Chrome",
                Duration.ofMinutes(30), MotivoDeCierreDeIngreso.CIERRE);

        String texto = informe.redactar(desde, hasta);

        assertThat(texto).contains("Tiempo CON ACTIVIDAD");
        assertThat(texto).contains("precisión de 5 minutos");
        assertThat(texto)
                .as("quien lee tiene que saber que una sesión de un clic sale como 0")
                // Sin el principio de la frase: al reescribir ese párrafo para
                // que se leyera mejor, el salto de línea cayó en medio y esta
                // aserción falló con un informe correcto. Se comprueba la parte
                // que no depende de dónde corte la línea.
                .contains("un solo clic aparece como 0 minutos");
    }

    @Test
    @DisplayName("el dispositivo se presenta como declaración del cliente, no como prueba")
    void elDispositivoNoSePresentaComoPrueba() {
        guardarIngreso(usuarios.findByEmail("supervisor@soy.sena.edu.co").orElseThrow(),
                "10.0.0.7", ClienteDeAcceso.ESCRITORIO, "Escritorio · Windows",
                Duration.ofMinutes(10), MotivoDeCierreDeIngreso.CIERRE);

        String texto = informe.redactar(desde, hasta);

        assertThat(texto).contains("según lo declarado por el cliente");
        assertThat(texto).contains("no sirve como prueba de nada");
    }

    @Test
    @DisplayName("un hecho grave sale primero, con su hora y su cuenta")
    void loGraveSaleDestacado() {
        vigilancia.anotar(TipoEventoDeSeguridad.BLOQUEO_POR_INTENTOS, "203.0.113.9",
                "supervisor@soy.sena.edu.co", "Cinco intentos seguidos sobre esta cuenta.");

        String texto = informe.redactar(desde, hasta);

        assertThat(texto).contains("ATENCIÓN: 1 hecho grave de seguridad");
        assertThat(texto).contains("── LO GRAVE, PRIMERO ──");
        assertThat(texto).contains("bloqueo temporal por acumular intentos fallidos");
        assertThat(texto).contains("supervisor@soy.sena.edu.co");
        assertThat(texto).contains("203.0.113.9");
    }

    @Test
    @DisplayName("el recuento informativo dice las ocurrencias reales, no las filas")
    void elRecuentoDiceLasOcurrenciasReales() {
        for (int i = 0; i < 1_500; i++) {
            vigilancia.anotar(TipoEventoDeSeguridad.PETICION_MALFORMADA, "198.51.100.1", null, null);
        }
        vigilancia.volcarAgrupados();

        String texto = informe.redactar(desde, hasta);

        assertThat(texto)
                .as("son 1.500 peticiones agrupadas en UNA fila: el informe no puede decir «1»")
                .contains("1500 · petición rechazada por mal formada");
    }

    @Test
    @DisplayName("sin hechos graves lo dice en el resumen, sin alarmar")
    void sinHechosGravesLoDice() {
        vigilancia.anotar(TipoEventoDeSeguridad.INTENTO_FALLIDO, "203.0.113.9", "a@b.co", null);
        guardarIngreso(usuarios.findByEmail("supervisor@soy.sena.edu.co").orElseThrow(),
                "10.0.0.7", ClienteDeAcceso.NAVEGADOR, "Windows · Chrome",
                Duration.ofMinutes(5), MotivoDeCierreDeIngreso.CIERRE);

        String texto = informe.redactar(desde, hasta);

        assertThat(texto).contains("Sin hechos de seguridad graves");
        assertThat(texto).doesNotContain("ATENCIÓN");
    }

    @Test
    @DisplayName("la media de duración se pondera por peticiones, no por muestras")
    void laMediaSePonderaPorPeticiones() {
        // Un intervalo tranquilo con 2 peticiones rápidas y otro cargado con
        // 1.000 lentas. Promediar las dos medias daría ~525 ms y escondería que
        // casi todo el mundo esperó 1.000.
        muestras.save(new MuestraDeRendimiento(2L, 0L, 50, 60, 100, 768, 30, true));
        muestras.save(new MuestraDeRendimiento(1_000L, 0L, 1_000, 3_000, 200, 768, 40, true));

        String texto = informe.redactar(desde, hasta);

        assertThat(texto).contains("Peticiones atendidas: 1002");
        assertThat(texto)
                .as("la media ponderada sale cerca de 998 ms, no de 525")
                .contains("Duración media de una petición: 998 ms");
        assertThat(texto).contains("La peor petición medida tardó 3000 ms");
    }

    @Test
    @DisplayName("una muestra no comparable se cuenta como reinicio y no como un cero")
    void lasNoComparablesSonReinicios() {
        muestras.save(new MuestraDeRendimiento(null, null, null, null, 100, 768, 30, false));
        muestras.save(new MuestraDeRendimiento(10L, 0L, 20, 40, 110, 768, 31, true));

        String texto = informe.redactar(desde, hasta);

        assertThat(texto).contains("El backend arrancó 1 vez");
        assertThat(texto)
                .as("promediar un nulo como cero diría que el servidor no atendió nada")
                .contains("Peticiones atendidas: 10");
    }

    @Test
    @DisplayName("los 5xx son los del último arranque, aunque antes del reinicio hubiera más")
    void losErroresSonLosDelUltimoArranque() {
        // El contador de 5xx de cada muestra es el acumulado desde el arranque.
        // Con un reinicio en medio, el máximo de la semana era el de antes del
        // reinicio, y el informe lo daba por «desde el último arranque».
        muestras.save(new MuestraDeRendimiento(50L, 3L, 20, 40, 100, 768, 30, true));
        muestras.save(new MuestraDeRendimiento(80L, 7L, 20, 40, 100, 768, 30, true));
        muestras.save(new MuestraDeRendimiento(null, null, null, null, 100, 768, 30, false));
        muestras.save(new MuestraDeRendimiento(10L, 1L, 20, 40, 110, 768, 31, true));

        String texto = informe.redactar(desde, hasta);

        assertThat(texto).contains("Errores del servidor (5xx) acumulados desde el último arranque: 1.");
    }

    @Test
    @DisplayName("siempre lleva los límites de lo que afirma, con datos o sin ellos")
    void siempreDiceSusLimites() {
        String vacio = informe.redactar(desde, hasta);
        guardarIngreso(usuarios.findByEmail("supervisor@soy.sena.edu.co").orElseThrow(),
                "10.0.0.7", ClienteDeAcceso.NAVEGADOR, "Windows · Chrome",
                Duration.ofMinutes(5), MotivoDeCierreDeIngreso.CIERRE);
        String conDatos = informe.redactar(desde, hasta);

        for (String texto : new String[] { vacio, conDatos }) {
            assertThat(texto).contains("LO QUE ESTE INFORME NO DICE");
            assertThat(texto).contains("son MUESTRAS cada pocos minutos, no vigilancia continua");
            assertThat(texto).contains("Solo se ve lo que pasa DENTRO de SICOT");
            assertThat(texto)
                    .as("quien lo reciba tiene que saber que el sistema operativo no está vigilado aquí")
                    .contains("ni los accesos por SSH");
            assertThat(texto).contains("Si deja de llegar, eso también es");
        }
    }

    @Test
    @DisplayName("lo de fuera de la ventana no entra en el informe")
    void loDeFueraDeLaVentanaNoEntra() {
        guardarIngreso(usuarios.findByEmail("supervisor@soy.sena.edu.co").orElseThrow(),
                "10.0.0.7", ClienteDeAcceso.NAVEGADOR, "Windows · Chrome",
                Duration.ofMinutes(30), MotivoDeCierreDeIngreso.CIERRE);

        // Una ventana que acaba antes de que empezara ese ingreso.
        String texto = informe.redactar(
                Instant.now().minus(Duration.ofDays(30)), Instant.now().minus(Duration.ofDays(20)));

        assertThat(texto).contains("No se registró ningún ingreso");
        assertThat(texto).doesNotContain("10.0.0.7");
    }

    private void guardarIngreso(Usuario usuario, String origen, ClienteDeAcceso cliente,
                                String dispositivo, Duration actividad, MotivoDeCierreDeIngreso motivo) {
        Instant inicio = Instant.now().minus(Duration.ofHours(3));
        Ingreso ingreso = new Ingreso(usuario, UUID.randomUUID().toString(), origen,
                cliente, dispositivo, inicio);
        ingreso.huboActividad(inicio.plus(actividad));
        if (motivo != null) {
            ingreso.cerrar(inicio.plus(actividad), motivo);
        }
        ingresos.save(ingreso);
    }
}
