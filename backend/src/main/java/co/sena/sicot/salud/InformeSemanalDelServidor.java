package co.sena.sicot.salud;

import co.sena.sicot.config.ZonaHoraria;
import co.sena.sicot.entity.EventoDeSeguridad;
import co.sena.sicot.entity.Ingreso;
import co.sena.sicot.entity.MuestraDeRendimiento;
import co.sena.sicot.entity.enums.ClienteDeAcceso;
import co.sena.sicot.entity.enums.GravedadDeEvento;
import co.sena.sicot.entity.enums.MotivoDeCierreDeIngreso;
import co.sena.sicot.entity.enums.TipoEventoDeSeguridad;
import co.sena.sicot.repository.EventoDeSeguridadRepository;
import co.sena.sicot.repository.IngresoRepository;
import co.sena.sicot.repository.MuestraDeRendimientoRepository;
import co.sena.sicot.service.EmailService;
import co.sena.sicot.vigilancia.RastroDeIngresos;
import io.micrometer.core.instrument.MeterRegistry;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.ObjectProvider;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.data.domain.Limit;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.io.IOException;
import java.nio.file.Files;
import java.nio.file.Path;
import java.time.Clock;
import java.time.DayOfWeek;
import java.time.Duration;
import java.time.Instant;
import java.time.LocalDate;
import java.time.ZoneId;
import java.time.format.DateTimeFormatter;
import java.time.temporal.TemporalAdjusters;
import java.util.ArrayList;
import java.util.Comparator;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.TreeMap;

/**
 * El informe semanal del estado del servidor: qué pasó, quién entró, desde
 * dónde, cuánto tiempo, si hubo intentos de entrar sin permiso y si estuvo
 * lento.
 *
 * <h2>La regla de este archivo: NO INVENTAR NADA</h2>
 * Cada número sale de una fila que alguien escribió cuando el hecho ocurrió
 * (V27). Donde no hay datos, el informe <b>dice que no hay datos</b> en vez de
 * escribir un cero, porque un cero se lee como «no pasó nada» y no es lo mismo
 * que «no se midió».
 *
 * <p>Y lleva al final una sección con <b>lo que el informe NO dice</b>. No es
 * humildad decorativa: la etiqueta del dispositivo la declara el cliente y no
 * es una prueba, el tiempo es «con actividad» y tiene precisión de cinco
 * minutos, y las cifras de rendimiento son muestras, no una vigilancia
 * continua. Quien recibe esto va a tomar decisiones con él; tiene que saber
 * hasta dónde llega.
 *
 * <h2>Por qué está separado en dos métodos</h2>
 * {@link #redactar} solo lee y devuelve texto, así que se puede comprobar
 * entero en una prueba sin servidor de correo. {@link #enviarElSemanal} es lo
 * único que hace entrada y salida. Es el mismo reparto que permite comprobar
 * que el informe dice la verdad, que es justo lo que se pidió.
 *
 * <h2>Tres salidas, como los informes de incidencia</h2>
 * Log, archivo y correo, por el mismo motivo que {@link InformeParaElTecnico}:
 * un informe que solo existe en el log es un informe que nadie leyó, y uno que
 * solo se mandó por correo desaparece si el correo falla.
 */
@Component
public class InformeSemanalDelServidor {

    private static final Logger log = LoggerFactory.getLogger(InformeSemanalDelServidor.class);

    /** Topes de lectura. Ninguna de estas tablas tiene tamaño garantizado. */
    private static final int MAX_INGRESOS = 20_000;
    private static final int MAX_MUESTRAS = 10_000;
    private static final int MAX_GRAVES = 50;
    private static final int MAX_ORIGENES = 10;
    private static final int MAX_PERSONAS = 20;

    private static final DateTimeFormatter DIA =
            DateTimeFormatter.ofPattern("d 'de' MMMM 'de' yyyy", Locale.of("es", "CO"));
    private static final DateTimeFormatter DIA_SIN_ANIO =
            DateTimeFormatter.ofPattern("d 'de' MMMM", Locale.of("es", "CO"));
    private static final DateTimeFormatter DIA_Y_HORA =
            DateTimeFormatter.ofPattern("EEEE d 'de' MMMM, HH:mm", Locale.of("es", "CO"));
    private static final DateTimeFormatter FECHA_DE_ARCHIVO =
            DateTimeFormatter.ofPattern("yyyyMMdd-HHmmss");

