package co.sena.sicot.service;

import co.sena.sicot.dto.seguimiento.ContratoSeguimiento;
import co.sena.sicot.dto.seguimiento.ResumenDelSeguimiento;
import co.sena.sicot.dto.seguimiento.SeguimientoResponse;
import co.sena.sicot.entity.enums.EstadoContrato;
import co.sena.sicot.ia.BloqueDocumento;
import co.sena.sicot.ia.BloqueDocumento.Alineacion;
import co.sena.sicot.ia.BloqueDocumento.Celda;
import co.sena.sicot.ia.BloqueDocumento.Fila;
import co.sena.sicot.ia.BloqueDocumento.Tramo;
import co.sena.sicot.ia.DocumentoFormal;
import co.sena.sicot.ia.FormatoInstitucional;
import co.sena.sicot.ia.PdfInstitucional;
import org.springframework.stereotype.Component;

import java.time.format.DateTimeFormatter;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.function.Function;
import java.util.stream.Collectors;
import java.util.stream.Stream;

/**
 * El avance de los supervisores en un PDF que la Subdirección pueda imprimir o
 * llevar a una reunión.
 *
 * <h2>Por qué se arma con lo mismo que la pantalla</h2>
 * Recibe el {@link SeguimientoResponse} ya calculado y solo lo dibuja: las
 * cifras, la frase, el orden y lo que falta en cada contrato vienen contados.
 * Si el informe hiciera su propia cuenta, algún día diría dos atrasados y la
 * pantalla tres, y se llevaría a la reunión el que estuviera mal.
 *
 * <h2>Por qué no lleva código de formato</h2>
 * El SENA no tiene un formato para esto. Usa el dibujante de los documentos
 * oficiales por su logo y su letra, así que cada hoja dice al pie que es un
 * reporte interno: que nadie lo archive como si fuera un GCCON.
 */
@Component
public class InformeDeSeguimiento {

    static final String REPORTE_INTERNO = "Reporte interno de SICOT";

    private static final DateTimeFormatter FECHA = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    /** Carta con márgenes de 1,25 cm: la tabla tiene ocho columnas y la hoja va en vertical, como se archiva. */
    private static final FormatoInstitucional FORMATO = new FormatoInstitucional(null, null, REPORTE_INTERNO,
            FormatoInstitucional.Encabezado.NINGUNO, null, REPORTE_INTERNO, FormatoInstitucional.Familia.CALIBRI, 10f,
            new FormatoInstitucional.Logo(FormatoInstitucional.Imagen.VERDE, Float.NaN, 28f, 42f, 39.8f, false),
            new FormatoInstitucional.Pagina(36f, 36f, 40f, 735f),
            new FormatoInstitucional.EstiloPie(FormatoInstitucional.Familia.CALIBRI, 8f, 30f,
                    FormatoInstitucional.Familia.CALIBRI, 8f, 18f));

    private static final List<Float> ANCHOS = List.of(78f, 108f, 74f, 42f, 50f, 52f, 54f, 82f);

    private final PdfInstitucional pdf;

    public InformeDeSeguimiento(PdfInstitucional pdf) {
        this.pdf = pdf;
    }

    public byte[] generar(SeguimientoResponse datos) {
        ResumenDelSeguimiento r = datos.resumen();
        Map<Long, String> supervisorDe = new HashMap<>();
        datos.supervisores().forEach(s -> s.contratos().forEach(c -> supervisorDe.put(c.id(), s.nombre())));
        Map<Long, ContratoSeguimiento> contratos = Stream.concat(
                        datos.supervisores().stream().flatMap(s -> s.contratos().stream()),
                        datos.contratosSinSupervisor().stream())
                .collect(Collectors.toMap(ContratoSeguimiento::id, Function.identity()));

        List<BloqueDocumento> bloques = new ArrayList<>();
        bloques.add(new BloqueDocumento.Espacio(8));
        bloques.add(new BloqueDocumento.Letra(14f, 1f));
        bloques.add(BloqueDocumento.Titulo.de("Avance de los supervisores"));
        bloques.add(new BloqueDocumento.Letra(9f, 1f));
        bloques.add(new BloqueDocumento.Parrafo(Alineacion.CENTRO, Tramo.normal(
                "Centro Tecnológico del Mobiliario. " + REPORTE_INTERNO + ", no es un formato oficial del SENA.")));
        bloques.add(new BloqueDocumento.Espacio(10));
        bloques.add(new BloqueDocumento.Letra(11f, 1.1f));
        bloques.add(new BloqueDocumento.Parrafo(Alineacion.IZQUIERDA, Tramo.negrita(r.frase())));
        bloques.add(new BloqueDocumento.Espacio(8));
        bloques.add(new BloqueDocumento.Letra(10f, 1f));
        bloques.add(cifras(r));
        bloques.add(new BloqueDocumento.Espacio(8));
        for (String aviso : avisos(r)) {
            bloques.add(new BloqueDocumento.Parrafo(Alineacion.IZQUIERDA, Tramo.normal("•  " + aviso)));
        }
        bloques.add(new BloqueDocumento.Espacio(8));
        if (datos.ordenDeAtencion().isEmpty()) {
            bloques.add(new BloqueDocumento.Parrafo("No hay contratos abiertos."));
        } else {
            bloques.add(new BloqueDocumento.Letra(8f, 1.05f));
            bloques.add(tabla(datos.ordenDeAtencion().stream().map(contratos::get).toList(), supervisorDe));
            bloques.add(new BloqueDocumento.Espacio(8));
            bloques.add(new BloqueDocumento.Letra(8f, 1.1f));
            bloques.add(new BloqueDocumento.Parrafo(Alineacion.IZQUIERDA, Tramo.normal(
                    "El avance es el de los sub-pasos del proceso, no el dinero ejecutado del contrato. El estado "
                            + "compara ese avance con el plazo transcurrido: es una estimación de SICOT, porque no hay "
                            + "un plazo oficial por etapa. «Sin movimiento» cuenta los días desde lo último que hizo "
                            + "una persona en el contrato.")));
        }
        return pdf.generar(new DocumentoFormal(FORMATO, "Avance de los supervisores", null, null,
                "Generado en SICOT", bloques));
    }

