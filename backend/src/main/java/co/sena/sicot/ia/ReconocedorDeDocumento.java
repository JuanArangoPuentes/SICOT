package co.sena.sicot.ia;

import org.springframework.stereotype.Component;

import java.text.Normalizer;
import java.util.ArrayList;
import java.util.LinkedHashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * Dice qué documento es el que cargó Gestión, por su código impreso o por su
 * título, sin modelo de IA.
 *
 * <h2>Por qué existe</h2>
 * Hasta el 31-12-2026 SICOT leía cualquier archivo igual y respondía siempre
 * «Documento analizado»: con el acta correcta nadie sabía que la había
 * reconocido, con una factura tampoco avisaba, y la nota de entrada del Lote 4
 * proponía como valor del contrato el precio de un renglón ($135.860).
 *
 * <h2>El código impreso manda</h2>
 * Los formatos del SENA llevan su código solo en un renglón («GCCON-F-018
 * V.06»). Un informe de supervisión nombra el acta de inicio y no por eso es un
 * acta, así que una mención en medio de una frase no cuenta. Sin código decide
 * el título que aparece primero: los documentos se titulan arriba.
 */
@Component
public class ReconocedorDeDocumento {

    /**
     * Los documentos que un asistente de Gestión puede tener a mano al
     * registrar un contrato. Los cuatro primeros están en orden de autoridad:
     * si dos traen el mismo dato, gana el que está antes.
     */
    public enum Tipo {
        ACTA_INICIO(true),
        CONTRATO(true),
        DESIGNACION(true),
        NOTIFICACION(true),
        ESTUDIO_PREVIO(false),
        FACTURA(false),
        NOTA_ENTRADA(false),
        INFORME_SUPERVISION(false),
        INFORME_FINAL(false),
        ACTA_RECIBO(false),
        PLANILLA_SEGURIDAD_SOCIAL(false),
        POLIZA(false),
        NO_RECONOCIDO(false);

        private final boolean proponeDatos;

        Tipo(boolean proponeDatos) {
            this.proponeDatos = proponeDatos;
        }

        /** Si de este documento salen los datos del contrato. De los demás, como mucho su número. */
        public boolean proponeDatos() {
            return proponeDatos;
        }

        /**
         * El estudio previo se escribe antes de que el contrato exista: el
         * número que traiga es el de otro contrato que cita como antecedente.
         */
        public boolean suNumeroEsElDelContrato() {
            return this != ESTUDIO_PREVIO;
        }
    }

    /**
     * @param codigo  el código impreso («GCCON-F-018»), o {@code null}. Puede
     *                venir también en un documento no reconocido (un manual).
     * @param version solo el número: «06»
     */
    public record Reconocido(Tipo tipo, String codigo, String version) {
    }

    private static final Map<String, Tipo> POR_CODIGO = Map.of(
            "GCCON-F-018", Tipo.ACTA_INICIO,
            "GCCON-F-032", Tipo.DESIGNACION,
            "GCCON-F-031", Tipo.INFORME_SUPERVISION,
            "GCCON-F-030", Tipo.INFORME_FINAL,
            "GIL-F-010", Tipo.ACTA_RECIBO);

    /**
     * El código solo en su renglón, con o sin el número de página al lado (el
     * pie de página de un .docx los junta). Con más texto en el renglón es una
     * mención, no el código del documento.
     */
    private static final Pattern CODIGO_IMPRESO = Pattern.compile(
            "^(?:\\d{1,3} )?(CODIGO ?:? ?)?([A-Z]{3,6}-([A-Z])-\\d{3})(?: ?-? ?V(?:ERSION)?[. :]*(\\d{1,2}))?(?: \\d{1,3})?$");

    private static final Pattern VERSION_APARTE = Pattern.compile("^VERSION ?:? ?(\\d{1,2})$");

    /** Un código sin rótulo ni versión solo cuenta arriba: más abajo es la celda de una tabla que cita formatos. */
    private static final int RENGLONES_DE_ENCABEZADO = 12;

    /** Hasta dónde se busca el título cuando no hay código: la primera página. */
    private static final int RENGLONES_DEL_TITULO = 45;

    /** Los títulos se comparan en mayúsculas y sin tildes, desde el comienzo del renglón. */
    private static final Map<Tipo, Pattern> POR_TITULO = titulos();

