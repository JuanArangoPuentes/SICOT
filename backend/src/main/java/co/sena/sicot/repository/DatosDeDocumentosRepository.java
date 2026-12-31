package co.sena.sicot.repository;

import co.sena.sicot.entity.DatosDeDocumentos;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface DatosDeDocumentosRepository extends JpaRepository<DatosDeDocumentos, Long> {

    Optional<DatosDeDocumentos> findByContratoId(Long contratoId);
}
