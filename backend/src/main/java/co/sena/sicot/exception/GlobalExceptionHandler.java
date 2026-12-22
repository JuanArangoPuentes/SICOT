package co.sena.sicot.exception;

import co.sena.sicot.entity.Usuario;
import co.sena.sicot.entity.enums.Rol;
import co.sena.sicot.ia.IaNoDisponibleException;
import co.sena.sicot.security.SecurityUtils;
import co.sena.sicot.service.ArchivoValidator;
import jakarta.servlet.http.HttpServletResponse;
import jakarta.validation.ConstraintViolationException;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.dao.OptimisticLockingFailureException;
import org.springframework.http.HttpHeaders;
import org.springframework.http.HttpStatus;
import org.springframework.http.ResponseEntity;
import org.springframework.http.converter.HttpMessageNotReadableException;
import org.springframework.security.access.AccessDeniedException;
import co.sena.sicot.entity.enums.TipoEventoDeSeguridad;
import co.sena.sicot.vigilancia.AvisoDeSeguridad;
import jakarta.servlet.http.HttpServletRequest;
import org.springframework.security.web.firewall.RequestRejectedException;
import org.springframework.context.MessageSourceResolvable;
import org.springframework.validation.FieldError;
import org.springframework.validation.method.ParameterValidationResult;
import org.springframework.web.method.annotation.HandlerMethodValidationException;
import org.springframework.web.bind.MethodArgumentNotValidException;
import org.springframework.web.bind.annotation.ExceptionHandler;
import org.springframework.web.bind.annotation.RestControllerAdvice;
import org.springframework.web.context.request.WebRequest;
import org.springframework.web.context.request.async.AsyncRequestNotUsableException;
import org.springframework.web.context.request.async.AsyncRequestTimeoutException;
import org.springframework.web.method.annotation.MethodArgumentTypeMismatchException;
import org.springframework.web.HttpRequestMethodNotSupportedException;
import org.springframework.web.multipart.MaxUploadSizeExceededException;
import org.springframework.web.multipart.support.MissingServletRequestPartException;
import org.springframework.web.servlet.NoHandlerFoundException;
import org.springframework.web.servlet.resource.NoResourceFoundException;
import org.springframework.web.HttpMediaTypeNotAcceptableException;
import org.springframework.web.HttpMediaTypeNotSupportedException;
import org.springframework.web.bind.MissingServletRequestParameterException;
import org.springframework.web.bind.ServletRequestBindingException;
import org.springframework.web.multipart.MultipartException;

import java.io.UncheckedIOException;
import java.util.LinkedHashMap;
import java.util.Map;

@RestControllerAdvice
public class GlobalExceptionHandler {

    private static final Logger log = LoggerFactory.getLogger(GlobalExceptionHandler.class);

    /**
     * Dos de los hechos de seguridad que SICOT sabe detectar se detectan aquí y
     * en ningún otro sitio: un acceso denegado —porque la respuesta es un 404
     * deliberado que no distingue «no existe» de «no es suyo»— y una petición
     * que el cortafuegos de Spring Security rechaza antes de llegar a un
     * controlador. Hasta ahora los dos se quedaban en el log, que se pierde al
     * recrear el contenedor.
     */
    private final AvisoDeSeguridad seguridad;

    public GlobalExceptionHandler(AvisoDeSeguridad seguridad) {
        this.seguridad = seguridad;
    }

    /**
     * Mismo texto para «no existe» y «existe pero no es suyo». El código ya era
     * el mismo (404), pero el mensaje no: un id inexistente decía «Contrato con
     * id 999 no fue encontrado(a).» y uno ajeno, este. Recorriendo ids, un
     * supervisor sabía cuáles existían y eran de otros, que es justo lo que
     * {@code SecurityUtils.verificarAccesoAlContrato} promete ocultar.
     */
    private static final String SIN_ACCESO = "El recurso solicitado no existe o no tiene acceso a él.";

    /**
     * Para un SUPERVISOR, una búsqueda por id que no encuentra nada responde
     * igual que un recurso ajeno (ver {@link #SIN_ACCESO}). Gestión y
     * Administración no están restringidas por contrato, así que para ellas no
     * hay nada que ocultar y conservan el mensaje concreto.
     */
    @ExceptionHandler(ResourceNotFoundException.class)
    public ResponseEntity<ErrorResponse> notFound(ResourceNotFoundException ex, WebRequest request) {
        Usuario actual = SecurityUtils.currentUsuario();
        if (ex.esBusquedaPorId() && actual != null && actual.getRol() == Rol.SUPERVISOR) {
            log.debug("No encontrado (sin filtrar existencia) en {}: {}",
                    request.getDescription(false).replace("uri=", ""), ex.getMessage());
            return build(SIN_ACCESO, HttpStatus.NOT_FOUND, request);
        }
        return build(ex.getMessage(), HttpStatus.NOT_FOUND, request);
    }

