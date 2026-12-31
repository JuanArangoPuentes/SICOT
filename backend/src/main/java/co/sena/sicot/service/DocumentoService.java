package co.sena.sicot.service;

import co.sena.sicot.dto.documento.DocumentoResponse;
import co.sena.sicot.dto.documento.VerificacionIntegridadResponse;
import co.sena.sicot.entity.Contrato;
import co.sena.sicot.entity.Documento;
import co.sena.sicot.entity.FirmaElectronica;
import co.sena.sicot.entity.FormatoDocumental;
import co.sena.sicot.entity.Subetapa;
import co.sena.sicot.entity.enums.EstadoDocumento;
import co.sena.sicot.entity.enums.TipoDocumento;
import co.sena.sicot.exception.BusinessException;
import co.sena.sicot.exception.ResourceNotFoundException;
import co.sena.sicot.ia.EstampaDeFirma;
import co.sena.sicot.ia.PlantillaDocumentoIA;
import co.sena.sicot.mapper.DocumentoMapper;
import co.sena.sicot.repository.DocumentoRepository;
import co.sena.sicot.repository.FirmaElectronicaRepository;
import co.sena.sicot.repository.FormatoDocumentalRepository;
import co.sena.sicot.repository.SubetapaRepository;
import co.sena.sicot.security.SecurityUtils;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.UncheckedIOException;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.List;

@Service
public class DocumentoService {

    private static final Logger log = LoggerFactory.getLogger(DocumentoService.class);

    private static final java.time.format.DateTimeFormatter FECHA_DEL_SELLO =
            java.time.format.DateTimeFormatter.ofPattern("dd-MM-yyyy HH:mm:ss")
                    .withZone(java.time.ZoneId.of("America/Bogota"));

    private final DocumentoRepository documentoRepository;
    private final ContratoService contratoService;
    private final SubetapaRepository subetapaRepository;
    private final FirmaElectronicaRepository firmaElectronicaRepository;
    private final FormatoDocumentalRepository formatoDocumentalRepository;
    private final RegistroService registroService;
    private final ArchivoValidator archivoValidator;
    private final LectorDeCaptura lectorDeCaptura;
    private final EstampaDeFirma estampaDeFirma;
    private final FirmaHmacService firmaHmacService;
    private final FirmaCriptograficaService firmaCriptografica;
    private final SelloDeTiempoService selloDeTiempo;

    public DocumentoService(DocumentoRepository documentoRepository, ContratoService contratoService,
                             SubetapaRepository subetapaRepository, FirmaElectronicaRepository firmaElectronicaRepository,
                             FormatoDocumentalRepository formatoDocumentalRepository,
                             RegistroService registroService, ArchivoValidator archivoValidator,
                             LectorDeCaptura lectorDeCaptura, EstampaDeFirma estampaDeFirma,
                             FirmaHmacService firmaHmacService, FirmaCriptograficaService firmaCriptografica,
                             SelloDeTiempoService selloDeTiempo) {
        this.documentoRepository = documentoRepository;
        this.contratoService = contratoService;
        this.subetapaRepository = subetapaRepository;
        this.firmaElectronicaRepository = firmaElectronicaRepository;
        this.formatoDocumentalRepository = formatoDocumentalRepository;
        this.registroService = registroService;
        this.archivoValidator = archivoValidator;
        this.lectorDeCaptura = lectorDeCaptura;
        this.estampaDeFirma = estampaDeFirma;
        this.firmaHmacService = firmaHmacService;
        this.firmaCriptografica = firmaCriptografica;
        this.selloDeTiempo = selloDeTiempo;
    }

    /**
     * Documentos de un contrato, sin traer un solo byte de los archivos — ver
     * {@code DocumentoRepository.listarPorContrato}. La comprobación de acceso
     * sigue estando primero: {@code contratoService.buscar} lanza 404 si el
     * usuario no es el supervisor de ese contrato.
     */
    @Transactional(readOnly = true)
    public List<DocumentoResponse> listarPorContrato(Long contratoId) {
        contratoService.buscar(contratoId);
        return documentoRepository.listarPorContrato(contratoId);
    }

