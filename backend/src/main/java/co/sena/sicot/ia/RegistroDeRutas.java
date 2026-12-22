package co.sena.sicot.ia;

import io.micrometer.core.instrument.Counter;
import io.micrometer.core.instrument.MeterRegistry;
import io.micrometer.core.instrument.simple.SimpleMeterRegistry;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.stereotype.Component;

import java.util.Collections;
import java.util.EnumMap;
import java.util.Locale;
import java.util.Map;

/**
 * Cuenta por qué camino se contestó cada mensaje del Copiloto, para saber
 * cuánta IA se ahorra (ADR-023).
 *
 * <p>Publica el contador {@code sicot.copiloto.respuestas} con las etiquetas
 * {@code ruta} (orden, ficha_del_documento, frecuente, modelo…) e {@code ia}
 * (si pasó por el modelo). Lo lee el Administrador en
 * {@code /actuator/prometheus}; la proporción sin IA es
 * {@code sum(ia="no") / sum(todas)}.
 *
 * <p>No guarda ni el texto de la pregunta ni el contrato: solo el camino. Lo
 * que el supervisor escribe no se almacena en ninguna parte (ver
 * {@code SolicitudesRepetibles}).
 */
@Component
public class RegistroDeRutas {

    /** Cada camino posible de un mensaje. */
    public enum Ruta {
        CONVERSACION(false), ORDEN(false), CARGA_EN_SECOP(false), FICHA_DEL_DOCUMENTO(false), GUIA_DEL_PASO(false),
        FICHA_DEL_INSUMO(false), FICHA_DEL_CONTRATO(false), FRECUENTE(false),
        /** Parte contestada sin modelo y el resto, solo el resto, con el modelo. */
        MIXTA(true),
        MODELO(true),
        REVISION_DEL_PASO(true);

        private final boolean usaIa;

        Ruta(boolean usaIa) {
            this.usaIa = usaIa;
        }

        public boolean usaIa() {
            return usaIa;
        }
    }

    private final Map<Ruta, Counter> contadores;

    @Autowired
    public RegistroDeRutas(MeterRegistry registro) {
        EnumMap<Ruta, Counter> m = new EnumMap<>(Ruta.class);
        for (Ruta r : Ruta.values()) {
            m.put(r, Counter.builder("sicot.copiloto.respuestas")
                    .description("Mensajes del Copiloto, por el camino que los contestó")
                    .tag("ruta", r.name().toLowerCase(Locale.ROOT))
                    .tag("ia", r.usaIa() ? "si" : "no")
                    .register(registro));
        }
        this.contadores = Collections.unmodifiableMap(m);
    }

    /** Para las pruebas y para quien construye el Copiloto a mano. */
    public RegistroDeRutas() {
        this(new SimpleMeterRegistry());
    }

    public void anotar(Ruta ruta) {
        contadores.get(ruta).increment();
    }

    /** Cuántos mensajes fueron por este camino desde que arrancó el servidor. */
    public long cuantos(Ruta ruta) {
        return (long) contadores.get(ruta).count();
    }

    /** La parte de los mensajes contestados sin modelo, de 0 a 1; 0 si aún no hay ninguno. */
    public double proporcionSinIa() {
        double total = 0;
        double sinIa = 0;
        for (Map.Entry<Ruta, Counter> e : contadores.entrySet()) {
            total += e.getValue().count();
            if (!e.getKey().usaIa()) {
                sinIa += e.getValue().count();
            }
        }
        return total == 0 ? 0 : sinIa / total;
    }
}
