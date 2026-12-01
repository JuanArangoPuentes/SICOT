package co.sena.sicot.entity;

import co.sena.sicot.entity.enums.GravedadDeEvento;
import co.sena.sicot.entity.enums.TipoEventoDeSeguridad;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.EnumType;
import jakarta.persistence.Enumerated;
import jakarta.persistence.FetchType;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.ManyToOne;
import jakarta.persistence.Table;
import org.hibernate.annotations.CreationTimestamp;

import java.time.Instant;

/**
 * Un hecho de seguridad que sobrevive al reinicio.
 *
 * <p>Todos estos hechos ya se detectaban antes; lo único que hacían era escribir
 * en el log, y el log de Docker se pierde al recrear el contenedor. Por eso no
 * se podía responder «¿cuántos intentos de acceso fallidos hubo esta semana?»,
 * que es una de las preguntas del informe.
 *
 * <p>El {@code correo} es el que se INTENTÓ usar y puede no existir como
 * cuenta: en un rociado de contraseñas, eso es precisamente el dato.
 */
@Entity
@Table(name = "eventos_de_seguridad")
public class EventoDeSeguridad {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 30)
    private TipoEventoDeSeguridad tipo;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 12)
    private GravedadDeEvento gravedad;

    @Column(length = 45)
    private String origen;

    @Column(length = 255)
    private String correo;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "usuario_id")
    private Usuario usuario;

    @Column(columnDefinition = "TEXT")
    private String detalle;

    /**
     * Cuántas veces ocurrió lo mismo. Casi siempre 1; mayor que 1 solo en los
     * hechos informativos, que se agrupan en memoria antes de escribirse para
     * que nadie pueda llenar el disco mandando basura al puerto (ver la columna
     * en V27 y {@code VigilanciaDeSeguridad}).
     */
    @Column(nullable = false)
    private int veces = 1;

    @CreationTimestamp
    @Column(nullable = false, updatable = false)
    private Instant fecha;

    protected EventoDeSeguridad() {
        // Hibernate
    }

    public EventoDeSeguridad(TipoEventoDeSeguridad tipo, String origen, String correo,
                             Usuario usuario, String detalle) {
        this(tipo, origen, correo, usuario, detalle, 1);
    }

    public EventoDeSeguridad(TipoEventoDeSeguridad tipo, String origen, String correo,
                             Usuario usuario, String detalle, int veces) {
        this.tipo = tipo;
        // La gravedad NO la elige quien llama: sale del tipo. Si se pudiera
        // pasar, el mismo hecho acabaría anotado con dos gravedades distintas
        // según el sitio del código que lo detecta, y el informe dejaría de ser
        // comparable de una semana a otra.
        this.gravedad = tipo.gravedad();
        this.origen = origen;
        this.correo = correo;
        this.usuario = usuario;
        this.detalle = detalle;
        this.veces = Math.max(1, veces);
    }

    public Long getId() { return id; }
    public TipoEventoDeSeguridad getTipo() { return tipo; }
    public GravedadDeEvento getGravedad() { return gravedad; }
    public String getOrigen() { return origen; }
    public String getCorreo() { return correo; }
    public Usuario getUsuario() { return usuario; }
    public String getDetalle() { return detalle; }
    public int getVeces() { return veces; }
    public Instant getFecha() { return fecha; }
}