    private final IngresoRepository ingresos;
    private final EventoDeSeguridadRepository eventos;
    private final MuestraDeRendimientoRepository muestras;
    private final SaludDelSistema salud;
    private final MeterRegistry registro;
    private final Clock reloj;

    /**
     * {@link ObjectProvider} por lo mismo que en {@link InformeParaElTecnico}:
     * el correo avisa de sus propios fallos a la salud del sistema, y pedirlo
     * en el constructor cerraría un círculo que impide arrancar.
     */
    private final ObjectProvider<EmailService> correo;

    private final String destinatario;
    private final Path directorio;

    public InformeSemanalDelServidor(IngresoRepository ingresos,
                                     EventoDeSeguridadRepository eventos,
                                     MuestraDeRendimientoRepository muestras,
                                     SaludDelSistema salud,
                                     MeterRegistry registro,
                                     Clock reloj,
                                     ObjectProvider<EmailService> correo,
                                     @Value("${sicot.estatus.email:}") String destinatario,
                                     @Value("${sicot.salud.informes-directorio:}") String directorio) {
        this.ingresos = ingresos;
        this.eventos = eventos;
        this.muestras = muestras;
        this.salud = salud;
        this.registro = registro;
        this.reloj = reloj;
        this.correo = correo;
        this.destinatario = destinatario == null || destinatario.isBlank() ? null : destinatario.trim();
        this.directorio = directorio == null || directorio.isBlank() ? null : Path.of(directorio);
    }

    /**
     * Cubre la semana COMPLETA anterior, de lunes a domingo, y no «los últimos
     * siete días»: así dos informes seguidos no se solapan ni dejan huecos, y
     * «la semana del 24 al 30» significa lo mismo para quien lo lee y para quien
     * lo revisa dentro de un mes.
     */
    @Scheduled(cron = "${sicot.estatus.cron}", zone = ZonaHoraria.PROPIEDAD)
    public void enviarElSemanal() {
        try {
            Semana semana = semanaAnterior(LocalDate.now(reloj), reloj.getZone());

            String cuerpo = redactar(semana.desde(), semana.hasta());
            String asunto = "SICOT · estado del servidor, semana del "
                    + semana.primerDia().format(DIA) + " al " + semana.ultimoDia().format(DIA);

            log.info("\n{}", cuerpo);
            guardar(cuerpo);
            entregar(asunto, cuerpo);
        } catch (RuntimeException e) {
            // Un informe que falla no puede tumbar el planificador, que es el
            // mismo que cierra sesiones caducadas y purga tablas.
            log.error("No se pudo preparar el informe semanal del servidor: {}", e.getMessage(), e);
        }
    }

    /**
     * La semana que cubre un informe: lunes a domingo, con los dos instantes
     * que acotan la consulta.
     */
    record Semana(LocalDate primerDia, LocalDate ultimoDia, Instant desde, Instant hasta) { }

    /**
     * La semana COMPLETA anterior a {@code hoy}, de lunes a domingo.
     *
     * <h2>Por qué está extraído y no dentro de {@link #enviarElSemanal()}</h2>
     * Porque ese método atrapa todas las excepciones para no tumbar el
     * planificador, así que un error aquí no se notaría: saldría un informe de
     * la semana equivocada, con buen aspecto y datos reales de otro periodo. La
     * aritmética de fechas es justo donde eso pasa, y aquí se puede comprobar
     * con un calendario en la mano.
     *
     * <p>Semana completa anterior y no «los últimos siete días»: así dos
     * informes seguidos no se solapan ni dejan huecos, y «la semana del 30 de
     * noviembre» significa lo mismo para quien lo lee hoy y para quien lo
     * revise dentro de un mes.
     *
     * <p>{@code hasta} es el lunes siguiente a las 00:00, y la consulta lo usa
     * como límite ABIERTO ({@code < hasta}): sin eso, un ingreso del lunes a
     * las 00:00 en punto entraría en dos informes.
     */
    static Semana semanaAnterior(LocalDate hoy, ZoneId zona) {
        LocalDate lunes = hoy.with(TemporalAdjusters.previousOrSame(DayOfWeek.MONDAY)).minusWeeks(1);
        return new Semana(lunes, lunes.plusDays(6),
                lunes.atStartOfDay(zona).toInstant(),
                lunes.plusWeeks(1).atStartOfDay(zona).toInstant());
    }

