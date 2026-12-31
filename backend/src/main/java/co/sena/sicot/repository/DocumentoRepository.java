package co.sena.sicot.repository;

import co.sena.sicot.dto.documento.DocumentoResponse;
import co.sena.sicot.dto.seguimiento.DocumentoResumen;
import co.sena.sicot.entity.Documento;
import co.sena.sicot.entity.enums.TipoDocumento;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.transaction.annotation.Transactional;

import java.time.Instant;
import java.util.Collection;
import java.util.List;

public interface DocumentoRepository extends JpaRepository<Documento, Long> {

    /**
     * Listado de los documentos de un contrato, SIN traer el contenido binario.
     *
     * <p>Antes esto era un método derivado que devolvía entidades
     * {@code Documento}. JPA carga los atributos básicos de forma ansiosa, así
     * que aquella consulta traía a memoria los bytes íntegros de todos los
     * archivos del contrato solo para construir un DTO que los descarta. Con
     * 20 MB de tope por archivo, una veintena de documentos bastaba para
     * agotar el heap del contenedor y tumbar el backend entero — no solo esta
     * pantalla.
     *
     * <p>La proyección nombra una a una las columnas que el cliente necesita.
     * {@code contenido} no aparece, así que PostgreSQL nunca lo lee ni lo
     * manda por la red. Es la única forma fiable de conseguirlo: sobre un
     * atributo básico, {@code @Basic(fetch = LAZY)} lo ignora Hibernate salvo
     * que se active la mejora de bytecode.
     *
     * <p>Los {@code LEFT JOIN} son obligatorios y no cosméticos: {@code subetapa},
     * {@code formato}, {@code subidoPor} y {@code firmadoPor} son opcionales, y
     * una unión implícita (escribir {@code d.subetapa.id} a secas) genera un
     * INNER JOIN que haría desaparecer del listado justamente los documentos
     * que no tienen subetapa —o formato institucional— asignado.
     */
    @Query("""
            SELECT new co.sena.sicot.dto.documento.DocumentoResponse(
                d.id,
                c.id,
                s.id,
                fmt.id,
                fmt.codigo,
                fmt.nombre,
                d.nombre,
                d.tipo,
                d.estado,
                d.tamanioBytes,
                d.generadoPorIa,
                d.firmaId,
                d.fechaFirma,
                d.firmaHashSha256,
                f.nombre,
                u.nombre,
                d.fechaSubida,
                d.capturaFecha,
                d.capturaLatitud,
                d.capturaLongitud,
                d.numeroInforme,
                d.periodoHasta)
            FROM Documento d
            JOIN d.contrato c
            LEFT JOIN d.subetapa s
            LEFT JOIN d.formato fmt
            LEFT JOIN d.subidoPor u
            LEFT JOIN d.firmadoPor f
            WHERE c.id = :contratoId
            ORDER BY d.fechaSubida DESC
            """)
    List<DocumentoResponse> listarPorContrato(@Param("contratoId") Long contratoId);

    /**
     * ¿Hay ya un documento firmado de este formato en la subetapa? Lo usa la
     * generación para no crear un segundo «Acta de Inicio» después de firmada
     * la primera: el borrador sobrante quedaba como tarea pendiente en la
     * bandeja del supervisor para siempre (prueba integral del 24-09-2026).
     *
     * <p>Solo cuenta lo que generó SICOT, con el mismo criterio que el panel:
     * un PDF cargado a mano y firmado con nombre parecido («Acta de Inicio
     * firmada por el contratista») bloqueaba la generación, el panel no lo
     * reconocía como el acta del paso, y el sub-paso no se cerraba nunca
     * (revisión del 29-09-2026).
     *
     * @param numero el del Informe de Supervisión, que admite varios por
     *               contrato (V33). Los demás documentos no llevan número, y un
     *               documento sin número cuenta como el {@code '01'}: así un
     *               informe firmado antes de esa versión sigue siendo el primero.
     */
    @Query("""
            SELECT CASE WHEN COUNT(d) > 0 THEN true ELSE false END
            FROM Documento d
            WHERE d.contrato.id = :contratoId AND d.subetapa.id = :subetapaId
              AND d.nombre LIKE CONCAT(:prefijoNombre, '%')
              AND d.generadoPorIa = true AND d.firmaId IS NOT NULL
              AND COALESCE(d.numeroInforme, '01') = :numero
            """)
    boolean existeFirmado(@Param("contratoId") Long contratoId, @Param("subetapaId") Long subetapaId,
                          @Param("prefijoNombre") String prefijoNombre, @Param("numero") String numero);