    @ExceptionHandler(AccesoDenegadoException.class)
    public ResponseEntity<ErrorResponse> accesoDenegado(AccesoDenegadoException ex, WebRequest request,
                                                        HttpServletRequest peticion) {
        log.debug("Acceso denegado (sin filtrar existencia) en {}: {}", request.getDescription(false).replace("uri=", ""), ex.getMessage());
        // La respuesta sigue siendo 404 para no confirmar que aquello existe.
        // Lo que cambia es que aquí queda constancia de QUIÉN lo intentó: una
        // sesión válida pidiendo algo ajeno es el caso en que el atacante ya
        // está dentro, y es el único que la respuesta opaca oculta también a
        // quien administra.
        seguridad.anotar(TipoEventoDeSeguridad.ACCESO_DENEGADO, peticion.getRemoteAddr(),
                correoDeLaSesion(),
                peticion.getMethod() + " " + peticion.getRequestURI() + " — " + ex.getMessage());
        return build(SIN_ACCESO, HttpStatus.NOT_FOUND, request);
    }

    /**
     * El correo de quien hace la petición, si hay sesión. Nunca lanza: esto se
     * usa desde un manejador de errores y un fallo aquí taparía el error real.
     */
    private String correoDeLaSesion() {
        try {
            Object principal = org.springframework.security.core.context.SecurityContextHolder
                    .getContext().getAuthentication() == null
                    ? null
                    : org.springframework.security.core.context.SecurityContextHolder
                            .getContext().getAuthentication().getPrincipal();
            return principal instanceof co.sena.sicot.entity.Usuario usuario ? usuario.getEmail() : null;
        } catch (RuntimeException e) {
            return null;
        }
    }

    @ExceptionHandler(BusinessException.class)
    public ResponseEntity<ErrorResponse> business(BusinessException ex, WebRequest request) {
        return build(ex.getMessage(), HttpStatus.BAD_REQUEST, request);
    }

    /**
     * Credenciales incorrectas o cuenta inactiva: <b>401</b>, no 400.
     *
     * <p>Antes viajaban como {@link BusinessException} y salían con 400, que
     * significa «la petición está mal formada» — y no lo estaba. Un cliente no
     * podía distinguir por código de estado entre un cuerpo inválido, una clave
     * equivocada y un bloqueo por intentos: tenía que leer el texto del
     * mensaje, que es exactamente lo que los códigos de estado existen para
     * evitar.
     */
    @ExceptionHandler(CredencialesInvalidasException.class)
    public ResponseEntity<ErrorResponse> credencialesInvalidas(CredencialesInvalidasException ex,
                                                                WebRequest request) {
        return build(ex.getMessage(), HttpStatus.UNAUTHORIZED, request);
    }

    /**
     * Límite de frecuencia superado: <b>429</b> con {@code Retry-After}.
     *
     * <p>Cubre el bloqueo por intentos fallidos de login y el techo de uso del
     * Copiloto de IA. La cabecera dice en segundos cuánto esperar, para que un
     * cliente pueda reintentar de forma automática en vez de a ciegas.
     */
    @ExceptionHandler(DemasiadasSolicitudesException.class)
    public ResponseEntity<ErrorResponse> demasiadasSolicitudes(DemasiadasSolicitudesException ex,
                                                                WebRequest request) {
        ErrorResponse cuerpo = ErrorResponse.of(
                HttpStatus.TOO_MANY_REQUESTS.value(),
                HttpStatus.TOO_MANY_REQUESTS.getReasonPhrase(),
                ex.getMessage(),
                request.getDescription(false).replace("uri=", ""),
                null);
        return ResponseEntity.status(HttpStatus.TOO_MANY_REQUESTS)
                .header(HttpHeaders.RETRY_AFTER, String.valueOf(ex.getSegundosDeEspera()))
                .body(cuerpo);
    }

    @ExceptionHandler(AccessDeniedException.class)
    public ResponseEntity<ErrorResponse> accessDenied(AccessDeniedException ex, WebRequest request) {
        log.warn("Acceso denegado en {}: {}", request.getDescription(false).replace("uri=", ""), ex.getMessage());
        return build("No tiene permisos para realizar esta operación.", HttpStatus.FORBIDDEN, request);
    }