    /**
     * Arma el texto. Solo lee; no manda nada. Público para que una prueba pueda
     * comprobar, con datos puestos a mano, que lo que dice es exactamente lo que
     * hay en las tablas.
     */
    @Transactional(readOnly = true)
    public String redactar(Instant desde, Instant hasta) {
        ZoneId zona = reloj.getZone();
        StringBuilder t = new StringBuilder();

        LocalDate primerDia = LocalDate.ofInstant(desde, zona);
        LocalDate ultimoDia = LocalDate.ofInstant(hasta, zona).minusDays(1);

        t.append("SICOT · ESTADO DEL SERVIDOR\n");
        // «del 28 de noviembre al 1 de diciembre de 2026», no «del 28 de
        // noviembre DE 2026 al 1 de diciembre DE 2026». El año se repite solo
        // cuando la semana cruza de un año al siguiente, que es cuando hace
        // falta de verdad.
        t.append("Semana del ")
                .append(primerDia.getYear() == ultimoDia.getYear()
                        ? primerDia.format(DIA_SIN_ANIO)
                        : primerDia.format(DIA))
                .append(" al ").append(ultimoDia.format(DIA)).append(".\n");
        t.append("Informe generado el ").append(LocalDate.now(reloj).format(DIA))
                .append(" por el propio servidor, sin intervención de nadie.\n");
        t.append("\n");

        List<Ingreso> delPeriodo = ingresos.entreFechas(desde, hasta, Limit.of(MAX_INGRESOS));
        List<MuestraDeRendimiento> rendimiento = muestras.comparablesEntre(desde, hasta, Limit.of(MAX_MUESTRAS));
        long reinicios = muestras.reiniciosEntre(desde, hasta);
        List<Object[]> porTipo = eventos.conteoPorTipo(desde, hasta);
        List<EventoDeSeguridad> graves =
                eventos.porGravedad(desde, hasta, GravedadDeEvento.GRAVE, Limit.of(MAX_GRAVES));

        resumen(t, delPeriodo, rendimiento, reinicios, porTipo, graves);
        seccionAccesos(t, delPeriodo, zona);
        seccionSeguridad(t, desde, hasta, porTipo, graves, zona);
        seccionRendimiento(t, rendimiento, reinicios, zona);
        seccionRespaldoYAlmacenamiento(t);
        seccionLoQueNoDice(t, delPeriodo.size());

        return t.toString();
    }

    // ── Resumen ─────────────────────────────────────────────────────────────

    private void resumen(StringBuilder t, List<Ingreso> delPeriodo,
                         List<MuestraDeRendimiento> rendimiento, long reinicios,
                         List<Object[]> porTipo, List<EventoDeSeguridad> graves) {
        t.append("EN UNA LÍNEA\n");
        long personas = delPeriodo.stream().map(i -> i.getUsuario().getId()).distinct().count();

        if (delPeriodo.isEmpty() && rendimiento.isEmpty() && porTipo.isEmpty()) {
            t.append("  No hay NINGÚN dato de esta semana. Eso no significa que no pasara nada: puede ser\n");
            t.append("  que el servidor estuviera apagado, o que el rastro se empezara a guardar después.\n");
            t.append("  Si el servidor estuvo encendido y en uso, esto es un problema que hay que mirar.\n\n");
            return;
        }

        t.append("  ").append(plural(delPeriodo.size(), "ingreso", "ingresos"))
                .append(" de ").append(plural(personas, "persona", "personas")).append(". ");
        if (graves.isEmpty()) {
            t.append("Sin hechos de seguridad graves. ");
        } else {
            t.append("ATENCIÓN: ")
                    .append(plural(graves.size(), "hecho grave de seguridad.", "hechos graves de seguridad."))
                    .append(' ');
        }
        if (reinicios > 0) {
            t.append("El backend arrancó ").append(plural(reinicios, "vez.", "veces."));
        } else {
            t.append("Sin reinicios del backend.");
        }
        t.append("\n\n");
    }

    // ── 1. Accesos ──────────────────────────────────────────────────────────

