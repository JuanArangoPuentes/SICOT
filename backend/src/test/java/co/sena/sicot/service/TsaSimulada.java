package co.sena.sicot.service;

import org.bouncycastle.asn1.ASN1ObjectIdentifier;
import org.bouncycastle.asn1.oiw.OIWObjectIdentifiers;
import org.bouncycastle.asn1.x500.X500Name;
import org.bouncycastle.asn1.x509.AlgorithmIdentifier;
import org.bouncycastle.asn1.x509.ExtendedKeyUsage;
import org.bouncycastle.asn1.x509.Extension;
import org.bouncycastle.asn1.x509.KeyPurposeId;
import org.bouncycastle.cert.X509CertificateHolder;
import org.bouncycastle.cert.jcajce.JcaCertStore;
import org.bouncycastle.cert.jcajce.JcaX509CertificateConverter;
import org.bouncycastle.cert.jcajce.JcaX509v3CertificateBuilder;
import org.bouncycastle.cms.jcajce.JcaSimpleSignerInfoGeneratorBuilder;
import org.bouncycastle.openssl.jcajce.JcaPEMWriter;
import org.bouncycastle.operator.jcajce.JcaContentSignerBuilder;
import org.bouncycastle.operator.jcajce.JcaDigestCalculatorProviderBuilder;
import org.bouncycastle.tsp.TSPAlgorithms;
import org.bouncycastle.tsp.TSPException;
import org.bouncycastle.tsp.TimeStampRequest;
import org.bouncycastle.tsp.TimeStampRequestGenerator;
import org.bouncycastle.tsp.TimeStampResponseGenerator;
import org.bouncycastle.tsp.TimeStampTokenGenerator;

import java.io.IOException;
import java.io.StringWriter;
import java.math.BigInteger;
import java.net.URI;
import java.security.KeyPair;
import java.time.Duration;
import java.time.Instant;
import java.time.temporal.ChronoUnit;
import java.util.Date;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.concurrent.atomic.AtomicLong;

/**
 * Autoridad de sellado de tiempo de mentira, en memoria: responde peticiones
 * RFC 3161 de verdad, firmadas con un certificado de sellado generado en la
 * prueba. Ninguna prueba sale a la red.
 */
public final class TsaSimulada implements ClienteTsa {

    public enum Modo {
        /** Sella lo que se le pide. */
        RESPONDE,
        /** No responde: como un freeTSA caído o lento. */
        CAIDA,
        /** Responde, pero rechazando la petición. */
        RECHAZA,
        /** Responde con un sello de OTRO resumen (una autoridad rota o un intermediario). */
        OTRO_RESUMEN
    }

    private final KeyPair claves = ClavesDePrueba.ec();
    private final X509CertificateHolder certificado;
    private final AtomicLong serie = new AtomicLong(1);
    private final AtomicInteger peticiones = new AtomicInteger();
    private volatile Modo modo = Modo.RESPONDE;

    public TsaSimulada() {
        this(Instant.now().minus(1, ChronoUnit.DAYS), Instant.now().plus(365, ChronoUnit.DAYS));
    }

    public TsaSimulada(Instant desde, Instant hasta) {
        try {
            X500Name nombre = new X500Name("CN=TSA de prueba de SICOT");
            var constructor = new JcaX509v3CertificateBuilder(nombre, BigInteger.valueOf(System.nanoTime()),
                    Date.from(desde), Date.from(hasta), nombre, claves.getPublic());
            constructor.addExtension(Extension.extendedKeyUsage, true,
                    new ExtendedKeyUsage(KeyPurposeId.id_kp_timeStamping));
            certificado = constructor.build(new JcaContentSignerBuilder("SHA256withECDSA").build(claves.getPrivate()));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    public void modo(Modo modo) {
        this.modo = modo;
    }

    public int peticiones() {
        return peticiones.get();
    }

    public String certificadoPem() {
        StringWriter salida = new StringWriter();
        try (JcaPEMWriter escritor = new JcaPEMWriter(salida)) {
            escritor.writeObject(new JcaX509CertificateConverter().getCertificate(certificado));
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
        return salida.toString();
    }

    @Override
    public byte[] enviar(URI autoridad, byte[] peticion, Duration tiempoDeEspera) throws IOException {
        peticiones.incrementAndGet();
        if (modo == Modo.CAIDA) {
            throw new IOException("La autoridad de sellado no respondió en " + tiempoDeEspera.toMillis() + " ms.");
        }
        try {
            TimeStampRequest recibida = new TimeStampRequest(peticion);
            var firmante = new JcaSimpleSignerInfoGeneratorBuilder()
                    .setProvider(FirmaCriptograficaService.BC)
                    .build("SHA256withECDSA", claves.getPrivate(),
                            new JcaX509CertificateConverter().getCertificate(certificado));
            var generador = new TimeStampTokenGenerator(firmante,
                    new JcaDigestCalculatorProviderBuilder().build()
                            .get(new AlgorithmIdentifier(OIWObjectIdentifiers.idSHA1)),
                    new ASN1ObjectIdentifier("1.3.6.1.4.1.99999.1"));
            generador.addCertificates(new JcaCertStore(List.of(certificado)));
            var respuestas = new TimeStampResponseGenerator(generador, TSPAlgorithms.ALLOWED);
            if (modo == Modo.RECHAZA) {
                return respuestas.generateRejectedResponse(new TSPException("Petición rechazada por la prueba."))
                        .getEncoded();
            }
            TimeStampRequest aSellar = recibida;
            if (modo == Modo.OTRO_RESUMEN) {
                TimeStampRequestGenerator otra = new TimeStampRequestGenerator();
                otra.setCertReq(true);
                aSellar = otra.generate(TSPAlgorithms.SHA256, new byte[32], recibida.getNonce());
            }
            return respuestas.generate(aSellar, BigInteger.valueOf(serie.getAndIncrement()), new Date()).getEncoded();
        } catch (Exception e) {
            throw new IOException("La autoridad simulada falló: " + e.getMessage(), e);
        }
    }
}