    @ExceptionHandler(MethodArgumentNotValidException.class)
    public ResponseEntity<ErrorResponse> validation(MethodArgumentNotValidException ex, WebRequest request) {
        Map<String, String> fieldErrors = new LinkedHashMap<>();
        for (FieldError fe : ex.getBindingResult().getFieldErrors()) {
            fieldErrors.putIfAbsent(fe.getField(), fe.getDefaultMessage());
        }
        return build("Error de validación en los datos enviados.", HttpStatus.BAD_REQUEST, request, fieldErrors);
    }

    /**
     * Restricciones que fallan sobre un {@code @RequestParam} o un
     * {@code @PathVariable}.
     *
     * <p>Solo llega aquí cuando el controlador NO declara {@code @Validated} a
     * nivel de clase: en ese caso Spring MVC valida el método por su cuenta y
     * lanza esta excepción en vez de la {@link ConstraintViolationException}
     * que produce la vía AOP. Sin este manejador caía en el catch-all y salía
     * como <b>500</b>, convirtiendo un error del usuario en un fallo del
     * servidor. Se responde igual que la validación del cuerpo: 400 con el
     * mismo mapa {@code fieldErrors}, para que el frontend no tenga que
     * distinguir de dónde vino el fallo.
     */
    @ExceptionHandler(HandlerMethodValidationException.class)
    public ResponseEntity<ErrorResponse> validacionDeParametros(HandlerMethodValidationException ex,
                                                                 WebRequest request) {
        Map<String, String> fieldErrors = new LinkedHashMap<>();
        for (ParameterValidationResult resultado : ex.getParameterValidationResults()) {
            String nombre = resultado.getMethodParameter().getParameterName();
            for (MessageSourceResolvable error : resultado.getResolvableErrors()) {
                fieldErrors.putIfAbsent(nombre != null ? nombre : "parametro", error.getDefaultMessage());
            }
        }
        return build("Error de validación en los datos enviados.", HttpStatus.BAD_REQUEST, request, fieldErrors);
    }

    @ExceptionHandler({ConstraintViolationException.class, MethodArgumentTypeMismatchException.class})
    public ResponseEntity<ErrorResponse> badRequest(Exception ex, WebRequest request) {
        return build("Solicitud inválida. Revise los parámetros o el cuerpo de la petición.",
                HttpStatus.BAD_REQUEST, request);
    }

    /**
     * Un cuerpo que no se pudo leer. Si lo que falló es un dato concreto —una
     * fecha que no existe («2026-02-31»), letras en una cifra—, se dice cuál,
     * por campo, como un error de validación: el panel muestra el campo antes
     * que el mensaje general, y «Revise los parámetros o el cuerpo de la
     * petición» no le decía a Gestión qué corregir (22-12-2026). Un JSON roto
     * sigue con el mensaje general.
     */
    @ExceptionHandler(HttpMessageNotReadableException.class)
    public ResponseEntity<ErrorResponse> cuerpoIlegible(HttpMessageNotReadableException ex, WebRequest request) {
        String campo = campoQueNoSePudoLeer(ex);
        if (campo == null) {
            return badRequest(ex, request);
        }
        Map<String, String> fieldErrors = new LinkedHashMap<>();
        fieldErrors.put(campo, "El dato «" + enPalabras(campo) + "» no tiene un formato válido.");
        return build("Error de validación en los datos enviados.", HttpStatus.BAD_REQUEST, request, fieldErrors);
    }

    /** El último nombre de propiedad del camino donde Jackson no pudo leer, o null si no hay. */
    static String campoQueNoSePudoLeer(Throwable ex) {
        for (Throwable t = ex; t != null; t = t.getCause()) {
            if (t instanceof tools.jackson.databind.DatabindException d && d.getPath() != null) {
                String campo = null;
                for (tools.jackson.core.JacksonException.Reference r : d.getPath()) {
                    if (r.getPropertyName() != null) {
                        campo = r.getPropertyName();
                    }
                }
                if (campo != null) {
                    return campo;
                }
            }
            if (t.getCause() == t) {
                break;
            }
        }
        return null;
    }

    /** «fechaFin» → «fecha fin», que es como lo lee una persona. */
    static String enPalabras(String campo) {
        return campo.replaceAll("([a-z0-9])([A-Z])", "$1 $2").toLowerCase(java.util.Locale.ROOT);
    }