    @Transactional
    /**
     * Carga un documento contra un contrato.
     *
     * <p>{@code formatoId} indica de qué formato institucional es instancia este
     * archivo —el Acta de Inicio, el GCCON-F-031 del paquete de asignación…—.
     * Es opcional porque no todo documento de un contrato lo es: un soporte
     * cualquiera que adjunta el supervisor no representa ningún formato
     * oficial, y obligar a clasificarlo llevaría a elegir cualquier entrada del
     * catálogo con tal de poder guardar.
     */
    public DocumentoResponse subir(Long contratoId, Long subetapaId, Long formatoId, String nombre, MultipartFile archivo) {
        Contrato contrato = contratoService.buscar(contratoId);
        TransicionesDeEstado.exigirQueAdmitaCambios(contrato);
        String nombreLimpio = nombre == null || nombre.isBlank()
                ? (archivo != null ? archivo.getOriginalFilename() : null)
                : nombre.trim();
        if (nombreLimpio == null || nombreLimpio.isBlank()) {
            throw new BusinessException("El nombre del documento es obligatorio.");
        }
        // «�» (U+FFFD) es lo que queda de un nombre enviado en otra codificación
        // que UTF-8: dos cargas del 21-09-2026 quedaron como «supervisi�n» y así
        // se descargaban. Mejor rechazarlo con un mensaje que guardarlo dañado.
        if (nombreLimpio.indexOf('�') >= 0 || nombreLimpio.chars().anyMatch(Character::isISOControl)) {
            throw new BusinessException("El nombre del documento tiene caracteres no válidos; escríbalo de nuevo.");
        }
        if (archivo == null || archivo.isEmpty()) {
            throw new BusinessException("Debe seleccionar un archivo para cargar.");
        }
        archivoValidator.validarTamanio(archivo);
        // El expediente admite fotos además de los documentos de ofimática: la
        // evidencia de la entrega en bodega llega desde la cámara del teléfono.
        ArchivoValidator.ArchivoAceptado aceptado =
                archivoValidator.aceptar(archivo, ArchivoValidator.EVIDENCIAS_DEL_EXPEDIENTE);

        Documento documento = new Documento();
        documento.setContrato(contrato);
        if (subetapaId != null) {
            documento.setSubetapa(buscarSubetapaDelContrato(subetapaId, contrato));
        }
        if (formatoId != null) {
            documento.setFormato(buscarFormatoDelCatalogo(formatoId));
        }
        documento.setNombre(nombreLimpio);
        documento.setTipo(aceptado.tipo());
        documento.setContentType(aceptado.contentType());
        documento.setTamanioBytes(archivo.getSize());
        documento.setEstado(EstadoDocumento.PENDIENTE);
        documento.setSubidoPor(SecurityUtils.currentUsuario());
        try {
            documento.setContenido(archivo.getBytes());
        } catch (IOException e) {
            throw new UncheckedIOException("No se pudo leer el archivo cargado.", e);
        }

        // Una foto trae dentro cuándo y dónde se tomó, y es lo que la hace
        // servir de evidencia de la entrega (subetapa 3.2). Se lee de los mismos
        // bytes que se guardan, no de una copia: lo que queda en el expediente
        // y lo que se afirma de él salen del mismo archivo.
        String sobreLaCaptura = "";
        if (aceptado.tipo() == TipoDocumento.IMAGEN) {
            LectorDeCaptura.Captura captura = lectorDeCaptura.leer(documento.getContenido());
            documento.setCapturaFecha(captura.fecha());
            documento.setCapturaLatitud(captura.latitud());
            documento.setCapturaLongitud(captura.longitud());
            // Que falten la fecha y el lugar solo importa en la foto de la
            // entrega (paso 3). La evidencia del 2.1 es un pantallazo del correo:
            // decir de él que «no trae ubicación» parecía señalar un error.
            boolean traeAlgo = captura.fecha() != null || captura.tieneUbicacion();
            boolean esDeOtroPaso = documento.getSubetapa() != null
                    && !documento.getSubetapa().getCodigo().startsWith("3.");
            if (traeAlgo || !esDeOtroPaso) {
                sobreLaCaptura = " " + lectorDeCaptura.describir(captura);
            }
        }

        Documento guardado = documentoRepository.save(documento);

        // En la misma transacción que el documento: si la carga se deshace, su
        // rastro también. Hasta el 21-09-2026 cargar un documento no dejaba
        // ninguno: /api/registros no mostraba cargas, y el resumen periódico
        // del motor (RedaccionDeResumen), que ya contaba DOCUMENTO_CARGADO,
        // nunca podía contar nada — un periodo en el que solo se cargaron
        // documentos se descartaba por «sin movimientos».
        registroService.registrar(contrato, "DOCUMENTO_CARGADO",
                "Documento «" + nombreLimpio + "» cargado"
                        + (guardado.getSubetapa() != null
                                ? " en el sub-paso " + guardado.getSubetapa().getCodigo()
                                : "")
                        + "." + sobreLaCaptura);
        return DocumentoMapper.toResponse(guardado);
    }