    private void seccionAccesos(StringBuilder t, List<Ingreso> delPeriodo, ZoneId zona) {
        t.append("1. QUIÉN ENTRÓ, DESDE DÓNDE Y CUÁNTO TIEMPO\n");

        if (delPeriodo.isEmpty()) {
            t.append("   No se registró ningún ingreso en esta semana.\n\n");
            return;
        }
        if (delPeriodo.size() >= MAX_INGRESOS) {
            t.append("   AVISO: se alcanzó el tope de ").append(MAX_INGRESOS)
                    .append(" ingresos leídos, así que lo que sigue cuenta SOLO esos.\n");
        }

        Map<ClienteDeAcceso, Integer> porCliente = new LinkedHashMap<>();
        Map<String, Integer> porDispositivo = new TreeMap<>();
        Map<String, Integer> porOrigen = new TreeMap<>();
        Map<String, long[]> porPersona = new LinkedHashMap<>();
        int cerradasPorLaPersona = 0;
        int revocadas = 0;
        int abiertas = 0;

        for (Ingreso i : delPeriodo) {
            porCliente.merge(i.getCliente(), 1, Integer::sum);
            porDispositivo.merge(i.getDispositivo() == null ? "(no declarado)" : i.getDispositivo(),
                    1, Integer::sum);
            porOrigen.merge(i.getOrigen() == null ? "(desconocida)" : i.getOrigen(), 1, Integer::sum);

            String persona = i.getUsuario().getNombre() + " <" + i.getUsuario().getEmail() + ">";
            long[] acumulado = porPersona.computeIfAbsent(persona, k -> new long[2]);
            acumulado[0]++;
            acumulado[1] += i.duracionConActividad().toMinutes();

            if (i.getMotivoFin() == MotivoDeCierreDeIngreso.CIERRE) cerradasPorLaPersona++;
            else if (i.getMotivoFin() == MotivoDeCierreDeIngreso.REVOCACION) revocadas++;
            else if (i.estaAbierto()) abiertas++;
        }

        t.append("   Con qué entraron (según lo declarado por el cliente):\n");
        porCliente.entrySet().stream()
                .sorted(Map.Entry.<ClienteDeAcceso, Integer>comparingByValue().reversed())
                .forEach(e -> t.append("     ").append(e.getValue()).append(" · ")
                        .append(e.getKey().etiqueta()).append("\n"));

        t.append("   Dispositivos distintos: ").append(porDispositivo.size()).append("\n");
        porDispositivo.entrySet().stream()
                .sorted(Map.Entry.<String, Integer>comparingByValue().reversed())
                .limit(MAX_PERSONAS)
                .forEach(e -> t.append("     ").append(e.getValue()).append(" · ")
                        .append(e.getKey()).append("\n"));

        t.append("   Direcciones de red desde las que se entró: ").append(porOrigen.size()).append("\n");
        porOrigen.entrySet().stream()
                .sorted(Map.Entry.<String, Integer>comparingByValue().reversed())
                .limit(MAX_ORIGENES)
                .forEach(e -> t.append("     ").append(e.getValue()).append(" · ")
                        .append(e.getKey()).append("\n"));

        t.append("   Tiempo CON ACTIVIDAD por persona (precisión de ")
                .append(RastroDeIngresos.GRANULARIDAD.toMinutes()).append(" minutos):\n");
        porPersona.entrySet().stream()
                .sorted(Comparator.comparingLong((Map.Entry<String, long[]> e) -> e.getValue()[1]).reversed())
                .limit(MAX_PERSONAS)
                .forEach(e -> t.append("     ").append(enHorasYMinutos(e.getValue()[1]))
                        .append(" en ").append(e.getValue()[0])
                        .append(e.getValue()[0] == 1 ? " ingreso" : " ingresos")
                        .append(" · ").append(e.getKey()).append("\n"));
        if (porPersona.size() > MAX_PERSONAS) {
            t.append("     (y ").append(porPersona.size() - MAX_PERSONAS).append(" personas más)\n");
        }

        int caducadas = delPeriodo.size() - cerradasPorLaPersona - revocadas - abiertas;
        t.append("   Cómo terminaron: ")
                .append(plural(cerradasPorLaPersona, "cerrada por la persona", "cerradas por la persona"))
                .append(", ").append(plural(caducadas, "caducada sin cerrarse", "caducadas sin cerrarse"));
        if (revocadas > 0) {
            t.append(", ").append(plural(revocadas, "revocada", "revocadas"))
                    .append(" (cambio de contraseña o desactivación)");
        }
        if (abiertas > 0) {
            t.append(", ").append(plural(abiertas, "todavía abierta", "todavía abiertas"));
        }
        t.append(".\n\n");
    }