    private static BloqueDocumento.Tabla cifras(ResumenDelSeguimiento r) {
        Map<String, Long> cifras = new java.util.LinkedHashMap<>();
        cifras.put("Activos", r.activos());
        cifras.put("Atrasados", r.atrasados());
        cifras.put("En riesgo", r.enRiesgo());
        cifras.put("A tiempo", r.aTiempo());
        cifras.put("Sin datos de plazo", r.sinDatos());
        cifras.put("Suspendidos", r.suspendidos());
        cifras.put("En borrador", r.borradores());
        float ancho = 540f / cifras.size();
        return new BloqueDocumento.Tabla(cifras.keySet().stream().map(c -> ancho).toList(), List.of(
                new Fila(cifras.keySet().stream().map(Celda::encabezado).toList()),
                new Fila(cifras.values().stream()
                        .map(n -> Celda.de(String.valueOf(n)).alineada(Alineacion.CENTRO).enNegrita()).toList())),
                1, false, 4f);
    }

    private static List<String> avisos(ResumenDelSeguimiento r) {
        List<String> avisos = new ArrayList<>();
        if (r.sinSupervisor() > 0) {
            avisos.add(r.sinSupervisor() == 1 ? "1 contrato abierto sin supervisor."
                    : r.sinSupervisor() + " contratos abiertos sin supervisor.");
        }
        if (r.supervisoresSinFirma() > 0) {
            avisos.add(r.supervisoresSinFirma() == 1 ? "1 supervisor con contratos y sin firma electrónica."
                    : r.supervisoresSinFirma() + " supervisores con contratos y sin firma electrónica.");
        }
        if (r.pasosSinDocumento() > 0) {
            avisos.add(r.pasosSinDocumento() == 1 ? "1 sub-paso cerrado sin su documento."
                    : r.pasosSinDocumento() + " sub-pasos cerrados sin su documento.");
        }
        return avisos;
    }

    private static BloqueDocumento.Tabla tabla(List<ContratoSeguimiento> contratos, Map<Long, String> supervisorDe) {
        List<Fila> filas = new ArrayList<>();
        filas.add(new Fila(Stream.of("Supervisor", "Contrato y contratista", "Va en", "Avance", "Estado",
                "Fin del plazo", "Sin movimiento", "Qué falta").map(Celda::encabezado).toList()));
        for (ContratoSeguimiento c : contratos) {
            long pct = c.subetapasTotales() == 0 ? 0
                    : Math.round(c.subetapasCompletadas() * 100.0 / c.subetapasTotales());
            filas.add(Fila.de(
                    Celda.de(supervisorDe.getOrDefault(c.id(), "Sin supervisor")),
                    new Celda(List.of(Tramo.negrita(c.numeroContrato()),
                            Tramo.normal("\n" + (c.contratista() == null || c.contratista().isBlank()
                                    ? "Contratista sin registrar" : c.contratista()))),
                            1, 1, Alineacion.IZQUIERDA, false, true),
                    Celda.de(etapa(c)),
                    Celda.de(pct + " %").alineada(Alineacion.CENTRO),
                    conEstado(c),
                    Celda.de(c.fechaFin() == null ? "Sin registrar" : FECHA.format(c.fechaFin()))
                            .alineada(Alineacion.CENTRO),
                    Celda.de(sinMovimiento(c.diasSinMovimiento())).alineada(Alineacion.CENTRO),
                    Celda.de(c.queFalta().isEmpty() ? "Nada pendiente" : String.join("; ", c.queFalta()) + ".")));
        }
        return new BloqueDocumento.Tabla(ANCHOS, filas, 1, false, 3.5f);
    }

    private static String etapa(ContratoSeguimiento c) {
        if (c.etapaActual() != null) {
            return "Paso " + c.etapaActual() + " de " + c.etapas().size() + ". " + c.etapaActualNombre();
        }
        return c.subetapasTotales() > 0 ? "Todos los pasos completados" : "Sin etapas todavía";
    }

    /** Lo atrasado en negrita: el informe se imprime muchas veces en blanco y negro. */
    private static Celda conEstado(ContratoSeguimiento c) {
        Celda celda = Celda.de(estado(c)).alineada(Alineacion.CENTRO);
        return "Atrasado".equals(estado(c)) ? celda.enNegrita() : celda;
    }

    private static String estado(ContratoSeguimiento c) {
        if (c.estado() != EstadoContrato.ACTIVO) {
            return c.estado() == EstadoContrato.SUSPENDIDO ? "Suspendido" : "Borrador";
        }
        return switch (c.cronograma() == null ? Cronograma.Semaforo.SIN_DATOS : c.cronograma().semaforo()) {
            case ROJO -> "Atrasado";
            case AMARILLO -> "En riesgo";
            case VERDE -> "A tiempo";
            case SIN_DATOS -> "Sin datos de plazo";
        };
    }

    private static String sinMovimiento(Long dias) {
        if (dias == null) {
            return "Sin iniciar";
        }
        return dias == 0 ? "Se movió hoy" : dias == 1 ? "1 día" : dias + " días";
    }
}