    /**
     * Asocia a un sub-paso un documento que ya estaba cargado en el contrato.
     *
     * <p>Gestión carga el acta firmada al registrar el contrato, y hasta el
     * 31-12-2026 el supervisor tenía que buscar el mismo archivo y volver a
     * subirlo para que el sub-paso 2.1 lo contara. Es él quien dice «esta es»:
     * SICOT no puede saber si el acta que cargó Gestión ya trae las firmas.
     *
     * <p>Solo lo cargado. Un borrador de SICOT se genera en su propio sub-paso, y
     * moverlo a otro dejaría que hiciera las veces del documento que falta ahí.
     */
    @Transactional
    public DocumentoResponse asociarASubetapa(Long contratoId, Long id, Long subetapaId) {
        Documento documento = delContrato(contratoId, id);
        Contrato contrato = documento.getContrato();
        SecurityUtils.verificarAccesoAlContrato(contrato);
        TransicionesDeEstado.exigirQueAdmitaCambios(contrato);
        if (documento.isGeneradoPorIa()) {
            throw new BusinessException("Este documento lo generó SICOT y ya pertenece a su paso. Solo se asocian "
                    + "documentos cargados.");
        }
        Subetapa subetapa = buscarSubetapaDelContrato(subetapaId, contrato);
        if (documento.getSubetapa() != null) {
            if (documento.getSubetapa().getId().equals(subetapa.getId())) {
                return DocumentoMapper.toResponse(documento); // repetir la petición no cambia nada
            }
            throw new BusinessException("Este documento ya es el soporte del sub-paso "
                    + documento.getSubetapa().getCodigo() + ". Cargue otro archivo para este sub-paso.");
        }
        documento.setSubetapa(subetapa);
        registroService.registrar(contrato, "DOCUMENTO_ASOCIADO",
                "Documento «" + documento.getNombre() + "» asociado al sub-paso " + subetapa.getCodigo() + ".");
        return DocumentoMapper.toResponse(documento);
    }

    /**
     * El formato tiene que existir en el catálogo. Se rechaza con un error de
     * negocio y no con un 404 porque quien se equivoca aquí no está pidiendo un
     * recurso inexistente: está cargando un archivo y eligiendo mal la etiqueta.
     */
    private FormatoDocumental buscarFormatoDelCatalogo(Long formatoId) {
        return formatoDocumentalRepository.findById(formatoId)
                .orElseThrow(() -> new BusinessException(
                        "El formato documental indicado no existe en el catálogo."));
    }

    @Transactional(readOnly = true)
    public Documento buscarConContenido(Long contratoId, Long id) {
        Documento documento = delContrato(contratoId, id);
        SecurityUtils.verificarAccesoAlContrato(documento.getContrato());
        return documento;
    }

    /**
     * El documento {@code id}, siempre que sea del contrato de la URL.
     *
     * <p>Hasta la salida a producción (01-12-2026) las rutas
     * {@code /api/contratos/{contratoId}/documentos/{id}/…} no miraban el
     * {@code contratoId}: con el id de un documento de otro contrato (al que
     * sí se tuviera acceso) respondían igual, y la ruta decía una cosa y la
     * respuesta otra. Un documento de otro contrato es, para esta ruta, uno
     * que no existe: 404 con el mismo mensaje, que no confirma que exista en
     * otra parte.
     */
    private Documento delContrato(Long contratoId, Long id) {
        Documento documento = documentoRepository.findById(id)
                .orElseThrow(() -> ResourceNotFoundException.of("Documento", id));
        if (documento.getContrato() == null || !documento.getContrato().getId().equals(contratoId)) {
            throw ResourceNotFoundException.of("Documento", id);
        }
        return documento;
    }

