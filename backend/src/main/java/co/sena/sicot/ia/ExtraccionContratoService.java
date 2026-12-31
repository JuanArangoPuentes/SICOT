package co.sena.sicot.ia;

import co.sena.sicot.dto.ia.ExtraccionContratoResponse;
import co.sena.sicot.dto.ia.ExtraccionContratoResponse.ConsultaSecop;
import co.sena.sicot.dto.secop.VerificacionSecopResponse;
import co.sena.sicot.exception.BusinessException;
import co.sena.sicot.service.ArchivoValidator;
import co.sena.sicot.service.DatosAbiertosSecop;
import tools.jackson.core.JacksonException;
import tools.jackson.databind.ObjectMapper;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.math.BigDecimal;
import java.time.Duration;
import java.util.ArrayList;
import java.util.List;
import java.util.Optional;

/**
 * Lee los documentos reales (Acta de Inicio, notificación, formatos, etc.)
 * que carga Gestión al asignar un contrato y propone los campos del
 * formulario de creación de contrato. No inventa el proceso institucional:
 * solo extrae texto ya presente en los documentos cargados. Puede recibir
 * varios archivos a la vez (el correo real de asignación trae más de uno);
 * se extrae cada uno por separado y se combinan los resultados.
 *
 * <p>Primero se reconoce qué es cada archivo ({@link ReconocedorDeDocumento}).
 * Solo el acta, el contrato, la designación y la notificación proponen datos, y
 * si dos traen el mismo gana el de más autoridad; de los demás sale como mucho
 * el número. Lo que falte se le pide al SECOP II y, si aún falta algo que él
 * pueda dar, al modelo. Un acta o una designación normales no llegan a él.
 */
@Service
public class ExtraccionContratoService {

    private static final Logger log = LoggerFactory.getLogger(ExtraccionContratoService.class);

    private static final int MAX_ARCHIVOS = 6;

    private final ExtraccionDeTexto extraccionDeTexto;
    private final ReconocedorDeDocumento reconocedor;
    private final OllamaClient ollamaClient;
    private final ObjectMapper objectMapper;
    private final ArchivoValidator archivoValidator;

    /**
     * Techo de tiempo para la petición COMPLETA, no para cada llamada.
     *
     * {@code sicot.ia.timeout-seconds} acota una sola llamada a Ollama, pero
     * aquí se hacen hasta {@value #MAX_ARCHIVOS} en serie: con el valor por
     * defecto de entonces (900 s) una única petición podía retener un hilo de Tomcat hasta
     * 90 minutos. Con unas pocas simultáneas se agota el pool de hilos y deja
     * de responder toda la API, no solo la extracción.
     *
     * En hardware sin GPU una extracción real ronda los 35-40 s por archivo
     * (≈4 min para los 6), así que este presupuesto no estorba el uso normal:
     * solo corta el caso patológico.
     */
    @Value("${sicot.ia.presupuesto-extraccion-seconds:900}")
    private long presupuestoSegundos;

    /**
     * Lo más que puede ocupar el modelo en una extracción, sumando todas sus
     * llamadas ({@code sicot.ia.extraccion.tope-segundos}).
     *
     * <p>El presupuesto de arriba protege los hilos de Tomcat; este, la
     * respuesta. La extracción no manda nada hasta terminar y el túnel de
     * Cloudflare corta a los 100 s una petición callada: con 240 s por llamada,
     * Gestión recibía un 524 y perdía también lo que el código ya había leído
     * del documento. 60 s y no más porque antes se consulta el SECOP
     * (dos consultas de hasta 10 s). Lo que el modelo no alcance se queda sin
     * proponer y la persona lo diligencia, como cuando el modelo no responde.
     *
     * <p>Con valor inicial, y no solo el de {@code @Value}, porque las pruebas
     * construyen el servicio a mano.
     */
    @Value("${sicot.ia.extraccion.tope-segundos:60}")
    private long topeDelModeloSegundos = 60;

    private final ExtraccionDeterminista extraccionDeterminista;