    private static Map<Tipo, Pattern> titulos() {
        String formato = "^(?:FORMATO )?(?:DE )?";
        Map<Tipo, Pattern> t = new LinkedHashMap<>();
        t.put(Tipo.ACTA_INICIO, Pattern.compile(formato + "ACTA (?:N\\S* ?\\d+ )?(?:DE )?INICI(?:O|ACION)\\b"));
        t.put(Tipo.NOTIFICACION, Pattern.compile(
                "RECORDATORIO DE OBLIGACIONES COMO SUPERVISOR|^(?:ASUNTO:? )?NOTIFICACION (?:DE|DEL|AL|A LA|A) .*SUPERVIS"));
        t.put(Tipo.DESIGNACION, Pattern.compile(
                "^(?:FORMATO )?(?:DE )?(?:ASUNTO:? )?(?:ACTO DE )?DESIGNACION (?:DE|DEL|COMO) (?:LA )?SUPERVIS"));
        t.put(Tipo.INFORME_FINAL, Pattern.compile(formato + "INFORME FINAL (?:DE SUPERVISION|DEL CONTRATO)"));
        t.put(Tipo.INFORME_SUPERVISION, Pattern.compile(formato + "INFORME (?:PARCIAL |MENSUAL )?DE SUPERVISION"));
        t.put(Tipo.ACTA_RECIBO, Pattern.compile(formato + "ACTA DE RECIBO"));
        t.put(Tipo.FACTURA, Pattern.compile("^FACTURA ELECTRONICA|FACTURA ELECTRONICA DE VENTA|^CUFE\\b"));
        t.put(Tipo.NOTA_ENTRADA, Pattern.compile("^NOTA DE ENTRADA"));
        t.put(Tipo.ESTUDIO_PREVIO, Pattern.compile("^(?:DOCUMENTO (?:DE )?)?ESTUDIOS? (?:Y DOCUMENTOS )?PREVIOS?\\b"
                + "|SOLICITUD DE AUTORIZACION DE INICIO DE TRAMITE|^SOLICITUD (?:DE (?:LA )?)?NECESIDAD"));
        t.put(Tipo.PLANILLA_SEGURIDAD_SOCIAL, Pattern.compile(
                "PLANILLA (?:INTEGRADA|DE APORTES|DE SEGURIDAD)|^(?:CERTIFICADO|COMPROBANTE|SOPORTE) DE (?:PAGO DE )?APORTES"));
        t.put(Tipo.POLIZA, Pattern.compile("^(?:SEGURO|POLIZA|GARANTIA UNICA)\\b.*\\bCUMPLIMIENTO\\b"
                + "|^POLIZA (?:DE SEGURO|UNICA|N(?:O|RO|UMERO)?\\b)"));
        t.put(Tipo.CONTRATO, Pattern.compile("^(?:MINUTA (?:DEL |DE )?)?CONTRATO (?:ELECTRONICO|DE "
                + "(?:PRESTACION DE SERVICIOS|SUMINISTRO|COMPRAVENTA|OBRA|ARRENDAMIENTO|INTERVENTORIA|CONSULTORIA))\\b"
                + "|^CLAUSULADO\\b"));
        return t;
    }

    /** Un contrato sin título reconocible se delata por sus cláusulas numeradas. */
    private static final Pattern CLAUSULA = Pattern.compile(
            "^(?:CLAUSULA )?(?:PRIMERA|SEGUNDA|TERCERA|CUARTA|QUINTA|SEXTA|SEPTIMA)\\b ?[.:\\-–]");

    public Reconocido reconocer(String texto) {
        List<String> renglones = renglones(texto);
        Reconocido porCodigo = porCodigoImpreso(renglones);
        if (porCodigo != null && porCodigo.tipo() != Tipo.NO_RECONOCIDO) {
            return porCodigo;
        }
        String codigo = porCodigo == null ? null : porCodigo.codigo();
        String version = porCodigo == null ? null : porCodigo.version();
        // Un manual, un procedimiento o una guía (la letra del código) tratan de
        // los otros documentos: en su índice sale «Acta de inicio» en un renglón.
        if (codigo != null && !codigo.contains("-F-")) {
            return porCodigo;
        }
        return new Reconocido(porTitulo(renglones), codigo, version);
    }

    private static Reconocido porCodigoImpreso(List<String> renglones) {
        for (int i = 0; i < renglones.size(); i++) {
            Matcher m = CODIGO_IMPRESO.matcher(renglones.get(i));
            if (!m.matches()) {
                continue;
            }
            String version = m.group(4);
            if (version == null && m.group(1) == null && i >= RENGLONES_DE_ENCABEZADO) {
                continue;
            }
            // La GIL-F-010 los escribe en dos renglones: «Versión: 08» y «Código: GIL-F-010».
            for (int j = Math.max(0, i - 2); version == null && j <= Math.min(renglones.size() - 1, i + 2); j++) {
                Matcher v = VERSION_APARTE.matcher(renglones.get(j));
                version = v.matches() ? v.group(1) : null;
            }
            return new Reconocido(POR_CODIGO.getOrDefault(m.group(2), Tipo.NO_RECONOCIDO), m.group(2), version);
        }
        return null;
    }

    private static Tipo porTitulo(List<String> renglones) {
        int hasta = Math.min(renglones.size(), RENGLONES_DEL_TITULO);
        for (int i = 0; i < hasta; i++) {
            for (Map.Entry<Tipo, Pattern> titulo : POR_TITULO.entrySet()) {
                if (titulo.getValue().matcher(renglones.get(i)).find()) {
                    return titulo.getKey();
                }
            }
        }
        long clausulas = renglones.stream().filter(r -> CLAUSULA.matcher(r).find()).limit(3).count();
        return clausulas == 3 ? Tipo.CONTRATO : Tipo.NO_RECONOCIDO;
    }

    /** Los renglones con algo escrito, en mayúsculas, sin tildes ni espacios de más. */
    private static List<String> renglones(String texto) {
        List<String> salida = new ArrayList<>();
        if (texto == null) {
            return salida;
        }
        String recortado = texto.length() > ExtraccionDeterminista.MAX_TEXTO
                ? texto.substring(0, ExtraccionDeterminista.MAX_TEXTO) : texto;
        String plano = Normalizer.normalize(recortado, Normalizer.Form.NFD).replaceAll("\\p{M}", "")
                .toUpperCase(Locale.ROOT);
        for (String renglon : plano.split("\\R")) {
            String limpio = renglon.replaceAll("[\\s\\u00A0]+", " ").strip();
            if (!limpio.isEmpty()) {
                salida.add(limpio);
            }
        }
        return salida;
    }
}