    // ── 2. Seguridad ────────────────────────────────────────────────────────

    private void seccionSeguridad(StringBuilder t, Instant desde, Instant hasta,
                                  List<Object[]> porTipo, List<EventoDeSeguridad> graves, ZoneId zona) {
        t.append("2. INTENTOS DE ENTRAR SIN PERMISO Y OTROS HECHOS DE SEGURIDAD\n");

        if (porTipo.isEmpty()) {
            t.append("   No se detectó ningún hecho de seguridad en esta semana.\n\n");
            return;
        }

        if (!graves.isEmpty()) {
            t.append("   ── LO GRAVE, PRIMERO ──\n");
            for (EventoDeSeguridad e : graves) {
                t.append("     ").append(DIA_Y_HORA.format(e.getFecha().atZone(zona))).append(" · ")
                        .append(e.getTipo().descripcion());
                if (e.getCorreo() != null) t.append(" · cuenta: ").append(e.getCorreo());
                if (e.getOrigen() != null) t.append(" · desde: ").append(e.getOrigen());
                t.append("\n");
                if (e.getDetalle() != null) {
                    t.append("       ").append(e.getDetalle()).append("\n");
                }
            }
            if (graves.size() >= MAX_GRAVES) {
                t.append("     AVISO: hay más de ").append(MAX_GRAVES)
                        .append("; solo se listan los más recientes.\n");
            }
            t.append("\n");
        }

        t.append("   Recuento de la semana:\n");
        for (Object[] fila : porTipo) {
            TipoEventoDeSeguridad tipo = (TipoEventoDeSeguridad) fila[0];
            long cuantos = ((Number) fila[1]).longValue();
            t.append("     ").append(cuantos).append(" · ").append(tipo.descripcion()).append("\n");
        }

        List<Object[]> insistentes = eventos.origenesMasInsistentes(desde, hasta, Limit.of(MAX_ORIGENES));
        if (!insistentes.isEmpty()) {
            t.append("   Direcciones más insistentes (sin contar el ruido informativo):\n");
            for (Object[] fila : insistentes) {
                t.append("     ").append(plural(((Number) fila[1]).longValue(), "vez", "veces"))
                        .append(" · ").append(fila[0]).append("\n");
            }
            t.append("   Una dirección que aparece muchas veces no es prueba de un ataque, y muchas\n");
            t.append("   veces desde UNA sola dirección sí es el patrón que hay que mirar.\n");
        }
        t.append("\n");
    }

    // ── 3. Rendimiento ──────────────────────────────────────────────────────