    /** Tipos del formulario de Gestión. Lo que el modelo proponga fuera de ellos se descarta. */
    static final List<String> TIPOS = List.of("Suministro de Bienes", "Compraventa", "Servicios", "Obras",
            "Arrendamiento");

    private final DatosAbiertosSecop datosAbiertos;

    public ExtraccionContratoService(ExtraccionDeTexto extraccionDeTexto, ReconocedorDeDocumento reconocedor,
                                      OllamaClient ollamaClient, ObjectMapper objectMapper,
                                      ArchivoValidator archivoValidator,
                                      ExtraccionDeterminista extraccionDeterminista,
                                      DatosAbiertosSecop datosAbiertos) {
        this.extraccionDeTexto = extraccionDeTexto;
        this.reconocedor = reconocedor;
        this.ollamaClient = ollamaClient;
        this.objectMapper = objectMapper;
        this.archivoValidator = archivoValidator;
        this.extraccionDeterminista = extraccionDeterminista;
        this.datosAbiertos = datosAbiertos;
    }

    public ExtraccionContratoResponse extraer(List<MultipartFile> archivos) {
        List<MultipartFile> validos = archivos == null ? List.of() : archivos.stream().filter(a -> a != null && !a.isEmpty()).toList();
        if (validos.isEmpty()) {
            throw new BusinessException("Debe cargar al menos un archivo para analizar.");
        }
        if (validos.size() > MAX_ARCHIVOS) {
            throw new BusinessException("Cargue como máximo " + MAX_ARCHIVOS + " documentos a la vez.");
        }

        // Cada archivo pasa por la MISMA validación que usan DocumentoService y
        // FormatoDocumentalService: tamaño máximo y tipo real por bytes mágicos
        // (no por la extensión ni por el Content-Type que manda el cliente).
        // Antes no había ninguna: seis archivos de 500 MB, o un ejecutable
        // renombrado a .pdf, llegaban a memoria y a PDFBox sin que nadie lo
        // comprobara. Si un archivo no supera la validación se rechaza la
        // petición completa con un 400 claro, en vez de analizar unos e
        // ignorar otros en silencio.
        for (MultipartFile archivo : validos) {
            try {
                archivoValidator.validarTamanio(archivo);
                archivoValidator.tipoDeArchivo(archivo);
            } catch (BusinessException e) {
                // Con varios archivos, hay que decir cuál de ellos es.
                throw new BusinessException("«" + archivo.getOriginalFilename() + "»: " + e.getMessage());
            }
        }

        long limite = System.nanoTime() + Duration.ofSeconds(presupuestoSegundos).toNanos();

        // PRIMERO, sin modelo: el texto, qué documento es y lo que se lee con
        // expresiones regulares de TODOS los archivos. Cuesta milisegundos, y
        // permite decidir después si de verdad hace falta el modelo. Hasta el
        // 18-10-2026 se llamaba al modelo archivo por archivo: con el lote real
        // del correo de asignación (designación, notificación, un GCCON-F-031 en
        // blanco y el manual GCCON-M-002) eran dos llamadas de 2 a 4 minutos
        // sobre el formato en blanco y el índice del manual, que no aportaban nada.
        List<Leido> archivosLeidos = validos.stream().map(this::leer).toList();
        List<ExtraccionContratoResponse.DocumentoLeido> documentos =
                archivosLeidos.stream().map(Leido::comoDocumento).toList();
        List<Leido> leidos = new ArrayList<>(archivosLeidos.stream().filter(l -> l.lectura().leida()).toList());
        exigirUnSoloContrato(leidos);
        // El orden de los tipos es el de su autoridad: el acta antes que la
        // designación. El orden en que la persona eligió los archivos no dice
        // cuál de los dos tiene la razón.
        leidos.sort(java.util.Comparator.comparing(l -> l.reconocido().tipo()));

        ExtraccionContratoResponse resultado = ExtraccionContratoResponse.soloNumero(null);
        for (Leido leido : leidos) {
            resultado = combinar(resultado, leido.deterministica());
        }
        // SEGUNDO, el SECOP: con el número responde en menos de un segundo lo
        // que al modelo le tomaba hasta un minuto, y es la fuente oficial. Hasta
        // el 31-12-2026 iba al final y el tipo que quedaba era el que había
        // adivinado el modelo.
        resultado = completarDesdeSecop(resultado);
        // TERCERO, el modelo: solo para el objeto y el tipo, solo mientras
        // falten, y solo sobre los documentos del contrato.
        long finDelTopeDelModelo = System.nanoTime() + Duration.ofSeconds(topeDelModeloSegundos).toNanos();
        int procesados = 0;
        for (Leido leido : leidos) {
            boolean faltaAlgo = resultado.objeto() == null
                    || (resultado.tipoContrato() == null && ExtraccionDeterminista.tipoPorObjeto(resultado.objeto()) == null);
            if (!faltaAlgo || !leido.reconocido().tipo().proponeDatos()) {
                break; // van por autoridad: los que no proponen datos están al final
            }
            // Se comprueba ANTES de cada archivo, no después: si ya se agotó el
            // presupuesto, no se empieza otra llamada. Se devuelve lo extraído
            // hasta aquí en vez de fallar — es información real y útil.
            if (procesados > 0 && System.nanoTime() > limite) {
                log.warn("Presupuesto de {} s agotado tras {} de {} archivos; los restantes no pasaron por el modelo.",
                        presupuestoSegundos, procesados, leidos.size());
                break;
            }
            resultado = combinar(resultado, conElModelo(leido, finDelTopeDelModelo));
            procesados++;
        }
        if (resultado.tipoContrato() == null && resultado.objeto() != null) {
            resultado = resultado.conTipo(ExtraccionDeterminista.tipoPorObjeto(resultado.objeto()));
        }
        // Que ningún archivo se haya podido leer no es un error: la respuesta
        // dice por qué, uno por uno, y la persona decide si elige otro o escribe
        // los datos a mano. Hasta el 31-12-2026 solo se avisaba cuando fallaban
        // todos; un acta escaneada junto a la designación se omitía en silencio.
        return resultado.conDocumentos(documentos);
    }

