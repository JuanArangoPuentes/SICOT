package co.sena.sicot.entity;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.UpdateTimestamp;

import java.time.Instant;

/**
 * Lo que es del contrato y solo se escribe al hacer un documento: fecha de
 * suscripción, forma de pago, póliza, rubro y el texto de las obligaciones.
 * Ver {@code V33__varios_informes_de_supervision_por_contrato.sql} y
 * {@link co.sena.sicot.service.DatosDeDocumentosService}, que decide qué entra.
 *
 * <p>El contrato va por su id y no como relación: quien lee o escribe esto ya
 * comprobó el acceso al contrato, y no hace falta volver a cargarlo.
 */
@Entity
@Table(name = "datos_de_documentos")
public class DatosDeDocumentos {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "contrato_id", nullable = false, unique = true)
    private Long contratoId;

    /** JSON con las claves de {@code PlantillaDocumentoIA}: {@code {"datos": {…}, "tablas": {…}}}. */
    @Column(nullable = false, columnDefinition = "TEXT")
    private String contenido;

    @UpdateTimestamp
    @Column(name = "fecha_actualizacion", nullable = false)
    private Instant fechaActualizacion;

    protected DatosDeDocumentos() {
    }

    public DatosDeDocumentos(Long contratoId) {
        this.contratoId = contratoId;
    }

    public Long getId() {
        return id;
    }

    public Long getContratoId() {
        return contratoId;
    }

    public String getContenido() {
        return contenido;
    }

    public void setContenido(String contenido) {
        this.contenido = contenido;
    }

    public Instant getFechaActualizacion() {
        return fechaActualizacion;
    }
}
