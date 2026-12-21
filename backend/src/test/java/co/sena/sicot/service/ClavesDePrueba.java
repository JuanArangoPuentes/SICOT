package co.sena.sicot.service;

import org.bouncycastle.openssl.jcajce.JcaPEMWriter;
import org.bouncycastle.openssl.jcajce.JcaPKCS8Generator;
import org.bouncycastle.openssl.jcajce.JceOpenSSLPKCS8EncryptorBuilder;
import org.bouncycastle.asn1.pkcs.PKCSObjectIdentifiers;

import java.io.IOException;
import java.io.StringWriter;
import java.security.GeneralSecurityException;
import java.security.KeyPair;
import java.security.KeyPairGenerator;
import java.security.spec.ECGenParameterSpec;

/**
 * Claves generadas en cada ejecución de las pruebas: ninguna clave privada de
 * prueba vive en el repositorio, ni siquiera una de mentira.
 */
public final class ClavesDePrueba {

    private ClavesDePrueba() {
    }

    public static KeyPair ec() {
        try {
            KeyPairGenerator generador = KeyPairGenerator.getInstance("EC");
            generador.initialize(new ECGenParameterSpec("secp256r1"));
            return generador.generateKeyPair();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    public static KeyPair rsa(int bits) {
        try {
            KeyPairGenerator generador = KeyPairGenerator.getInstance("RSA");
            generador.initialize(bits);
            return generador.generateKeyPair();
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    /** PKCS#8 sin cifrar en PEM: lo que produce {@code openssl pkcs8 -topk8 -nocrypt}. */
    public static String pkcs8Pem(KeyPair par) {
        try {
            return escribir(new JcaPKCS8Generator(par.getPrivate(), null).generate());
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
    }

    /** El formato tradicional de OpenSSL (SEC1 para EC, PKCS#1 para RSA). */
    public static String tradicionalPem(KeyPair par) {
        // Pasada por Bouncy Castle para que lleve los parámetros de la curva y
        // la parte pública, como la escribe `openssl ecparam -genkey`.
        try {
            String tipo = par.getPrivate().getAlgorithm();
            var fabrica = java.security.KeyFactory.getInstance(tipo, FirmaCriptograficaService.BC);
            return escribir(new KeyPair(
                    fabrica.generatePublic(new java.security.spec.X509EncodedKeySpec(par.getPublic().getEncoded())),
                    fabrica.generatePrivate(new java.security.spec.PKCS8EncodedKeySpec(par.getPrivate().getEncoded()))));
        } catch (GeneralSecurityException e) {
            throw new IllegalStateException(e);
        }
    }

    /** PKCS#8 cifrado con contraseña, que SICOT debe rechazar con un mensaje claro. */
    public static String pkcs8CifradoPem(KeyPair par) {
        try {
            var cifrador = new JceOpenSSLPKCS8EncryptorBuilder(PKCSObjectIdentifiers.des_EDE3_CBC)
                    .setProvider(FirmaCriptograficaService.BC)
                    .setPassword("una-contraseña".toCharArray())
                    .build();
            return escribir(new JcaPKCS8Generator(par.getPrivate(), cifrador).generate());
        } catch (Exception e) {
            throw new IllegalStateException(e);
        }
    }

    public static String publicaPem(KeyPair par) {
        return escribir(par.getPublic());
    }

    private static String escribir(Object objeto) {
        StringWriter salida = new StringWriter();
        try (JcaPEMWriter escritor = new JcaPEMWriter(salida)) {
            escritor.writeObject(objeto);
        } catch (IOException e) {
            throw new IllegalStateException(e);
        }
        return salida.toString();
    }
}