    /**
     * Los datos que publica el SECOP II de un contrato, para quien solo tiene
     * su número: el acta es una foto o todavía no ha llegado.
     */
    public ExtraccionContratoResponse datosDelSecop(String numero) {
        String limpio = numero == null ? "" : numero.strip().toUpperCase(java.util.Locale.ROOT);
        if (!DatosAbiertosSecop.esNumeroDeContratoValido(limpio)) {
            throw new BusinessException("Escriba el número completo, como aparece en el SECOP II: "
                    + "CO1.PCCNTR. seguido de los dígitos.");
        }
        return completarDesdeSecop(ExtraccionContratoResponse.soloNumero(limpio));
    }

    /**
     * Lo que el documento no trajo y el SECOP II publica del mismo contrato.
     *
     * <p>El acto de designación —el documento con que entra un contrato según
     * el proceso real— trae el número, el contratista, el objeto y el enlace,
     * pero no el valor, el plazo ni las fechas. Con el número basta para
     * pedirle el resto a los datos abiertos, sin modelo y en menos de un
     * segundo. Lo leído del documento siempre gana; de aquí solo se llenan
     * huecos, y se anota cuáles para que el formulario diga de dónde salió cada
     * dato. Si el documento dice una cosa y el SECOP otra, se devuelven las dos.
     *
     * <p>No se toma la fecha de inicio: el SECOP publica la de firma, que es
     * otra (en el Lote 4, el 13 de octubre frente al 14 del acta).
     */
    ExtraccionContratoResponse completarDesdeSecop(ExtraccionContratoResponse r) {
        if (!DatosAbiertosSecop.esNumeroDeContratoValido(r.idContrato())) {
            return r.conConsultaSecop(ConsultaSecop.SIN_NUMERO);
        }
        Optional<VerificacionSecopResponse.Ficha> encontrada;
        try {
            encontrada = datosAbiertos.contrato(r.idContrato());
        } catch (DatosAbiertosSecop.NoDisponible e) {
            log.info("No se completó '{}' desde el SECOP: {}", r.idContrato(), e.getMessage());
            return r.conConsultaSecop(ConsultaSecop.SIN_CONEXION);
        }
        if (encontrada.isEmpty()) {
            return r.conConsultaSecop(ConsultaSecop.NO_PUBLICADO);
        }
        VerificacionSecopResponse.Ficha f = encontrada.get();
        List<String> completados = new ArrayList<>(r.completadoDesdeSecop());
        // El teléfono que pide el paso 5 de la hoja de Alex no está en ningún
        // documento del contrato: está en el registro de proveedores. Una
        // consulta aparte, que si falla no se lleva lo demás.
        VerificacionSecopResponse.Proveedor contacto = null;
        try {
            contacto = datosAbiertos.proveedor(r.nit() != null ? r.nit() : f.documentoProveedor()).orElse(null);
        } catch (DatosAbiertosSecop.NoDisponible e) {
            log.info("No se consultó el registro de proveedores para '{}': {}", r.idContrato(), e.getMessage());
        }
        // El tipo que publica el SECOP manda sobre el que se deduce del objeto:
        // «COMPRA DE TÓNER…» no trae ninguna palabra de la lista, y hasta el
        // 18-10-2026 se esperaba al modelo de 2 a 4 minutos para un dato que el
        // SECOP ya daba.
        String tipoSecop = tipoDelSecop(f.tipoContrato());
        List<ExtraccionContratoResponse.Diferencia> diferencias = diferencias(r, f, tipoSecop);
        if (tipoSecop == null) {
            tipoSecop = ExtraccionDeterminista.tipoPorObjeto(f.objeto());
        }
        ExtraccionContratoResponse completo = new ExtraccionContratoResponse(
                r.idContrato(),
                hueco(r.objeto(), f.objeto(), "objeto", completados),
                hueco(r.proveedor(), f.proveedor(), "proveedor", completados),
                hueco(r.nit(), f.documentoProveedor(), "nit", completados),
                hueco(r.representanteLegal(), f.representanteLegal(), "representanteLegal", completados),
                hueco(r.valor(), f.valor() == null ? null : f.valor().toPlainString(), "valor", completados),
                r.vigenciaInicio(),
                hueco(r.vigenciaFin(), f.fechaFin() == null ? null : f.fechaFin().toString(), "vigenciaFin",
                        completados),
                r.lugarEjecucion(),
                r.registroPresupuestal(),
                hueco(r.tipoContrato(), tipoSecop, "tipoContrato", completados),
                hueco(r.enlaceSecop(), f.enlaceProceso(), "enlaceSecop", completados),
                hueco(r.supervisorDesignado(), f.supervisor(), "supervisorDesignado", completados),
                r.apoyoSupervision(),
                r.fechaDesignacion(),
                hueco(r.correoContratista(), contacto == null ? null : contacto.correo(), "correoContratista",
                        completados),
                hueco(r.telefonoContratista(), contacto == null ? null : contacto.telefono(),
                        "telefonoContratista", completados),
                r.plazo(),
                r.fechaAprobacionGarantias(),
                r.fechaRegistroPresupuestal(),
                completados,
                r.documentos(),
                diferencias,
                ConsultaSecop.CONSULTADO);
        if (!completados.isEmpty()) {
            log.info("'{}': completados desde los datos abiertos del SECOP: {}", r.idContrato(), completados);
        }
        return completo;
    }