    /**
     * La subida pasó el tope del multipart. 413, que es lo que es (antes 400),
     * y con la cifra: «el tamaño máximo permitido» a secas dejaba a quien sube
     * sin saber cuánto tenía que recortar. La cifra sale del mismo tope que
     * valida {@link ArchivoValidator}, para que no se separen.
     */
    @ExceptionHandler(MaxUploadSizeExceededException.class)
    public ResponseEntity<ErrorResponse> archivoDemasiadoGrande(MaxUploadSizeExceededException ex, WebRequest request) {
        return build("El archivo supera los " + ArchivoValidator.TAMANIO_MAXIMO_BYTES / (1024 * 1024)
                + " MB permitidos.", HttpStatus.CONTENT_TOO_LARGE, request);
    }

    @ExceptionHandler(MissingServletRequestPartException.class)
    public ResponseEntity<ErrorResponse> parteFaltante(MissingServletRequestPartException ex, WebRequest request) {
        return build("Falta un campo obligatorio en la solicitud: " + ex.getRequestPartName() + ".",
                HttpStatus.BAD_REQUEST, request);
    }

    /**
     * Un {@code @RequestParam} obligatorio que no vino, como el «codigo» al
     * subir un formato. Caía en el catch-all: 500 «error interno» y una traza
     * ERROR que parecía un fallo del backend, en vez de decir qué faltaba.
     */
    @ExceptionHandler(MissingServletRequestParameterException.class)
    public ResponseEntity<ErrorResponse> parametroFaltante(MissingServletRequestParameterException ex,
                                                           WebRequest request) {
        return build("Falta un campo obligatorio en la solicitud: " + ex.getParameterName() + ".",
                HttpStatus.BAD_REQUEST, request);
    }

    /**
     * El resto de datos obligatorios de la petición que no llegaron (una
     * cabecera, una cookie). El más concreto de arriba gana para los parámetros.
     */
    @ExceptionHandler(ServletRequestBindingException.class)
    public ResponseEntity<ErrorResponse> datoDeLaPeticionFaltante(ServletRequestBindingException ex,
                                                                  WebRequest request) {
        return build("Solicitud inválida. Revise los parámetros o el cuerpo de la petición.",
                HttpStatus.BAD_REQUEST, request);
    }

    /**
     * Una carga multipart que no se pudo leer: sin boundary, cortada a mitad
     * (pasa con datos móviles desde el APK) o mal formada. Es un problema de lo
     * que llegó, no del servidor. {@link MaxUploadSizeExceededException} es una
     * subclase y conserva su propio manejador, más concreto.
     */
    @ExceptionHandler(MultipartException.class)
    public ResponseEntity<ErrorResponse> cargaMalFormada(MultipartException ex, WebRequest request) {
        log.debug("Carga multipart ilegible en {}: {}",
                request.getDescription(false).replace("uri=", ""), ex.getMessage());
        return build("La carga del archivo llegó incompleta o mal formada. Intente subirlo de nuevo.",
                HttpStatus.BAD_REQUEST, request);
    }

    /**
     * El cliente pidió en {@code Accept} un formato que esta ruta no produce.
     * Se responde 406 <b>sin cuerpo</b> a propósito: el cuerpo de error es
     * JSON, que es justamente lo que el cliente dijo no aceptar, y escribirlo
     * volvería a fallar por la misma negociación.
     */
    @ExceptionHandler(HttpMediaTypeNotAcceptableException.class)
    public ResponseEntity<Void> formatoNoAceptable(HttpMediaTypeNotAcceptableException ex) {
        return ResponseEntity.status(HttpStatus.NOT_ACCEPTABLE).build();
    }

    @ExceptionHandler(HttpRequestMethodNotSupportedException.class)
    public ResponseEntity<ErrorResponse> methodNotSupported(HttpRequestMethodNotSupportedException ex,
                                                            WebRequest request) {
        return build("Método HTTP no soportado para esta ruta: " + ex.getMethod(),
                HttpStatus.METHOD_NOT_ALLOWED, request);
    }

