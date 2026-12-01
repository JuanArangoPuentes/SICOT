package co.sena.sicot.repository;

import co.sena.sicot.entity.Ingreso;
import org.springframework.data.domain.Limit;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.Instant;
import java.util.List;
import java.util.Optional;

public interface IngresoRepository extends JpaRepository<Ingreso, Long> {

    /** Para cerrar la sesión cuando la persona cierra sesión de verdad. */
    Optional<Ingreso> findByJti(String jti);

    /**
     * Las sesiones de una ventana, con el usuario ya cargado.
     *
     * <p>{@code JOIN FETCH} a propósito: el informe lee el nombre de cada
     * persona, y sin esto serían doscientas consultas sueltas (el N+1 clásico)
     * dentro de un trabajo que corre de noche y que nadie vería lento.
     *
     * <p>Va con {@link Limit} porque es una lectura de una tabla que crece sola.
     * En el uso real del Centro una semana son decenas de filas; el tope existe
     * para que un volumen inesperado no se lleve la memoria por delante, y
     * quien llama sabe si lo alcanzó porque recibe exactamente ese número.
     */
    @Query("""
           SELECT i FROM Ingreso i
           JOIN FETCH i.usuario
           WHERE i.inicio >= :desde AND i.inicio < :hasta
           ORDER BY i.inicio
           """)
    List<Ingreso> entreFechas(@Param("desde") Instant desde, @Param("hasta") Instant hasta, Limit tope);

    /**
     * Mueve la marca de actividad sin cargar la entidad. Esto corre en el camino
     * de CADA petición autenticada que pasa el filtro de refresco, así que una
     * carga completa más su escritura serían dos viajes a la base por algo que
     * solo mueve una fecha.
     *
     * <p>La condición {@code fin IS NULL} es la que impide resucitar una sesión
     * ya cerrada: un token revocado todavía puede llegar en una petición en
     * vuelo, y sin esto esa petición movería la actividad de una sesión que ya
     * terminó, alargando su duración en el informe.
     */
    @Modifying
    @Query("""
           UPDATE Ingreso i SET i.ultimaActividad = :momento
           WHERE i.jti = :jti AND i.fin IS NULL AND i.ultimaActividad < :momento
           """)
    int anotarActividad(@Param("jti") String jti, @Param("momento") Instant momento);

    /** Las que siguen abiertas y ya no pueden estarlo: su token caducó. */
    @Query("SELECT i FROM Ingreso i WHERE i.fin IS NULL AND i.ultimaActividad < :limite")
    List<Ingreso> abiertasSinActividadDesde(@Param("limite") Instant limite, Limit tope);

    /** Todas las abiertas de una cuenta, para cerrarlas cuando se revoca entera. */
    @Query("SELECT i FROM Ingreso i WHERE i.usuario.id = :usuarioId AND i.fin IS NULL")
    List<Ingreso> abiertasDe(@Param("usuarioId") Long usuarioId);

    @Modifying
    @Query("DELETE FROM Ingreso i WHERE i.inicio < :limite")
    int borrarAnterioresA(@Param("limite") Instant limite);
}