    /**
     * Lo que el documento y el SECOP dicen distinto, en los datos que se pueden
     * comparar sin interpretar: el valor, el NIT, la fecha de terminación y el
     * tipo. El objeto y los nombres se escriben de tantas formas que casi todo
     * sería una diferencia falsa.
     */
    private static List<ExtraccionContratoResponse.Diferencia> diferencias(ExtraccionContratoResponse r,
                                                                           VerificacionSecopResponse.Ficha f,
                                                                           String tipoSecop) {
        List<ExtraccionContratoResponse.Diferencia> lista = new ArrayList<>();
        // Menos de un peso son los centavos, que del documento no se toman.
        if (r.valor() != null && f.valor() != null
                && f.valor().subtract(new BigDecimal(r.valor())).abs().compareTo(BigDecimal.ONE) >= 0) {
            lista.add(new ExtraccionContratoResponse.Diferencia("valor", r.valor(), f.valor().toPlainString()));
        }
        String nitLeido = DatosAbiertosSecop.nitSinVerificacion(r.nit());
        String nitSecop = DatosAbiertosSecop.nitSinVerificacion(f.documentoProveedor());
        // «startsWith»: el dígito de verificación a veces va pegado, sin guion.
        if (nitLeido != null && nitSecop != null && !nitLeido.startsWith(nitSecop) && !nitSecop.startsWith(nitLeido)) {
            lista.add(new ExtraccionContratoResponse.Diferencia("nit", r.nit(), f.documentoProveedor()));
        }
        if (r.vigenciaFin() != null && f.fechaFin() != null && !r.vigenciaFin().equals(f.fechaFin().toString())) {
            lista.add(new ExtraccionContratoResponse.Diferencia("vigenciaFin", r.vigenciaFin(),
                    f.fechaFin().toString()));
        }
        if (r.tipoContrato() != null && tipoSecop != null && !r.tipoContrato().equals(tipoSecop)) {
            lista.add(new ExtraccionContratoResponse.Diferencia("tipoContrato", r.tipoContrato(), tipoSecop));
        }
        return lista;
    }

