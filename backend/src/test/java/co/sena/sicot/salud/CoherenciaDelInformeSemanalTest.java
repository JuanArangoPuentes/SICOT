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
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;

import java.time.Duration;
import java.time.Instant;
import java.util.UUID;

/**
 * El informe entero, con una semana verosímil, comprobado como texto que va a
 * leer una persona.
 *
 * <h2>De dónde sale esta clase</h2>
 * De leer un informe de verdad. Las otras pruebas comprueban fragmentos
 * —«contiene esto», «no contiene aquello»— y con eso el informe llegó a decir
 * <b>«1 veces»</b>, <b>«1 todavía abiertas»</b> y a repetir el año dos veces en
 * la cabecera. Ninguna aserción sobre fragmentos lo nota; leerlo completo, sí.
 *
 * <p>Así que lo que se descubrió leyendo queda aquí como guardián: el informe
 * se rinde entero y se comprueba que no haya ni una concordancia rota. Un
 * informe que escribe «1 veces» se lee como generado por una máquina, y lo que
 * se pidió es que lo lea el técnico del Centro.
 *
 * <p>Además lo imprime. No es ruido: cuando alguien cambie la redacción, esa
 * salida es la forma de volver a leerlo sin montar nada.
 */
class CoherenciaDelInformeSemanalTest extends PruebaDeIntegracion {

    @Autowired private InformeSemanalDelServidor informe;
    @Autowired private IngresoRepository ingresos;
    @Autowired private MuestraDeRendimientoRepository muestras;
    @Autowired private UsuarioRepository usuarios;
    @Autowired private VigilanciaDeSeguridad vigilancia;

    /**
     * Números en singular seguidos de un sustantivo en plural. El lookbehind es
     * necesario: sin él, «11 ingresos» contendría «1 ingresos» y la prueba
     * fallaría con un informe correcto.
     */
    private static final java.util.regex.Pattern CONCORDANCIA_ROTA =
            java.util.regex.Pattern.compile("(?<![0-9])1 (veces|ingresos|personas|muestras tomadas"
                    + "|hechos graves|cerradas|caducadas|revocadas|todavía abiertas)");