    /**
     * Firma el documento y registra la huella de lo que se está firmando.
     *
     * <p>El SHA-256 es lo que convierte la firma en algo comprobable: sin él,
     * "firmado" era una etiqueta que sobrevivía a cualquier modificación
     * posterior del contenido. Se calcula sobre los bytes que hay en ese
     * instante, dentro de la misma transacción que escribe la firma, para que
     * no exista ninguna ventana entre lo que se midió y lo que se firmó.
     *
     * @param huellaRevisada SHA-256 del borrador que el supervisor leyó antes de
     *                       firmar. Si el contenido ya no es ese —otra pestaña o un
     *                       reintento lo regeneró entre medias—, no se firma: se habría
     *                       firmado una redacción que nadie leyó (revisión del
     *                       29-09-2026). Obligatoria para lo que genera SICOT; para un
     *                       documento cargado puede ser {@code null}.
     *
     * <p>La reautenticación de quien firma ({@code AuthService.confirmarContrasena})
     * ya se comprobó antes de llegar aquí, en el controlador: es una comparación
     * con BCrypt (~100 ms de CPU) y este método es {@code @Transactional}, así
     * que hacerla aquí retendría una conexión del pool mientras tanto por el
     * mismo motivo que {@code AuthService.login} no lo es.
     */
    @Transactional
    public DocumentoResponse firmar(Long contratoId, Long id, String huellaRevisada) {
        Documento documento = delContrato(contratoId, id);
        SecurityUtils.verificarAccesoAlContrato(documento.getContrato());
        TransicionesDeEstado.exigirQueAdmitaCambios(documento.getContrato());
        if (documento.getFirmaId() != null) {
            throw new BusinessException("Este documento ya fue firmado.");
        }
        if (documento.getContenido() == null || documento.getContenido().length == 0) {
            throw new BusinessException("Este documento no tiene contenido: no hay nada que firmar.");
        }
        // Un borrador generado se regenera sobre la misma fila (un reintento,
        // otra pestaña), así que sin la huella de lo que se revisó se firmaba lo
        // que hubiera en la fila en ese instante: quizá los datos de otra
        // petición, que quien firma nunca vio (auditoría del 02-10-2026).
        if (documento.isGeneradoPorIa() && (huellaRevisada == null || huellaRevisada.isBlank())) {
            throw new BusinessException("Falta indicar qué borrador revisó: un documento que genera SICOT solo se"
                    + " firma junto con la huella del borrador que se le mostró. Vuelva a firmar el paso para ver"
                    + " el borrador actual.");
        }
        if (huellaRevisada != null && !huellaRevisada.isBlank()
                && !huellaRevisada.strip().equalsIgnoreCase(HuellaDeDocumento.calcular(documento.getContenido()))) {
            throw new BusinessException("El borrador cambió desde que lo revisó: se volvió a generar en otra"
                    + " pestaña o en un intento anterior. Vuelva a firmar el paso para ver la redacción actual.");
        }
        // Dos actas firmadas del mismo paso son dos documentos oficiales que
        // pueden contradecirse. Pasaba si quedaba un borrador de un intento
        // anterior y se firmaba después desde Documentos (revisión del
        // 24-09-2026). Solo aplica a lo generado por SICOT en una subetapa: dos
        // fotos de evidencia de la misma subetapa son perfectamente válidas.
        if (documento.isGeneradoPorIa() && documento.getSubetapa() != null && yaHayOtroFirmado(documento)) {
            throw new BusinessException("Ya hay un «" + documento.getNombre() + "» firmado en este sub-paso. "
                    + "Un documento firmado no se reemplaza firmando otro.");
        }
        var usuario = SecurityUtils.currentUsuario();
        // Los documentos de un contrato los firma solo su supervisor asignado.
        // Un documento formal que genera SICOT lleva además su nombre en el
        // bloque de firma, y la firma se estampa encima: que la firmara otra
        // persona —un administrador con firma propia— dejaba su nombre
        // estampado en el hueco del supervisor (revisión del 28-09-2026). Hasta
        // la auditoría del 02-10-2026 la regla valía solo para los generados:
        // un acta cargada por Gestión la podía firmar cualquier administrador,
        // y quedaba aprobada e inmutable sin que el supervisor la viera.
        //
        // Tres casos, según la revisión del 29-09-2026: sin supervisor asignado
        // el administrador podía firmarlo sobre «[dato pendiente: supervisor]»;
        // y si Gestión reasignaba el contrato, el supervisor nuevo firmaba un
        // borrador que llevaba impreso el nombre del anterior. Por eso se mira
        // también para quién se generó (queda en el PDF), no solo quién es
        // el supervisor hoy. Regenerar el borrador lo pone a nombre del actual.
        var supervisor = documento.getContrato().getSupervisor();
        if (supervisor == null) {
            throw new BusinessException(documento.isGeneradoPorIa()
                    ? "El contrato no tiene supervisor asignado, y un documento generado lleva el nombre del"
                            + " supervisor en su bloque de firma. Asigne el supervisor y vuelva a generarlo."
                    : "El contrato no tiene supervisor asignado, y sus documentos solo los firma su supervisor.");
        }
        if (!supervisor.getId().equals(usuario.getId())) {
            throw new BusinessException("Este documento lo firma el supervisor del contrato (" + supervisor.getNombre()
                    + (documento.isGeneradoPorIa() ? "): su nombre es el que aparece en el bloque de firma." : ")."));
        }
        if (documento.isGeneradoPorIa()) {
            Long previsto = estampaDeFirma.firmantePrevisto(documento.getContenido());
            if (previsto != null && !previsto.equals(usuario.getId())) {
                throw new BusinessException("Este borrador se generó cuando el supervisor del contrato era otra"
                        + " persona, y lleva su nombre en el bloque de firma. Vuelva a generarlo para que lleve el suyo.");
            }
        }
        FirmaElectronica firma = firmaElectronicaRepository.findFirstByUsuarioIdAndActivaTrue(usuario.getId())
                .orElseThrow(() -> new BusinessException(
                        "No tiene una firma electrónica activa asignada. Solicítela al Administrador."));

        // PostgreSQL guarda la fecha con microsegundos: se recorta aquí para
        // que la respuesta de la firma, la estampa del PDF y lo que se lee
        // después de la base digan exactamente la misma fecha.
        Instant ahora = Instant.now().truncatedTo(ChronoUnit.MICROS);
        // Los documentos que genera SICOT llevan la firma visible: se estampa
        // en el hueco que el PDF reservó para ella ANTES de calcular la
        // huella, así que lo que queda registrado como firmado es el PDF con
        // la firma ya puesta. Un PDF cargado desde fuera se firma tal cual. Si
        // la estampa falla, estampar lanza y no se firma: el documento sigue
        // pendiente y se puede regenerar, en vez de quedar firmado sin firma
        // visible y sin arreglo (auditoría del 02-10-2026).
        if (documento.isGeneradoPorIa() && "application/pdf".equalsIgnoreCase(documento.getContentType())) {
            byte[] estampado = estampaDeFirma.estampar(documento.getContenido(), usuario.getNombre(),
                    firma.getFirmaId(), ahora);
            documento.setContenido(estampado);
            documento.setTamanioBytes((long) estampado.length);
        }
        String huella = HuellaDeDocumento.calcular(documento.getContenido());
        // Segundo candado, con llave propia del servidor: ver
        // V30__hmac_de_la_firma.sql y FirmaHmacService. La huella SHA-256 de
        // arriba sigue siendo la pública, la que se muestra abajo y la que
        // cualquiera puede recalcular a mano.
        String hmac = firmaHmacService.calcular(documento.getContenido());
        // Tercer candado, el único que un tercero puede comprobar sin SICOT: la
        // firma criptográfica con la clave de SICOT (V31 y
        // FirmaCriptograficaService). Opcional: sin clave configurada no hay.
        // El sello de tiempo NO se pide aquí, sino en sellarFirma, después de
        // esta transacción: esperar a una autoridad externa con una conexión
        // del pool abierta podría agotarla.
        var firmaDeSicot = firmaCriptografica.firmar(documento.getContenido());
        firmaDeSicot.ifPresent(f -> {
            documento.setFirmaCripto(f.firmaBase64());
            documento.setFirmaCriptoAlgoritmo(f.algoritmo());
            documento.setFirmaCriptoClavePublica(f.clavePublicaBase64());
            documento.setFirmaCriptoHuellaClave(f.huellaClave());
        });

        documento.setFirmaId(firma.getFirmaId());
        documento.setFirmaHashSha256(huella);
        documento.setFirmaHmacSha256(hmac);
        documento.setFirmadoPor(usuario);
        documento.setFechaFirma(ahora);
        documento.setEstado(EstadoDocumento.APROBADO);
        Documento guardado = documentoRepository.save(documento);

        registroService.registrar(documento.getContrato(), "DOCUMENTO_FIRMADO",
                documento.getNombre() + " firmado por " + usuario.getNombre() + " (" + firma.getFirmaId()
                        + "). Huella SHA-256: " + huella + "."
                        + firmaDeSicot.map(f -> " Firma criptográfica de SICOT (" + f.algoritmo()
                                + ", clave " + f.huellaClave() + ").").orElse(""));
        return DocumentoMapper.toResponse(guardado);
    }