    /** El {@code tipo_de_contrato} del SECOP II con los nombres del formulario de Gestión ({@link #TIPOS}). */
    static String tipoDelSecop(String tipo) {
        if (tipo == null || tipo.isBlank()) {
            return null;
        }
        String t = soloLetrasYDigitos(tipo);
        if (t.startsWith("suministro")) {
            return "Suministro de Bienes";
        }
        if (t.startsWith("compraventa")) {
            return "Compraventa";
        }
        if (t.contains("prestacion de servicios") || t.equals("servicios")) {
            return "Servicios";
        }
        if (t.startsWith("obra")) {
            return "Obras";
        }
        if (t.startsWith("arrendamiento")) {
            return "Arrendamiento";
        }
        return null;
    }

    private static String hueco(String delDocumento, String delSecop, String campo, List<String> completados) {
        if (delDocumento != null && !delDocumento.isBlank()) {
            return delDocumento;
        }
        if (delSecop == null || delSecop.isBlank()) {
            return delDocumento;
        }
        completados.add(campo);
        return delSecop;
    }

    /**
     * Un archivo recibido: su texto, qué documento es y lo que el código sacó de
     * él sin modelo ({@code null} si no se pudo leer).
     */
    private record Leido(String nombre, ExtraccionDeTexto.Lectura lectura, ReconocedorDeDocumento.Reconocido reconocido,
                         ExtraccionContratoResponse deterministica) {

        ExtraccionContratoResponse.DocumentoLeido comoDocumento() {
            boolean aporta = reconocido.tipo().proponeDatos() && deterministica != null && traeAlgo(deterministica);
            String motivo = lectura.motivo();
            if (lectura.leida() && reconocido.tipo().proponeDatos() && !aporta) {
                motivo = "está en blanco";
            }
            return new ExtraccionContratoResponse.DocumentoLeido(nombre, reconocido.tipo(), reconocido.codigo(),
                    reconocido.version(), lectura.leida(), motivo, aporta);
        }

        private static boolean traeAlgo(ExtraccionContratoResponse r) {
            return java.util.stream.Stream.of(r.idContrato(), r.objeto(), r.proveedor(), r.nit(),
                    r.representanteLegal(), r.valor(), r.vigenciaInicio(), r.vigenciaFin(),
                    r.registroPresupuestal(), r.supervisorDesignado()).anyMatch(java.util.Objects::nonNull);
        }
    }