    private void seccionRendimiento(StringBuilder t, List<MuestraDeRendimiento> rendimiento,
                                    long reinicios, ZoneId zona) {
        t.append("3. ¿ESTUVO LENTO?\n");

        if (reinicios > 0) {
            t.append("   El backend arrancó ").append(plural(reinicios, "vez", "veces"))
                    .append(" en la semana.\n");
            t.append("   Un arranque puede ser un despliegue previsto o una caída; esto no distingue\n");
            t.append("   entre los dos, solo cuenta cuántos hubo.\n");
        }

        if (rendimiento.isEmpty()) {
            t.append("   NO HAY MUESTRAS de rendimiento en esta semana, así que no se puede responder.\n");
            t.append("   No es un cero: es que no se midió.\n\n");
            return;
        }

        long peticiones = 0;
        long pesoMedia = 0;
        long sumaMedias = 0;
        MuestraDeRendimiento peor = null;
        MuestraDeRendimiento masMemoria = null;
        long errores = 0;

        for (MuestraDeRendimiento m : rendimiento) {
            if (m.getPeticiones() != null) peticiones += m.getPeticiones();
            if (m.getDuracionMediaMs() != null && m.getPeticiones() != null && m.getPeticiones() > 0) {
                // Media ponderada por peticiones. Promediar las medias daría el
                // mismo peso a un intervalo con dos peticiones que a uno con
                // mil, y eso es exactamente cómo se esconde una tarde lenta.
                sumaMedias += (long) m.getDuracionMediaMs() * m.getPeticiones();
                pesoMedia += m.getPeticiones();
            }
            if (m.getDuracionMaximaMs() != null
                    && (peor == null || peor.getDuracionMaximaMs() == null
                        || m.getDuracionMaximaMs() > peor.getDuracionMaximaMs())) {
                peor = m;
            }
            if (m.getHeapUsadoMb() != null
                    && (masMemoria == null || masMemoria.getHeapUsadoMb() == null
                        || m.getHeapUsadoMb() > masMemoria.getHeapUsadoMb())) {
                masMemoria = m;
            }
            // Es el acumulado desde el arranque (MuestreadorDeRendimiento), así
            // que vale el de la muestra más reciente. Con el máximo, una semana
            // con un reinicio contaba los errores de ANTES del reinicio y los
            // daba por «desde el último arranque» (revisión del 24-12-2026).
            if (m.getPeticionesConError() != null) errores = m.getPeticionesConError();
        }

        t.append("   ").append(plural(rendimiento.size(), "muestra tomada", "muestras tomadas")).append(".\n");
        t.append("   Peticiones atendidas: ").append(peticiones).append(".\n");
        if (pesoMedia > 0) {
            t.append("   Duración media de una petición: ").append(sumaMedias / pesoMedia).append(" ms.\n");
        } else {
            t.append("   Duración media: no se puede calcular (no hubo peticiones en las muestras).\n");
        }
        if (peor != null && peor.getDuracionMaximaMs() != null) {
            t.append("   La peor petición medida tardó ").append(peor.getDuracionMaximaMs())
                    .append(" ms, el ").append(DIA_Y_HORA.format(peor.getMomento().atZone(zona))).append(".\n");
        }
        if (masMemoria != null && masMemoria.getHeapUsadoMb() != null) {
            t.append("   Memoria: como máximo ").append(masMemoria.getHeapUsadoMb()).append(" MB en uso");
            if (masMemoria.getHeapMaximoMb() != null) {
                t.append(" de ").append(masMemoria.getHeapMaximoMb()).append(" MB disponibles");
            }
            t.append(" (el ").append(DIA_Y_HORA.format(masMemoria.getMomento().atZone(zona))).append(").\n");
        }
        t.append("   Errores del servidor (5xx) acumulados desde el último arranque: ").append(errores).append(".\n");
        t.append("   Un 401 o un 404 NO cuentan aquí: son respuestas correctas a peticiones\n");
        t.append("   incorrectas, y en SICOT el 404 es además deliberado.\n\n");
    }

    // ── 4. Respaldo y almacenamiento ────────────────────────────────────────

    private void seccionRespaldoYAlmacenamiento(StringBuilder t) {
        t.append("4. RESPALDO Y ESPACIO\n");

        Double horas = valorDelMedidor("sicot.respaldo.antiguedad.horas");
        if (horas == null) {
            t.append("   Antigüedad del último respaldo: no medida (¿está configurado RESPALDO_DIRECTORIO?).\n");
        } else if (horas < 0) {
            t.append("   NO SE ENCONTRÓ NINGÚN RESPALDO en la carpeta vigilada. Esto es lo más grave\n");
            t.append("   que puede decir este informe: hoy una pérdida de datos no se podría deshacer.\n");
        } else {
            t.append("   El respaldo más reciente tiene ").append(Math.round(horas)).append(" horas.\n");
        }

        Double bytes = valorDelMedidor("sicot.almacenamiento.documentos.bytes");
        if (bytes == null) {
            t.append("   Tamaño de los documentos guardados: no medido.\n");
        } else {
            t.append("   Documentos guardados dentro de la base: ")
                    .append(String.format(Locale.of("es", "CO"), "%.1f", bytes / (1024 * 1024)))
                    .append(" MB (el umbral de la ADR-003 son 5 GB).\n");
        }

        List<Servicio> caidos = salud.loQueDebeSaberElUsuario();
        if (caidos.isEmpty()) {
            t.append("   Ningún servicio está caído en este momento.\n");
        } else {
            t.append("   AHORA MISMO hay servicios caídos: ");
            t.append(String.join(", ", caidos.stream().map(Servicio::etiqueta).toList()));
            t.append(".\n");
        }
        t.append("\n");
    }

    // ── 5. Los límites, dichos en voz alta ──────────────────────────────────