    /**
     * Peticiones que el cortafuegos de Spring Security rechaza antes de que
     * exista un controlador: una ruta con caracteres codificados de forma
     * sospechosa, una cabecera con un salto de línea dentro, un nombre de
     * cabecera inválido.
     *
     * <p><b>Salía como 500.</b> Sin este manejador caía en el {@code catch-all}
     * y SICOT respondía «Ocurrió un error interno del servidor» a una petición
     * que estaba mal formada: el código de estado mentía sobre de quién era la
     * culpa, el cliente no tenía nada que corregir porque no se le decía qué
     * pasaba, y cada intento ensuciaba el log con una traza de error de
     * servidor. Se descubrió el 20-11-2026 probando una cabecera
     * {@code X-SICOT-Agente} con un salto de línea.
     *
     * <p>400 y no 403: no es un problema de permisos, es una petición que no se
     * puede interpretar. El mensaje no dice QUÉ parte se rechazó, a propósito:
     * el cortafuegos está para frenar intentos de contrabando de peticiones
     * (inyección de cabeceras, división de respuestas) y detallar cuál de sus
     * reglas saltó le ahorraría trabajo a quien esté buscando el hueco. El
     * detalle queda en el log del servidor, donde lo ve el técnico.
     */
    @ExceptionHandler(RequestRejectedException.class)
    public ResponseEntity<ErrorResponse> peticionRechazadaPorElCortafuegos(RequestRejectedException ex,
                                                                           WebRequest request,
                                                                           HttpServletRequest peticion) {
        log.warn("Petición rechazada por el cortafuegos de seguridad: {}", ex.getMessage());
        // Agrupado, no una fila por petición: esto es sondeo automático y
        // cualquiera lo provoca sin autenticarse. Ver VigilanciaDeSeguridad.
        seguridad.anotar(TipoEventoDeSeguridad.PETICION_MALFORMADA, peticion.getRemoteAddr(), null, null);
        return build("La petición está mal formada y no se pudo procesar: alguna de sus cabeceras o su ruta "
                        + "contiene caracteres que no se admiten.",
                HttpStatus.BAD_REQUEST, request);
    }

    @ExceptionHandler(DataIntegrityViolationException.class)
    public ResponseEntity<ErrorResponse> dataIntegrity(DataIntegrityViolationException ex, WebRequest request) {
        return build("Los datos enviados violan una restricción de integridad (posible duplicado).",
                HttpStatus.CONFLICT, request);
    }

    /**
     * Dos transacciones escribieron sobre la misma fila y la segunda llegó con
     * una versión ya vencida.
     *
     * <p>Es la contraparte imprescindible del bloqueo optimista que introdujo
     * {@code V12__bloqueo_optimista.sql}. Antes de él, este caso no producía
     * ningún error: la segunda escritura simplemente pisaba a la primera y el
     * dato de la primera desaparecía sin dejar rastro. Ahora falla, y este
     * manejador convierte ese fallo en algo que el usuario puede resolver.
     *
     * <p>409 y no 500 porque no es un defecto del backend sino una colisión
     * legítima entre dos usuarios, y la operación se puede repetir con éxito
     * después de recargar. El mensaje dice explícitamente qué hacer: sin eso,
     * un "conflicto" a secas no le indica a nadie que debe volver a abrir el
     * contrato antes de reintentar.
     */
    @ExceptionHandler(OptimisticLockingFailureException.class)
    public ResponseEntity<ErrorResponse> conflictoDeConcurrencia(OptimisticLockingFailureException ex,
                                                                  WebRequest request) {
        log.warn("Conflicto de edición concurrente en {}: {}",
                request.getDescription(false).replace("uri=", ""), ex.getMessage());
        return build("Otra persona modificó este registro mientras usted lo editaba. "
                        + "Recargue la información y vuelva a aplicar sus cambios.",
                HttpStatus.CONFLICT, request);
    }

    @ExceptionHandler(HttpMediaTypeNotSupportedException.class)
    public ResponseEntity<ErrorResponse> tipoDeContenidoNoSoportado(HttpMediaTypeNotSupportedException ex,
                                                                    WebRequest request) {
        return build("Tipo de contenido no soportado para esta ruta: " + ex.getContentType() + ".",
                HttpStatus.UNSUPPORTED_MEDIA_TYPE, request);
    }

    /**
     * Ruta inexistente. Sin este handler, el catch-all de abajo las convertía en
     * 500 y escribía un stack trace completo por cada petición a una URL que no
     * existe — cualquier bot escaneando /wp-login.php llenaba el log de errores.
     * Se registra a nivel debug: una ruta equivocada no es un fallo del servidor.
     */
    @ExceptionHandler({NoResourceFoundException.class, NoHandlerFoundException.class})
    public ResponseEntity<ErrorResponse> rutaNoEncontrada(Exception ex, WebRequest request) {
        log.debug("Ruta no encontrada: {}", request.getDescription(false).replace("uri=", ""));
        return build("La ruta solicitada no existe.", HttpStatus.NOT_FOUND, request);
    }