    /**
     * Documentos de contratos distintos no se mezclan en una propuesta: con la
     * notificación de un contrato y el acta de otro salía el número del primero
     * con el contratista, el NIT y el supervisor del segundo, sin aviso.
     */
    private static void exigirUnSoloContrato(List<Leido> leidos) {
        java.util.Map<String, String> archivoPorNumero = new java.util.LinkedHashMap<>();
        for (Leido l : leidos) {
            if (l.deterministica().idContrato() != null) {
                archivoPorNumero.putIfAbsent(l.deterministica().idContrato(), l.nombre());
            }
        }
        if (archivoPorNumero.size() > 1) {
            throw new BusinessException("Los documentos son de contratos distintos: "
                    + archivoPorNumero.entrySet().stream()
                            .map(e -> "«" + e.getValue() + "» es del " + e.getKey())
                            .collect(java.util.stream.Collectors.joining(" y "))
                    + ". Cargue solo los documentos de un contrato.");
        }
    }

    private Leido leer(MultipartFile archivo) {
        ExtraccionDeTexto.Lectura lectura = extraccionDeTexto.leer(archivo);
        if (!lectura.leida()) {
            return new Leido(archivo.getOriginalFilename(), lectura, new ReconocedorDeDocumento.Reconocido(
                    ReconocedorDeDocumento.Tipo.NO_RECONOCIDO, null, null), null);
        }
        ReconocedorDeDocumento.Reconocido reconocido = reconocedor.reconocer(lectura.texto());
        // PRIMERO lo que no necesita modelo. Número de contrato, NIT, valor,
        // fechas y registro presupuestal tienen forma fija en un contrato
        // estatal colombiano: sacarlos con expresiones regulares cuesta menos de
        // un milisegundo y no se equivoca. La medición del 14 de septiembre de
        // 2026 mostró que era justo donde fallaban los modelos —el de 3B no
        // encontró el valor del contrato, el de 7B pegó la cédula al nombre del
        // representante— y que cada intento costaba más de dos minutos de CPU.
        // Ver ExtraccionDeterminista para las cifras completas.
        ExtraccionContratoResponse extraido = extraccionDeterminista.extraer(lectura.texto());
        if (!reconocido.tipo().proponeDatos()) {
            // De una factura o una nota de entrada el resto son datos de otra
            // cosa: el precio de un renglón, la fecha de la factura.
            extraido = ExtraccionContratoResponse.soloNumero(
                    reconocido.tipo().suNumeroEsElDelContrato() ? extraido.idContrato() : null);
        }
        return new Leido(archivo.getOriginalFilename(), lectura, reconocido, extraido);
    }