    @Test
    @org.junit.jupiter.api.DisplayName("el informe completo se lee como español, sin concordancias rotas")
    void elInformeCompletoSeLeeComoEspanol() {
        Usuario sup = usuarios.findByEmail("supervisor@soy.sena.edu.co").orElseThrow();
        Usuario ges = usuarios.findByEmail("gestion@soy.sena.edu.co").orElseThrow();
        Usuario adm = usuarios.findByEmail("administrador@soy.sena.edu.co").orElseThrow();

        // El supervisor: escritorio en la oficina y el APK en bodega.
        for (int d = 0; d < 5; d++) {
            ingreso(sup, "10.20.3.44", ClienteDeAcceso.ESCRITORIO, "Escritorio · Windows",
                    Duration.ofMinutes(95 + d * 7), MotivoDeCierreDeIngreso.CIERRE, d);
            ingreso(sup, "190.85.12.7", ClienteDeAcceso.ANDROID, "Android · app de SICOT",
                    Duration.ofMinutes(12 + d), MotivoDeCierreDeIngreso.CADUCIDAD, d);
        }
        // Gestión, por navegador.
        for (int d = 0; d < 3; d++) {
            ingreso(ges, "10.20.3.51", ClienteDeAcceso.NAVEGADOR, "Windows · Chrome",
                    Duration.ofMinutes(40 + d * 11), MotivoDeCierreDeIngreso.CIERRE, d);
        }
        // El administrador entra una vez, un rato corto.
        ingreso(adm, "10.20.3.9", ClienteDeAcceso.NAVEGADOR, "Windows · Edge",
                Duration.ZERO, null, 1);
        // Y el servidor MCP, actuando por alguien.
        ingreso(sup, "172.18.0.9", ClienteDeAcceso.AGENTE, "servidor MCP de SICOT",
                Duration.ofMinutes(3), MotivoDeCierreDeIngreso.CIERRE, 2);

        // Seguridad: ruido normal, un rociado y un bloqueo.
        for (int i = 0; i < 1_240; i++) {
            vigilancia.anotar(TipoEventoDeSeguridad.PETICION_MALFORMADA, "45.134.26.8", null, null);
        }
        for (int i = 0; i < 37; i++) {
            vigilancia.anotar(TipoEventoDeSeguridad.TOKEN_RECHAZADO, "190.85.12.7", null, null);
        }
        for (int i = 0; i < 4; i++) {
            vigilancia.anotar(TipoEventoDeSeguridad.INTENTO_FALLIDO, "45.134.26.8",
                    "director.general@sena.edu.co", "El correo no corresponde a ninguna cuenta de SICOT.");
        }
        vigilancia.anotar(TipoEventoDeSeguridad.INTENTO_FALLIDO, "10.20.3.51",
                "gestion@soy.sena.edu.co", "La cuenta existe y la contraseña no coincide.");
        vigilancia.anotar(TipoEventoDeSeguridad.BLOQUEO_POR_INTENTOS, "45.134.26.8",
                "supervisor@soy.sena.edu.co",
                "Se alcanzó el tope de 5 intentos fallidos sobre esta cuenta; queda bloqueada 15 minutos.");
        vigilancia.volcarAgrupados();

        // Rendimiento: una semana tranquila con una tarde pesada y un reinicio.
        muestras.save(new MuestraDeRendimiento(null, null, null, null, 210, 768, 44, false));
        for (int i = 0; i < 40; i++) {
            boolean tarde = i == 25 || i == 26;
            muestras.save(new MuestraDeRendimiento(
                    tarde ? 980L : 120L, 0L,
                    tarde ? 870 : 46,
                    tarde ? 9_400 : 320,
                    tarde ? 540 : 230, 768, tarde ? 61 : 42, true));
        }

        String texto = informe.redactar(
                Instant.now().minus(Duration.ofDays(3)), Instant.now().plus(Duration.ofDays(1)));
        System.out.println("\n<<<<<<<<<< INFORME >>>>>>>>>>\n" + texto + "\n<<<<<<<<<< FIN >>>>>>>>>>\n");

        java.util.regex.Matcher roto = CONCORDANCIA_ROTA.matcher(texto);
        org.assertj.core.api.Assertions.assertThat(roto.find() ? roto.group() : null)
                .as("el informe escribió un número en singular con un sustantivo en plural")
                .isNull();

        // Y las piezas que esta siembra garantiza que existan, para que la
        // prueba falle si una sección desaparece en una refactorización.
        org.assertj.core.api.Assertions.assertThat(texto)
                .contains("1. QUIÉN ENTRÓ, DESDE DÓNDE Y CUÁNTO TIEMPO")
                .contains("2. INTENTOS DE ENTRAR SIN PERMISO")
                .contains("3. ¿ESTUVO LENTO?")
                .contains("4. RESPALDO Y ESPACIO")
                .contains("LO QUE ESTE INFORME NO DICE")
                .contains("1 todavía abierta")
                .contains("1 vez · 10.20.3.51")
                // Agrupado: 1 240 ocurrencias en UNA fila. Si el informe contara
                // filas en vez de sumar `veces`, aquí diría «1».
                .contains("1240 · petición rechazada por mal formada");
    }

    private void ingreso(Usuario u, String ip, ClienteDeAcceso c, String disp,
                         Duration actividad, MotivoDeCierreDeIngreso motivo, int diasAtras) {
        Instant inicio = Instant.now().minus(Duration.ofDays(diasAtras)).minus(Duration.ofHours(6));
        Ingreso i = new Ingreso(u, UUID.randomUUID().toString(), ip, c, disp, inicio);
        i.huboActividad(inicio.plus(actividad));
        if (motivo != null) i.cerrar(inicio.plus(actividad), motivo);
        ingresos.save(i);
    }
}