    /**
     * ¿Hay en la subetapa otro documento firmado que sea el mismo que este? El
     * Informe de Supervisión se compara por su número y no por el nombre: uno
     * firmado antes de que los informes llevaran número («Informe de
     * Supervisión — CO1…») es el 01, y firmar «… Nro. 01 — CO1…» dejaría dos.
     */
    private boolean yaHayOtroFirmado(Documento documento) {
        Long contratoId = documento.getContrato().getId();
        Long subetapaId = documento.getSubetapa().getId();
        String informe = PlantillaDocumentoIA.INFORME_DE_SUPERVISION;
        if (documento.getNombre().startsWith(informe)) {
            return documentoRepository.existeFirmado(contratoId, subetapaId, informe,
                    documento.getNumeroInforme() != null ? documento.getNumeroInforme() : "01");
        }
        return documentoRepository.existsByContratoIdAndSubetapaIdAndNombreAndFirmaIdIsNotNullAndIdNot(
                contratoId, subetapaId, documento.getNombre(), documento.getId());
    }

    /**
     * Pide el sello de tiempo de la firma criptográfica de un documento ya
     * firmado y lo guarda.
     *
     * <p>Va aparte de {@link #firmar} y sin transacción a propósito: la
     * autoridad de sellado es un servicio externo que puede tardar hasta el
     * tiempo de espera configurado, y durante esa espera no debe quedar ninguna
     * conexión de la base retenida. La firma ya está guardada cuando se llama;
     * si la autoridad no responde, el documento se queda firmado y sin sello,
     * que es exactamente lo que dirá su verificación.
     *
     * @return {@code true} si quedó sellado.
     */
    public boolean sellarFirma(Long documentoId) {
        if (!selloDeTiempo.habilitado()) {
            return false;
        }
        String firma = documentoRepository.firmaCriptograficaDe(documentoId);
        if (firma == null) {
            return false;
        }
        try {
            return selloDeTiempo.sellar(java.util.Base64.getDecoder().decode(firma))
                    .map(sello -> documentoRepository.guardarSelloDeTiempo(documentoId, sello.tokenBase64(),
                            sello.fecha(), sello.autoridad()) == 1)
                    .orElse(false);
        } catch (RuntimeException e) {
            // La firma ya quedó guardada: un fallo al guardar el sello no puede
            // convertir una firma hecha en un error para quien firmó.
            log.warn("No se pudo guardar el sello de tiempo del documento {}: {}", documentoId, e.getMessage());
            return false;
        }
    }