    /**
     * Los borradores sin firmar de un formato en una subetapa, entre los que
     * generó SICOT, del más reciente al más antiguo. Sin la condición de
     * «generado», un PDF cargado a mano cuyo nombre empezara igual («Acta de
     * Inicio firmada por el contratista») se tomaba por borrador y la
     * regeneración lo sobrescribía (revisión adversarial del 28-09-2026).
     *
     * <p>Van el del mismo número y los que no tienen: un informe generado sin
     * decir su número es el mismo que se vuelve a generar ya con él. El del
     * número pedido va primero.
     */
    @Query("""
            SELECT d
            FROM Documento d
            WHERE d.contrato.id = :contratoId AND d.subetapa.id = :subetapaId
              AND d.nombre LIKE CONCAT(:prefijoNombre, '%')
              AND d.generadoPorIa = true AND d.firmaId IS NULL
              AND (d.numeroInforme = :numero OR d.numeroInforme IS NULL)
            ORDER BY CASE WHEN d.numeroInforme IS NULL THEN 1 ELSE 0 END, d.fechaSubida DESC
            """)
    List<Documento> borradoresSinFirmar(@Param("contratoId") Long contratoId, @Param("subetapaId") Long subetapaId,
                                        @Param("prefijoNombre") String prefijoNombre, @Param("numero") String numero,
                                        Limit limite);

    /**
     * ¿Hay otro documento firmado con el mismo nombre en la subetapa? Lo usa
     * la firma para no dejar dos actas firmadas del mismo paso.
     */
    boolean existsByContratoIdAndSubetapaIdAndNombreAndFirmaIdIsNotNullAndIdNot(
            Long contratoId, Long subetapaId, String nombre, Long id);

    /**
     * Cuántos documentos se cargaron en un paso. Lo usa la compuerta del paso
     * del acta de inicio, que no se cierra sin el acta firmada y la evidencia
     * del envío. Es un conteo: no trae el contenido binario.
     */
    long countBySubetapaId(Long subetapaId);

    boolean existsBySubetapaIdAndTipo(Long subetapaId, TipoDocumento tipo);

    /** ¿Hay en el sub-paso un documento de este tipo cuyo nombre no encaja con el patrón? (EtapaService) */
    boolean existsBySubetapaIdAndTipoAndNombreNotLike(Long subetapaId, TipoDocumento tipo, String patron);

    /** ¿Hay en el sub-paso un documento cuyo nombre no encaja con el patrón? (EtapaService) */
    boolean existsBySubetapaIdAndNombreNotLike(Long subetapaId, String patron);

    /**
     * Resumen de los documentos de varios contratos, sin contenido binario.
     *
     * <p>Mismo cuidado que {@link #listarPorContrato}: una proyección que no
     * nombra {@code contenido}, y {@code LEFT JOIN} a la subetapa porque un
     * documento cargado sin subetapa también es del expediente y tiene que
     * contarse.
     */
    @Query("""
            SELECT new co.sena.sicot.dto.seguimiento.DocumentoResumen(
                d.id,
                c.id,
                s.codigo,
                d.nombre,
                d.estado,
                d.generadoPorIa,
                CASE WHEN d.firmaId IS NOT NULL THEN true ELSE false END,
                d.fechaSubida,
                d.fechaFirma)
            FROM Documento d
            JOIN d.contrato c
            LEFT JOIN d.subetapa s
            WHERE c.id IN :contratoIds
            ORDER BY d.fechaSubida DESC
            """)
    List<DocumentoResumen> resumenPorContratos(@Param("contratoIds") Collection<Long> contratoIds);

    /**
     * Solo la firma criptográfica, sin traer el archivo: es lo único que hace
     * falta para pedir el sello de tiempo (DocumentoService.sellarFirma).
     */
    @Query("SELECT d.firmaCripto FROM Documento d WHERE d.id = :id")
    String firmaCriptograficaDe(@Param("id") Long id);

    /**
     * Guarda el sello de tiempo de una firma, en una transacción propia y
     * corta: se llama después de la de la firma, cuando la autoridad ya
     * respondió, para no retener una conexión mientras se espera por la red.
     * Solo escribe sobre una firma criptográfica que todavía no tenga sello.
     *
     * @return filas actualizadas (0 si ya tenía sello o no tiene firma).
     */
    @Modifying(clearAutomatically = true)
    @Transactional
    @Query("""
            UPDATE Documento d
               SET d.firmaSelloTiempo = :token, d.firmaSelloFecha = :fecha, d.firmaSelloTsa = :autoridad
             WHERE d.id = :id AND d.firmaCripto IS NOT NULL AND d.firmaSelloTiempo IS NULL
            """)
    int guardarSelloDeTiempo(@Param("id") Long id, @Param("token") String token,
                             @Param("fecha") Instant fecha, @Param("autoridad") String autoridad);
}
