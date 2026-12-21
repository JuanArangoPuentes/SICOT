package co.sena.sicot.ia;

import java.io.IOException;
import java.io.InputStream;
import java.io.UncheckedIOException;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Map;
import java.util.regex.Matcher;
import java.util.regex.Pattern;

/**
 * El glosario de SICOT ({@code docs/producto/GLOSARIO.md}) para que el
 * Copiloto conteste «¿qué es el CDP?» con la misma definición que lee el
 * supervisor en la documentación, y no con la que se le ocurra al modelo.
 *
 * <p>Se lee de una copia en los recursos ({@code copiloto/glosario.md}) porque
 * la imagen del backend se construye solo con {@code backend/}. La copia no
 * puede desviarse del original: {@code GlosarioTest} compara los dos archivos.
 */
final class Glosario {

    static final String RECURSO = "/copiloto/glosario.md";

    /** Un término con su definición, tal como están en el glosario. */
    record Termino(String nombre, String definicion) {
    }

    /** «**CDP (certificado de disponibilidad presupuestal).** Certificado que…» */
    private static final Pattern ENTRADA = Pattern.compile("^\\*\\*(.+?)\\.\\*\\*\\s+(.+)$", Pattern.DOTALL);

    private Glosario() {
    }

    /** Los términos por cada forma de nombrarlos, ya normalizada («cdp», «certificado de disponibilidad…»). */
    static Map<String, Termino> cargar() {
        try (InputStream in = Glosario.class.getResourceAsStream(RECURSO)) {
            if (in == null) {
                return Map.of();
            }
            return leer(new String(in.readAllBytes(), StandardCharsets.UTF_8));
        } catch (IOException e) {
            throw new UncheckedIOException(e);
        }
    }

    static Map<String, Termino> leer(String markdown) {
        Map<String, Termino> porClave = new HashMap<>();
        for (String parrafo : markdown.split("\\R\\s*\\R")) {
            Matcher m = ENTRADA.matcher(parrafo.strip());
            if (!m.matches()) {
                continue;
            }
            String nombre = m.group(1).strip();
            Termino termino = new Termino(nombre, m.group(2).replaceAll("\\s*\\R\\s*", " ").strip());
            for (String clave : claves(nombre)) {
                porClave.putIfAbsent(clave, termino);
            }
        }
        return Map.copyOf(porClave);
    }

    /**
     * Las formas de nombrar un término: «CRP (Certificado de Registro
     * Presupuestal), o RP» da «crp», «certificado de registro presupuestal» y
     * «rp»; «GCCON-F-030 — Informe Final de Supervisión» da las dos mitades.
     */
    static List<String> claves(String nombre) {
        List<String> formas = new ArrayList<>();
        for (String mitad : nombre.split("\\s+—\\s+")) {
            String sinO = mitad;
            int o = mitad.lastIndexOf(", o ");
            if (o >= 0) {
                formas.add(mitad.substring(o + 4));
                sinO = mitad.substring(0, o);
            }
            Matcher parentesis = Pattern.compile("\\(([^)]*)\\)").matcher(sinO);
            while (parentesis.find()) {
                for (String dentro : parentesis.group(1).split(",")) {
                    formas.add(dentro);
                }
            }
            formas.add(sinO.replaceAll("\\([^)]*\\)", " "));
        }
        return formas.stream().map(PreguntaNormalizada::normalizar).filter(f -> !f.isBlank()).distinct().toList();
    }
}