    private void seccionLoQueNoDice(StringBuilder t, int ingresosLeidos) {
        t.append("LO QUE ESTE INFORME NO DICE\n");
        t.append("   · El dispositivo y el navegador los DECLARA el programa que se conecta, en una\n");
        t.append("     cabecera que cualquiera puede escribir. Sirve para saber con qué se trabaja\n");
        t.append("     normalmente; no sirve como prueba de nada.\n");
        t.append("   · El tiempo es «con actividad»: sale de las peticiones que de verdad llegan,\n");
        t.append("     y la marca se refresca como mucho una vez cada ")
                .append(RastroDeIngresos.GRANULARIDAD.toMinutes()).append(" minutos. Una sesión de\n");
        t.append("     un solo clic aparece como 0 minutos, y dejar la pantalla abierta sin tocar\n");
        t.append("     nada no suma tiempo.\n");
        t.append("   · El rendimiento son MUESTRAS cada pocos minutos, no vigilancia continua: un\n");
        t.append("     tirón de pocos segundos entre dos muestras puede no aparecer.\n");
        t.append("   · Los hechos informativos (tokens caducados, peticiones mal formadas) se cuentan\n");
        t.append("     agrupados, así que el total es exacto pero la hora de cada uno no se guarda.\n");
        t.append("   · Solo se ve lo que pasa DENTRO de SICOT. Nada de esto vigila el sistema\n");
        t.append("     operativo del servidor, su cortafuegos, ni los accesos por SSH.\n");
        if (ingresosLeidos >= MAX_INGRESOS) {
            t.append("   · Se alcanzó el tope de lectura de ingresos, así que los conteos de la sección 1\n");
            t.append("     son un mínimo, no un total.\n");
        }
        t.append("\n");
        t.append("Este informe lo genera SICOT solo, los lunes. Si deja de llegar, eso también es\n");
        t.append("información: significa que el servidor no arrancó el planificador o que el correo\n");
        t.append("dejó de funcionar.\n");
    }

    // ── Entrega ─────────────────────────────────────────────────────────────

    private Double valorDelMedidor(String nombre) {
        var medidor = registro.find(nombre).gauge();
        if (medidor == null) return null;
        double valor = medidor.value();
        return Double.isNaN(valor) ? null : valor;
    }

    private void guardar(String cuerpo) {
        if (directorio == null) return;
        try {
            Files.createDirectories(directorio);
            Path archivo = directorio.resolve(
                    "estado-" + FECHA_DE_ARCHIVO.format(java.time.LocalDateTime.now(reloj)) + ".txt");
            Files.writeString(archivo, cuerpo);
            log.info("Informe semanal guardado en {}", archivo);
        } catch (IOException | RuntimeException e) {
            log.warn("No se pudo guardar el informe semanal en {}: {}", directorio, e.getMessage());
        }
    }

    private void entregar(String asunto, String cuerpo) {
        if (destinatario == null) {
            log.warn("sicot.estatus.email está vacío: el informe semanal NO se envió por correo. "
                    + "Queda en el log y, si está configurado, en la carpeta de informes.");
            return;
        }
        try {
            EmailService servicio = correo.getIfAvailable();
            if (servicio == null || !servicio.estaConfigurado()) {
                log.warn("El correo no está configurado: el informe semanal no se envió a {}.", destinatario);
                return;
            }
            servicio.enviar(destinatario, asunto, cuerpo);
            log.info("Informe semanal enviado a {}", destinatario);
        } catch (RuntimeException e) {
            log.error("No se pudo enviar el informe semanal a {}: {}", destinatario, e.getMessage());
        }
    }

    /**
     * «1 ingreso» / «3 ingresos». Existe porque sin ella el informe escribía
     * «1 veces» y «1 todavía abiertas», y eso solo se descubre LEYENDO el texto
     * entero: ninguna aserción sobre fragmentos lo nota. Un informe que no
     * concuerda se lee como generado por una máquina, y lo que se pidió es que
     * lo lea una persona.
     */
    private static String plural(long cuantos, String singular, String plural) {
        return cuantos + " " + (cuantos == 1 ? singular : plural);
    }

    /** Para que «90 minutos» se lea «1 h 30 min», que es como lo diría una persona. */
    private static String enHorasYMinutos(long minutos) {
        Duration d = Duration.ofMinutes(minutos);
        long horas = d.toHours();
        long resto = d.toMinutesPart();
        if (horas == 0) return resto + " min";
        return horas + " h " + resto + " min";
    }
}