    /** Estado de la firma criptográfica de SICOT sobre el contenido actual. Sin efectos. */
    public FirmaCriptograficaService.Estado estadoDeFirmaCriptografica(Documento documento) {
        return firmaCriptografica.verificar(documento.getContenido(), documento.getFirmaCripto(),
                documento.getFirmaCriptoAlgoritmo(), documento.getFirmaCriptoClavePublica(),
                documento.getFirmaCriptoHuellaClave());
    }

    /** Estado del sello de tiempo sobre la firma criptográfica. Sin efectos. */
    public SelloDeTiempoService.Estado estadoDelSello(Documento documento) {
        if (documento.getFirmaSelloTiempo() == null) {
            return SelloDeTiempoService.Estado.SIN_SELLO;
        }
        byte[] firma;
        try {
            firma = documento.getFirmaCripto() == null ? null
                    : java.util.Base64.getDecoder().decode(documento.getFirmaCripto());
        } catch (IllegalArgumentException e) {
            return SelloDeTiempoService.Estado.INVALIDO;
        }
        return selloDeTiempo.verificar(firma, documento.getFirmaSelloTiempo());
    }

    /**
     * Compara la huella registrada al firmar con la del contenido actual.
     *
     * <p>Sin efectos: no escribe log ni auditoría. Es la versión que puede
     * llamarse en cada descarga sin ensuciar nada. La entidad ya debe venir
     * cargada con su contenido.
     *
     * <p>Si el documento tiene HMAC (firmado desde el 16-12-2026 en adelante),
     * la comparación se hace con él, no con el SHA-256 sin llave: es el que no
     * se puede forjar con solo acceso de escritura a la fila. Los firmados
     * antes de esa fecha no tienen HMAC y se quedan con la comparación de
     * antes, exactamente como siempre.
     */
    @Transactional(readOnly = true)
    public VerificacionIntegridadResponse.Estado estadoDeIntegridad(Documento documento) {
        if (documento.getFirmaId() == null) {
            return VerificacionIntegridadResponse.Estado.SIN_FIRMA;
        }
        // Una firma criptográfica que ya no corresponde al contenido es otra
        // prueba de lo mismo: los bytes no son los que se firmaron. Una clave
        // no reconocida, en cambio, no dice nada de los bytes; eso lo cuenta
        // verificarIntegridad aparte.
        if (estadoDeFirmaCriptografica(documento) == FirmaCriptograficaService.Estado.INVALIDA) {
            return VerificacionIntegridadResponse.Estado.ALTERADO;
        }
        if (documento.getFirmaHmacSha256() != null) {
            return firmaHmacService.coincide(documento.getFirmaHmacSha256(),
                    firmaHmacService.calcular(documento.getContenido()))
                    ? VerificacionIntegridadResponse.Estado.INTEGRO
                    : VerificacionIntegridadResponse.Estado.ALTERADO;
        }
        if (documento.getFirmaHashSha256() == null) {
            return VerificacionIntegridadResponse.Estado.NO_VERIFICABLE;
        }
        return HuellaDeDocumento.coincide(documento.getFirmaHashSha256(),
                HuellaDeDocumento.calcular(documento.getContenido()))
                ? VerificacionIntegridadResponse.Estado.INTEGRO
                : VerificacionIntegridadResponse.Estado.ALTERADO;
    }

