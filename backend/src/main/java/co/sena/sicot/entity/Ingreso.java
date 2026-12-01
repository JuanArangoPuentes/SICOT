package co.sena.sicot.entity;

import co.sena.sicot.entity.enums.ClienteDeAcceso;
import co.sena.sicot.entity.enums.MotivoDeCierreDeIngreso;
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

import java.time.Duration;
import java.time.Instant;

/**
 * Una sesión de alguien en SICOT: cuándo entró, desde dónde, con qué, hasta
 * cuándo hubo actividad y por qué terminó.
 *
 * <p>Existe porque el informe semanal tiene que responder «desde qué
 * dispositivos se entró y cuánto tiempo», y eso no se guardaba en ningún sitio
 * (ver la cabecera de V27). No sustituye a {@code Registro}: esa es la bitácora
 * de lo que se HIZO con los contratos, y esta es el rastro de los accesos.
 *
 * <p><b>Escribir aquí no puede hacer fallar una petición.</b> Quien crea y
 * actualiza estas filas es {@code RastroDeIngresos}, y traga sus propias
 * excepciones: entrar a SICOT no depende de que su rastro se guarde.
 */
@Entity
@Table(name = "ingresos")
public class Ingreso {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "usuario_id", nullable = false)
    private Usuario usuario;

    @Column(length = 64)
    private String jti;

    @Column(length = 45)
    private String origen;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private ClienteDeAcceso cliente = ClienteDeAcceso.DESCONOCIDO;

    @Column(length = 80)
    private String dispositivo;

    @Column(nullable = false, updatable = false)
    private Instant inicio;

    @Column(name = "ultima_actividad", nullable = false)
    private Instant ultimaActividad;

    private Instant fin;

    @Enumerated(EnumType.STRING)
    @Column(name = "motivo_fin", length = 20)
    private MotivoDeCierreDeIngreso motivoFin;

    protected Ingreso() {
        // Hibernate
    }

    public Ingreso(Usuario usuario, String jti, String origen,
                   ClienteDeAcceso cliente, String dispositivo, Instant inicio) {
        this.usuario = usuario;
        this.jti = jti;
        this.origen = origen;
        this.cliente = cliente == null ? ClienteDeAcceso.DESCONOCIDO : cliente;
        this.dispositivo = dispositivo;
        this.inicio = inicio;
        this.ultimaActividad = inicio;
    }

    /**
     * Mueve la marca de actividad. Quien llama decide cada cuánto lo hace: el
     * filtro JWT no la toca en cada petición, solo cuando han pasado unos
     * minutos (ver {@code RastroDeIngresos}).
     */
    public void huboActividad(Instant momento) {
        if (momento != null && momento.isAfter(this.ultimaActividad)) {
            this.ultimaActividad = momento;
        }
    }

    /**
     * Cierra la sesión. Idempotente: una ya cerrada no se vuelve a cerrar, para
     * que un cierre explícito no sea sobrescrito después por la purga que marca
     * las caducadas.
     */
    public void cerrar(Instant cuando, MotivoDeCierreDeIngreso motivo) {
        if (this.fin == null) {
            this.fin = cuando;
            this.motivoFin = motivo;
        }
    }

    public boolean estaAbierto() {
        return fin == null;
    }

    /**
     * Tiempo CON ACTIVIDAD, que no es lo mismo que «hasta que caducó el
     * token». Ver la columna {@code ultima_actividad} en V27: usar el fin
     * diría que una sesión abandonada duró ocho horas.
     *
     * <p>Lleva la granularidad con la que se refresca la actividad, así que una
     * sesión de un solo clic da cero. El informe lo dice con esas palabras en
     * vez de redondear hacia arriba.
     */
    public Duration duracionConActividad() {
        return Duration.between(inicio, ultimaActividad);
    }

    public Long getId() { return id; }
    public Usuario getUsuario() { return usuario; }
    public String getJti() { return jti; }
    public String getOrigen() { return origen; }
    public ClienteDeAcceso getCliente() { return cliente; }
    public String getDispositivo() { return dispositivo; }
    public Instant getInicio() { return inicio; }
    public Instant getUltimaActividad() { return ultimaActividad; }
    public Instant getFin() { return fin; }
    public MotivoDeCierreDeIngreso getMotivoFin() { return motivoFin; }
}