    /**
     * El servicio de IA local (Ollama) no está disponible.
     *
     * Este handler es la contraparte imprescindible del diseño de OllamaClient:
     * ese cliente falla con una excepción explícita en vez de inventar una
     * respuesta cuando Ollama no responde. Sin este handler el mensaje honesto
     * se perdía en el catch-all y el usuario recibía "Ocurrió un error interno
     * del servidor" — es decir, el sistema dejaba de explicar qué pasó, que es
     * justo lo que ese diseño trataba de evitar.
     *
     * 503 y no 500 porque es una dependencia externa caída, no un defecto del
     * backend: la operación puede volver a intentarse cuando Ollama esté arriba.
     * El mensaje de la excepción sí se propaga al cliente (a diferencia del
     * catch-all) porque lo redacta el propio backend y es accionable.
     */
    @ExceptionHandler(IaNoDisponibleException.class)
    public ResponseEntity<ErrorResponse> iaNoDisponible(IaNoDisponibleException ex, WebRequest request) {
        log.warn("Servicio de IA no disponible en {}: {}",
                request.getDescription(false).replace("uri=", ""), ex.getMessage());
        return build(ex.getMessage(), HttpStatus.SERVICE_UNAVAILABLE, request);
    }

    /**
     * Fallo de entrada/salida al leer o generar un archivo (PDFBox al extraer
     * texto, al escribir un PDF, o al leer los bytes de una subida). No es un
     * error de programación sino una operación de E/S que falló, así que se
     * distingue del 500 genérico y se le da al usuario algo accionable.
     */
    @ExceptionHandler(UncheckedIOException.class)
    public ResponseEntity<ErrorResponse> errorDeEntradaSalida(UncheckedIOException ex, WebRequest request) {
        log.error("Fallo de E/S en {}", request.getDescription(false), ex);
        return build("No se pudo procesar el archivo. Verifique que no esté dañado e intente de nuevo.",
                HttpStatus.SERVICE_UNAVAILABLE, request);
    }

    /**
     * El cliente se fue a mitad de una respuesta asíncrona (cerró el panel del
     * Copiloto, se cortaron los datos del teléfono) o la respuesta asíncrona
     * pasó su tiempo. Caían en el catch-all: «Error interno no controlado»
     * con la traza entera en ERROR por algo que no es un fallo del servidor, y
     * un intento de escribir un cuerpo JSON en una respuesta que ya no se
     * puede usar o que ya mandó sus cabeceras.
     *
     * <p>Solo se anota en debug y no se escribe cuerpo. Si al tiempo agotado
     * todavía no se le mandó nada al cliente, se le dice 503 sin cuerpo, que
     * es lo que Spring respondía por su cuenta antes de pasar por aquí.
     */
    @ExceptionHandler({AsyncRequestNotUsableException.class, AsyncRequestTimeoutException.class})
    public void respuestaAsincronaPerdida(Exception ex, WebRequest request, HttpServletResponse response) {
        log.debug("Respuesta asíncrona sin terminar en {}: {}",
                request.getDescription(false).replace("uri=", ""), ex.toString());
        if (ex instanceof AsyncRequestTimeoutException && !response.isCommitted()) {
            response.setStatus(HttpStatus.SERVICE_UNAVAILABLE.value());
        }
    }

    @ExceptionHandler(Exception.class)
    public ResponseEntity<ErrorResponse> generic(Exception ex, WebRequest request) {
        // No se expone el detalle al cliente (evita filtrar stack traces),
        // pero sí queda en el log del servidor para poder diagnosticar.
        log.error("Error interno no controlado en {}", request.getDescription(false), ex);
        return build("Ocurrió un error interno del servidor.", HttpStatus.INTERNAL_SERVER_ERROR, request);
    }

    private ResponseEntity<ErrorResponse> build(String message, HttpStatus status, WebRequest request) {
        return build(message, status, request, null);
    }

    private ResponseEntity<ErrorResponse> build(String message, HttpStatus status, WebRequest request,
                                                Map<String, String> fieldErrors) {
        ErrorResponse body = ErrorResponse.of(
                status.value(),
                status.getReasonPhrase(),
                message,
                request.getDescription(false).replace("uri=", ""),
                fieldErrors);
        return ResponseEntity.status(status).body(body);
    }
}