    /**
     * Verificación completa, con explicación para el funcionario.
     *
     * <p>Un resultado {@code ALTERADO} se registra en el log a nivel ERROR y en
     * la auditoría del contrato: un documento oficial que cambió después de
     * firmado es un incidente, no un dato más de una respuesta HTTP. Por eso
     * este método sí escribe y {@link #estadoDeIntegridad} no.
     */
    @Transactional
    public VerificacionIntegridadResponse verificarIntegridad(Long contratoId, Long id) {
        Documento documento = buscarConContenido(contratoId, id);
        String firmadoPor = documento.getFirmadoPor() != null ? documento.getFirmadoPor().getNombre() : null;
        VerificacionIntegridadResponse.Estado estado = estadoDeIntegridad(documento);

        String hashActual = documento.getFirmaId() == null
                ? null
                : HuellaDeDocumento.calcular(documento.getContenido());

        String mensaje = switch (estado) {
            case SIN_FIRMA -> "Este documento todavía no está firmado.";
            case NO_VERIFICABLE -> "Este documento se firmó antes de que el sistema registrara la huella "
                    + "del contenido. Su integridad no se puede confirmar ni descartar.";
            case INTEGRO -> "El documento coincide exactamente con lo que se firmó.";
            case ALTERADO -> "ATENCIÓN: el contenido de este documento cambió después de haber sido "
                    + "firmado. No lo dé por válido y avise al área de sistemas.";
        };
        FirmaCriptograficaService.Estado firmaDeSicot = estadoDeFirmaCriptografica(documento);
        SelloDeTiempoService.Estado sello = estadoDelSello(documento);
        if (estado != VerificacionIntegridadResponse.Estado.SIN_FIRMA) {
            mensaje += switch (firmaDeSicot) {
                case VALIDA -> " Lleva la firma criptográfica de SICOT, que se puede comprobar sin SICOT.";
                case CLAVE_NO_RECONOCIDA -> " ATENCIÓN: su firma criptográfica se hizo con una clave que este "
                        + "servidor no reconoce como de SICOT. Avise al área de sistemas.";
                case INVALIDA -> " Su firma criptográfica no corresponde al contenido actual.";
                case SIN_FIRMA -> "";
            };
            mensaje += switch (sello) {
                case VALIDO -> " Sello de tiempo de " + documento.getFirmaSelloTsa() + ": "
                        + FECHA_DEL_SELLO.format(documento.getFirmaSelloFecha()) + " (hora de Colombia)."
                        // Sin certificado fijado, VALIDO no prueba quién selló:
                        // ver SelloDeTiempoService.autoridadFijada.
                        + (selloDeTiempo.autoridadFijada() ? ""
                                : " Este servidor no tiene fijado el certificado de esa autoridad, así que SICOT no "
                                + "puede confirmar que el sello lo emitió ella: compruébelo con su certificado.");
                case INVALIDO -> " ATENCIÓN: su sello de tiempo no es válido para esta firma.";
                case SIN_SELLO -> firmaDeSicot == FirmaCriptograficaService.Estado.SIN_FIRMA ? ""
                        : " No tiene sello de tiempo de una autoridad externa.";
            };
        }
        if (firmaDeSicot == FirmaCriptograficaService.Estado.CLAVE_NO_RECONOCIDA
                || sello == SelloDeTiempoService.Estado.INVALIDO) {
            log.warn("FIRMA: el documento {} del contrato {} tiene firma criptográfica {} y sello {}.",
                    documento.getId(), documento.getContrato().getId(), firmaDeSicot, sello);
        }

        if (estado == VerificacionIntegridadResponse.Estado.ALTERADO) {
            log.error("INTEGRIDAD: el documento {} ('{}') del contrato {} NO coincide con la huella "
                            + "registrada al firmar. Registrada={} Actual={}",
                    documento.getId(), documento.getNombre(), documento.getContrato().getId(),
                    documento.getFirmaHashSha256(), hashActual);
            registroService.registrar(documento.getContrato(), "INTEGRIDAD_COMPROMETIDA",
                    "El documento " + documento.getNombre() + " no coincide con la huella registrada al "
                            + "firmarlo: su contenido cambió después de la firma.");
        }

        return new VerificacionIntegridadResponse(documento.getId(), documento.getNombre(), estado,
                documento.getFirmaHashSha256(), hashActual, documento.getFirmaId(),
                documento.getFechaFirma(), firmadoPor, mensaje,
                firmaDeSicot, documento.getFirmaCriptoAlgoritmo(), documento.getFirmaCripto(),
                documento.getFirmaCriptoClavePublica(), documento.getFirmaCriptoHuellaClave(),
                sello, documento.getFirmaSelloFecha(), documento.getFirmaSelloTsa(), documento.getFirmaSelloTiempo());
    }

    private Subetapa buscarSubetapaDelContrato(Long subetapaId, Contrato contrato) {
        // La pertenencia al contrato es parte de la consulta, no una
        // comprobación posterior — ver SubetapaRepository.
        return subetapaRepository.findByIdAndEtapaContratoId(subetapaId, contrato.getId())
                .orElseThrow(() -> new BusinessException(
                        "El sub-paso indicado no existe o no pertenece a este contrato."));
    }

}