    /**
     * Lo que el modelo aporta de un archivo (el objeto y el tipo), combinado
     * con lo que ya se leyó de él sin modelo.
     */
    private ExtraccionContratoResponse conElModelo(Leido leido, long finDelTopeDelModelo) {
        String nombreOriginal = leido.nombre();
        String texto = leido.lectura().texto();
        ExtraccionContratoResponse deterministica = leido.deterministica();
        // Los documentos reales con datos de contrato (Acta de Inicio, notificación) rara
        // vez superan 3000 caracteres. Los manuales/formatos en blanco son mucho más largos
        // pero no aportan datos — igual se recortan para no gastar minutos de CPU en ellos.
        String textoRecortado = texto.length() > 6000 ? texto.substring(0, 6000) : texto;

        // Si el documento rotulaba el objeto y el tipo, ya no queda nada que
        // preguntarle al modelo: la extracción termina en milisegundos en vez
        // de minutos, que en un equipo sin GPU es la diferencia entre usarla o
        // no (ver feedback de ADR-008: bastar con una IA pequeña).
        // Si el objeto trae las palabras que dicen el tipo («…contratar el
        // suministro de…»), tampoco hace falta el modelo: llamarlo solo para
        // proponer un valor de una lista desplegable costaba de uno a cuatro
        // minutos, y el 24-09-2026 una notificación real se cortó por tiempo
        // esperando justo eso. El tipo deducido NO se fija aquí sino al final
        // de extraer(), después de combinar: así un rótulo explícito en otro
        // archivo gana siempre a una deducción de este.
        boolean tipoDeducible = deterministica.objeto() != null
                && ExtraccionDeterminista.tipoPorObjeto(deterministica.objeto()) != null;
        if (extraccionDeterminista.estaCompleta(deterministica)
                || (deterministica.objeto() != null && tipoDeducible)) {
            log.info("'{}': todos los campos salieron del documento sin usar el modelo.", nombreOriginal);
            return deterministica;
        }

        String prompt = """
                Eres un asistente que extrae datos de documentos de contratación pública colombiana (SENA).
                Del siguiente texto, extrae ÚNICAMENTE los datos que aparezcan explícitamente. Si un dato no
                aparece, usa null — NUNCA inventes un valor. Este documento puede ser un manual, un formato
                en blanco o una plantilla sin diligenciar (en ese caso casi todos los campos serán null; eso
                es correcto, no inventes datos para llenarlos).

                Responde solo con un objeto JSON con exactamente estas dos claves:
                objeto (el objeto contractual copiado LITERALMENTE del documento, sin cambiar ninguna palabra),
                tipoContrato (una de: "Suministro de Bienes", "Compraventa", "Servicios", "Obras",
                "Arrendamiento" — la que mejor describa el objeto; si no es clara, usa null).

                No incluyas ninguna otra clave. Los demás datos del contrato —número, NIT, valor, fechas,
                registro presupuestal— ya se extrajeron por otro medio y no se te están pidiendo.

                %s

                %s
                """.formatted(EntradaNoConfiable.INSTRUCCION,
                        EntradaNoConfiable.bloque("TEXTO DEL DOCUMENTO", textoRecortado));

        log.info("Extrayendo datos de '{}' ({} caracteres, {} enviados) con Ollama...",
                nombreOriginal, texto.length(), textoRecortado.length());
        Duration queda = Duration.ofNanos(finDelTopeDelModelo - System.nanoTime());
        if (queda.isNegative() || queda.isZero()) {
            // Ya se gastó el tope en otro archivo: lo leído sin modelo se
            // devuelve igual, como cuando el modelo no responde.
            log.warn("Sin tiempo para el modelo en '{}' (tope de {} s); se devuelve lo leído del documento.",
                    nombreOriginal, topeDelModeloSegundos);
            return deterministica;
        }
        long inicio = System.currentTimeMillis();
        String respuestaCruda;
        try {
            respuestaCruda = ollamaClient.generarConTope(prompt, true, queda);
        } catch (IaNoDisponibleException | co.sena.sicot.exception.DemasiadasSolicitudesException e) {
            // Lo que el código ya leyó del documento no depende del modelo: si
            // el modelo no responde, se devuelve eso en vez de perderlo todo.
            // Antes un corte por tiempo tiraba el número, el valor y las fechas
            // que ya estaban leídos, y Gestión recibía un 503.
            log.warn("El modelo no respondió para '{}'; se devuelve lo leído del documento: {}",
                    nombreOriginal, e.getMessage());
            return deterministica;
        }
        log.info("Extracción de '{}' completada en {} ms", nombreOriginal, System.currentTimeMillis() - inicio);
        if (respuestaCruda == null || respuestaCruda.isBlank()) {
            return deterministica;
        }
        ExtraccionContratoResponse delModelo;
        try {
            delModelo = objectMapper.readValue(respuestaCruda, ExtraccionContratoResponse.class);
        } catch (JacksonException e) {
            // JacksonException y no IOException: en Jackson 3 los errores de lectura
            // ya no son IOException. Quitar este catch en vez de cambiarlo convertiría
            // una respuesta rara del modelo en un error 500 (ADR-014).
            // Solo un prefijo corto: la respuesta cruda puede reflejar texto del
            // PDF (incluido un intento de inyección) y no tiene por qué quedar
            // completa en el log del servidor.
            String muestra = respuestaCruda.length() > 300 ? respuestaCruda.substring(0, 300) + "…" : respuestaCruda;
            log.warn("Respuesta de Ollama para '{}' no es el JSON esperado: {}", nombreOriginal, muestra);
            // Un documento con formato inesperado no debe tumbar el análisis de
            // los demás: se devuelve lo que sacó el extractor determinista.
            return deterministica;
        }
        // Lo que devuelve el modelo se revisa antes de usarlo. El objeto tiene
        // que estar escrito en el documento: si el modelo lo reescribió, se
        // descarta y la persona lo copia. El tipo tiene que ser una de las
        // opciones del formulario.
        String objeto = delModelo.objeto();
        if (objeto != null && !apareceEnElTexto(objeto, texto)) {
            log.warn("El objeto que propuso el modelo para '{}' no está escrito en el documento; se descarta.",
                    nombreOriginal);
            objeto = null;
        }
        // List.of(...).contains(null) lanza NullPointerException: se comprueba antes.
        String tipo = delModelo.tipoContrato() != null && TIPOS.contains(delModelo.tipoContrato())
                ? delModelo.tipoContrato() : null;
        // El determinista manda: si sacó un campo, ese valor gana.
        return combinar(deterministica, new ExtraccionContratoResponse(null, objeto, null, null, null, null,
                null, null, null, null, tipo));
    }

