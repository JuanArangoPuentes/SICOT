package co.sena.sicot.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;

/**
 * Una foto del rendimiento, cada pocos minutos, para poder responder después
 * «¿estuvo lento el martes?».
 *
 * <p>Micrometer ya publicaba todo esto, pero para que alguien lo mirara EN ESE
 * INSTANTE: nadie lo guardaba. Un informe semanal sobre datos que solo existen
 * en el presente tendría que inventárselos.
 *
 * <p>Los contadores son <b>del intervalo</b>, no acumulados desde el arranque.
 * Y cuando el intervalo no se puede calcular —la primera muestra, o la primera
 * después de un reinicio, cuando los contadores de Micrometer vuelven a cero—
 * la fila se marca como no comparable y queda con los contadores en nulo. Un
 * hueco honesto en la serie es mejor que un número falso en el informe.
 */
@Entity
@Table(name = "muestras_de_rendimiento")
public class MuestraDeRendimiento {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @CreationTimestamp
    @Column(nullable = false, updatable = false)
    private Instant momento;

    private Long peticiones;

    @Column(name = "peticiones_con_error")
    private Long peticionesConError;

    @Column(name = "duracion_media_ms")
    private Integer duracionMediaMs;

    @Column(name = "duracion_maxima_ms")
    private Integer duracionMaximaMs;

    @Column(name = "heap_usado_mb")
    private Integer heapUsadoMb;

    @Column(name = "heap_maximo_mb")
    private Integer heapMaximoMb;

    private Integer hilos;

    @Column(nullable = false)
    private boolean comparable = true;

    protected MuestraDeRendimiento() {
        // Hibernate
    }

    public MuestraDeRendimiento(Long peticiones, Long peticionesConError,
                                Integer duracionMediaMs, Integer duracionMaximaMs,
                                Integer heapUsadoMb, Integer heapMaximoMb,
                                Integer hilos, boolean comparable) {
        this.peticiones = peticiones;
        this.peticionesConError = peticionesConError;
        this.duracionMediaMs = duracionMediaMs;
        this.duracionMaximaMs = duracionMaximaMs;
        this.heapUsadoMb = heapUsadoMb;
        this.heapMaximoMb = heapMaximoMb;
        this.hilos = hilos;
        this.comparable = comparable;
    }

    public Long getId() { return id; }
    public Instant getMomento() { return momento; }
    public Long getPeticiones() { return peticiones; }
    public Long getPeticionesConError() { return peticionesConError; }
    public Integer getDuracionMediaMs() { return duracionMediaMs; }
    public Integer getDuracionMaximaMs() { return duracionMaximaMs; }
    public Integer getHeapUsadoMb() { return heapUsadoMb; }
    public Integer getHeapMaximoMb() { return heapMaximoMb; }
    public Integer getHilos() { return hilos; }
    public boolean esComparable() { return comparable; }
}
