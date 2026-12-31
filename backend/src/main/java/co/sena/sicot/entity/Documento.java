package co.sena.sicot.entity;

import co.sena.sicot.entity.enums.EstadoDocumento;
import co.sena.sicot.entity.enums.TipoDocumento;
import jakarta.persistence.*;
import org.hibernate.annotations.CreationTimestamp;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.annotations.UpdateTimestamp;
import org.hibernate.type.SqlTypes;

import java.time.Instant;
import java.time.LocalDate;

@Entity
@Table(name = "documentos")
public class Documento {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    /** Bloqueo optimista gestionado por Hibernate — ver {@code V12__bloqueo_optimista.sql}. */
    @Version
    @Column(name = "lock_version", nullable = false)
    private Long lockVersion;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "contrato_id", nullable = false)
    private Contrato contrato;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "subetapa_id")
    private Subetapa subetapa;

    /**
     * Entrada del catálogo institucional que este documento representa
     * (GCCON-F-031, Acta de Inicio…). Opcional: no todo documento de un
     * contrato es la instancia de un formato oficial, y los cargados antes de
     * la migración V14 no tienen forma de saberlo sin adivinar. Ver
     * {@code V14__formato_institucional_del_documento.sql}.
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "formato_id")
    private FormatoDocumental formato;

    @Column(nullable = false, length = 255)
    private String nombre;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private TipoDocumento tipo;

    @Enumerated(EnumType.STRING)
    @Column(nullable = false, length = 20)
    private EstadoDocumento estado = EstadoDocumento.PENDIENTE;

    @Column(name = "content_type", length = 100)
    private String contentType;

    /**
     * Bytes del archivo, dentro de la fila (columna {@code BYTEA}).
     *
     * <p><b>Nunca lo cargue con una consulta de listado.</b> JPA carga los
     * atributos básicos de forma ansiosa, así que cualquier consulta que
     * devuelva entidades {@code Documento} trae también todos los bytes de
     * todos los archivos. Con el tope de 20 MB por archivo y un heap de
     * contenedor de ~750 MB, basta una cuarentena de documentos en un contrato
     * para provocar un {@code OutOfMemoryError} — y eso listando una pantalla
     * que ni siquiera muestra el contenido.
     *
     * <p>{@code @Basic(fetch = LAZY)} NO resuelve esto: sobre un atributo
     * básico, Hibernate lo ignora en silencio salvo que el proyecto active la
     * mejora de bytecode (bytecode enhancement), y una anotación que no hace
     * nada es peor que ninguna porque induce a confiar. La solución real está
     * en {@link co.sena.sicot.repository.DocumentoRepository}: los listados
     * usan una proyección JPQL que no menciona esta columna, así que los bytes
     * no salen de PostgreSQL. La entidad completa solo se carga en la descarga
     * y en la firma, que son operaciones de un documento a la vez.
     *
     * <p>El {@code columnDefinition} no cambia nada en PostgreSQL, donde la
     * columna ya es {@code bytea} (la crea Flyway). Existe para el esquema H2
     * que Hibernate genera en las pruebas: sin él, H2 declaraba
     * {@code BINARY VARYING(255)} y rechazaba cualquier archivo de más de 255
     * bytes, así que ninguna prueba de integración había cargado nunca una foto
     * real, solo PDF falsos de pocas letras. Un {@code length} grande no sirve:
     * Hibernate pasa entonces a {@code BLOB}, que H2 en modo PostgreSQL no
     * acepta.
     */
    @JdbcTypeCode(SqlTypes.VARBINARY)
    @Column(columnDefinition = "bytea")
    private byte[] contenido;

    @Column(name = "tamanio_bytes")
    private Long tamanioBytes;

    // true = el Copiloto IA generó este documento; el usuario solo lo firma.
    @Column(name = "generado_por_ia", nullable = false)
    private boolean generadoPorIa = false;

    // Referencia a FirmaElectronica.firmaId de quien firmó (no es FK: la
    // firma pertenece a la cuenta, se copia aquí como evidencia histórica).
    @Column(name = "firma_id", length = 50)
    private String firmaId;

    @Column(name = "fecha_firma")
    private Instant fechaFirma;

    /**
     * SHA-256 (hexadecimal, 64 caracteres) del contenido en el momento exacto
     * de la firma — ver {@code V13__huella_de_integridad_en_la_firma.sql}. Es
     * lo que permite detectar que los bytes cambiaron después de firmados.
     * {@code null} en documentos sin firmar y en los que se firmaron antes de
     * que existiera esta columna.
     */
    @Column(name = "firma_hash_sha256", length = 64)
    private String firmaHashSha256;

    /**
     * HMAC-SHA256 (hexadecimal, 64 caracteres) del mismo contenido, calculado
     * con una llave que vive solo en el entorno del servidor — ver
     * {@code V30__hmac_de_la_firma.sql} y {@link co.sena.sicot.service.FirmaHmacService}.
     * A diferencia de {@link #firmaHashSha256}, quien solo tiene acceso de
     * escritura a esta fila no puede fabricar uno válido para un contenido
     * alterado. {@code null} en documentos sin firmar y en los firmados antes
     * de que existiera esta columna.
     */
    @Column(name = "firma_hmac_sha256", length = 64)
    private String firmaHmacSha256;

    /**
     * Firma criptográfica de SICOT sobre el contenido, en Base64 — ver
     * {@code V31__firma_criptografica_y_sello_de_tiempo.sql} y
     * {@link co.sena.sicot.service.FirmaCriptograficaService}. A diferencia del
     * HMAC, la comprueba cualquiera con la clave pública, sin SICOT. Las cuatro
     * columnas firma_cripto* van juntas: todas o ninguna. {@code null} si el
     * servidor no tenía clave configurada al firmar, y en lo firmado antes.
     */
    @Column(name = "firma_cripto", columnDefinition = "TEXT")
    private String firmaCripto;

    @Column(name = "firma_cripto_algoritmo", length = 40)
    private String firmaCriptoAlgoritmo;

    /** Clave pública con la que se firmó (SubjectPublicKeyInfo DER en Base64). */
    @Column(name = "firma_cripto_clave_publica", columnDefinition = "TEXT")
    private String firmaCriptoClavePublica;

    /** SHA-256 en hexadecimal de esa clave pública. */
    @Column(name = "firma_cripto_huella_clave", length = 64)
    private String firmaCriptoHuellaClave;

    /**
     * Token de sello de tiempo RFC 3161 sobre la firma criptográfica, en
     * Base64. {@code null} si no hay autoridad configurada o no respondió.
     */
    @Column(name = "firma_sello_tiempo", columnDefinition = "TEXT")
    private String firmaSelloTiempo;

    /** Fecha y hora que certifica la autoridad de sellado de tiempo. */
    @Column(name = "firma_sello_fecha")
    private Instant firmaSelloFecha;

    /** Dirección de la autoridad que emitió el sello. */
    @Column(name = "firma_sello_tsa", length = 500)
    private String firmaSelloTsa;

    /**
     * Quién firmó, como clave foránea y no como texto dentro de un registro de
     * auditoría. Distinto de {@link #subidoPor}: quien carga un documento no
     * es necesariamente quien lo firma.
     */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "firmado_por_id")
    private Usuario firmadoPor;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "subido_por_id")
    private Usuario subidoPor;

    @CreationTimestamp
    @Column(name = "fecha_subida", nullable = false, updatable = false)
    private Instant fechaSubida;

    @UpdateTimestamp
    @Column(name = "fecha_actualizacion", nullable = false)
    private Instant fechaActualizacion;

    /**
     * Cuándo se tomó la foto, leído de su EXIF al cargarla. {@code null} si no
     * es una foto o no trae el dato: nunca se completa con la fecha de carga
     * (V17).
     */
    @Column(name = "captura_fecha")
    private Instant capturaFecha;

    /** Dónde se tomó la foto, leído de su GPS. Las dos o ninguna (V17). */
    @Column(name = "captura_latitud")
    private Double capturaLatitud;

    @Column(name = "captura_longitud")
    private Double capturaLongitud;

    /**
     * Número del Informe de Supervisión con dos cifras («01»), que es el único
     * documento del que un contrato lleva varios (V33). {@code null} en los
     * demás y en los informes anteriores a esa versión, que cuentan como el 01.
     */
    @Column(name = "numero_informe", length = 3)
    private String numeroInforme;

    /** Último día del periodo que cubre el informe, para proponer dónde empieza el siguiente (V33). */
    @Column(name = "periodo_hasta")
    private LocalDate periodoHasta;

    public Long getId() { return id; }
    public void setId(Long id) { this.id = id; }

    public Contrato getContrato() { return contrato; }
    public void setContrato(Contrato contrato) { this.contrato = contrato; }

    public Subetapa getSubetapa() { return subetapa; }
    public void setSubetapa(Subetapa subetapa) { this.subetapa = subetapa; }

    public FormatoDocumental getFormato() { return formato; }
    public void setFormato(FormatoDocumental formato) { this.formato = formato; }

    public String getNombre() { return nombre; }
    public void setNombre(String nombre) { this.nombre = nombre; }

    public TipoDocumento getTipo() { return tipo; }
    public void setTipo(TipoDocumento tipo) { this.tipo = tipo; }

    public EstadoDocumento getEstado() { return estado; }
    public void setEstado(EstadoDocumento estado) { this.estado = estado; }

    public String getContentType() { return contentType; }
    public void setContentType(String contentType) { this.contentType = contentType; }

    public byte[] getContenido() { return contenido; }
    public void setContenido(byte[] contenido) { this.contenido = contenido; }

    public Long getTamanioBytes() { return tamanioBytes; }
    public void setTamanioBytes(Long tamanioBytes) { this.tamanioBytes = tamanioBytes; }

    public boolean isGeneradoPorIa() { return generadoPorIa; }
    public void setGeneradoPorIa(boolean generadoPorIa) { this.generadoPorIa = generadoPorIa; }

    public String getFirmaId() { return firmaId; }
    public void setFirmaId(String firmaId) { this.firmaId = firmaId; }

    public Instant getFechaFirma() { return fechaFirma; }
    public void setFechaFirma(Instant fechaFirma) { this.fechaFirma = fechaFirma; }

    public String getFirmaHashSha256() { return firmaHashSha256; }
    public void setFirmaHashSha256(String firmaHashSha256) { this.firmaHashSha256 = firmaHashSha256; }

    public String getFirmaHmacSha256() { return firmaHmacSha256; }
    public void setFirmaHmacSha256(String firmaHmacSha256) { this.firmaHmacSha256 = firmaHmacSha256; }

    public String getFirmaCripto() { return firmaCripto; }
    public void setFirmaCripto(String firmaCripto) { this.firmaCripto = firmaCripto; }

    public String getFirmaCriptoAlgoritmo() { return firmaCriptoAlgoritmo; }
    public void setFirmaCriptoAlgoritmo(String firmaCriptoAlgoritmo) { this.firmaCriptoAlgoritmo = firmaCriptoAlgoritmo; }

    public String getFirmaCriptoClavePublica() { return firmaCriptoClavePublica; }
    public void setFirmaCriptoClavePublica(String firmaCriptoClavePublica) { this.firmaCriptoClavePublica = firmaCriptoClavePublica; }

    public String getFirmaCriptoHuellaClave() { return firmaCriptoHuellaClave; }
    public void setFirmaCriptoHuellaClave(String firmaCriptoHuellaClave) { this.firmaCriptoHuellaClave = firmaCriptoHuellaClave; }

    public String getFirmaSelloTiempo() { return firmaSelloTiempo; }
    public void setFirmaSelloTiempo(String firmaSelloTiempo) { this.firmaSelloTiempo = firmaSelloTiempo; }

    public Instant getFirmaSelloFecha() { return firmaSelloFecha; }
    public void setFirmaSelloFecha(Instant firmaSelloFecha) { this.firmaSelloFecha = firmaSelloFecha; }

    public String getFirmaSelloTsa() { return firmaSelloTsa; }
    public void setFirmaSelloTsa(String firmaSelloTsa) { this.firmaSelloTsa = firmaSelloTsa; }

    public Usuario getFirmadoPor() { return firmadoPor; }
    public void setFirmadoPor(Usuario firmadoPor) { this.firmadoPor = firmadoPor; }

    public Usuario getSubidoPor() { return subidoPor; }
    public void setSubidoPor(Usuario subidoPor) { this.subidoPor = subidoPor; }

    public Instant getFechaSubida() { return fechaSubida; }
    public Instant getFechaActualizacion() { return fechaActualizacion; }

    public String getNumeroInforme() { return numeroInforme; }
    public void setNumeroInforme(String numeroInforme) { this.numeroInforme = numeroInforme; }

    public LocalDate getPeriodoHasta() { return periodoHasta; }
    public void setPeriodoHasta(LocalDate periodoHasta) { this.periodoHasta = periodoHasta; }

    public Instant getCapturaFecha() { return capturaFecha; }
    public void setCapturaFecha(Instant capturaFecha) { this.capturaFecha = capturaFecha; }

    public Double getCapturaLatitud() { return capturaLatitud; }
    public void setCapturaLatitud(Double capturaLatitud) { this.capturaLatitud = capturaLatitud; }

    public Double getCapturaLongitud() { return capturaLongitud; }
    public void setCapturaLongitud(Double capturaLongitud) { this.capturaLongitud = capturaLongitud; }
}