    /**
     * ¿El texto propuesto está escrito en el documento? Se compara sin tildes,
     * mayúsculas, puntuación ni saltos de línea, para no descartar una copia
     * fiel por un espacio de más. Un cambio de palabra («CONTRAER» por
     * «CONTRATAR») sí la descarta.
     */
    static boolean apareceEnElTexto(String propuesto, String texto) {
        String p = soloLetrasYDigitos(propuesto);
        return !p.isBlank() && soloLetrasYDigitos(texto).contains(p);
    }

    private static String soloLetrasYDigitos(String s) {
        String sinTildes = java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFD).replaceAll("\\p{M}", "");
        return sinTildes.toLowerCase(java.util.Locale.ROOT).replaceAll("[^a-z0-9]+", " ").trim();
    }

    private ExtraccionContratoResponse combinar(ExtraccionContratoResponse base, ExtraccionContratoResponse nuevo) {
        return new ExtraccionContratoResponse(
                primero(base.idContrato(), nuevo.idContrato()),
                primero(base.objeto(), nuevo.objeto()),
                primero(base.proveedor(), nuevo.proveedor()),
                primero(base.nit(), nuevo.nit()),
                primero(base.representanteLegal(), nuevo.representanteLegal()),
                primero(base.valor(), nuevo.valor()),
                primero(base.vigenciaInicio(), nuevo.vigenciaInicio()),
                primero(base.vigenciaFin(), nuevo.vigenciaFin()),
                primero(base.lugarEjecucion(), nuevo.lugarEjecucion()),
                primero(base.registroPresupuestal(), nuevo.registroPresupuestal()),
                primero(base.tipoContrato(), nuevo.tipoContrato()),
                primero(base.enlaceSecop(), nuevo.enlaceSecop()),
                primero(base.supervisorDesignado(), nuevo.supervisorDesignado()),
                primero(base.apoyoSupervision(), nuevo.apoyoSupervision()),
                primero(base.fechaDesignacion(), nuevo.fechaDesignacion()),
                primero(base.correoContratista(), nuevo.correoContratista()),
                primero(base.telefonoContratista(), nuevo.telefonoContratista()),
                primero(base.plazo(), nuevo.plazo()),
                primero(base.fechaAprobacionGarantias(), nuevo.fechaAprobacionGarantias()),
                primero(base.fechaRegistroPresupuestal(), nuevo.fechaRegistroPresupuestal()),
                base.completadoDesdeSecop(),
                base.documentos(),
                base.diferenciasConSecop(),
                base.consultaSecop());
    }

    private String primero(String existente, String candidato) {
        return existente != null && !existente.isBlank() ? existente : candidato;
    }
}
