# SICOT — Firma criptográfica y sello de tiempo

Desde la migración V31, cuando un supervisor firma un documento, SICOT puede
añadir dos pruebas más que **un tercero comprueba sin SICOT**:

1. **Firma criptográfica de SICOT.** SICOT firma los bytes del documento con su
   clave privada (EC P-256 o RSA ≥ 2048 bits). Con la clave pública, cualquiera
   comprueba que el documento no cambió y que lo firmó la clave de SICOT.
2. **Sello de tiempo RFC 3161.** SICOT envía la firma a una autoridad de sellado
   de tiempo (TSA) pública, que devuelve un token firmado por ella con la fecha y
   hora en que vio esa firma. Así el momento de la firma no depende del reloj
   del servidor.

Las dos son **opcionales**. Sin clave configurada, SICOT arranca igual, avisa
en el log (`FIRMA CRIPTOGRÁFICA APAGADA`) y firma como antes: huella SHA-256
(V13) y HMAC con llave del servidor (V30).

## Lo que esto NO es

No es una firma digital certificada en el sentido de la Ley 527 de 1999 y el
Decreto 2364 de 2012: la clave de SICOT no la emite una entidad de
certificación acreditada ante la ONAC. Prueba que **el documento salió de SICOT
y no cambió desde entonces**, y en qué momento existía la firma; no prueba la
identidad jurídica de la persona que firmó. Para eso haría falta un certificado
de firma digital emitido por una entidad acreditada, que es una decisión
institucional y tiene costo.

## Cómo queda cada documento firmado

| Columna (`documentos`) | Qué guarda |
| --- | --- |
| `firma_cripto` | La firma, en Base64 (DER para ECDSA, PKCS#1 v1.5 para RSA) |
| `firma_cripto_algoritmo` | `SHA256withECDSA` o `SHA256withRSA` |
| `firma_cripto_clave_publica` | La clave pública con la que se firmó (SubjectPublicKeyInfo DER, Base64) |
| `firma_cripto_huella_clave` | SHA-256 en hexadecimal de esa clave pública |
| `firma_sello_tiempo` | El token RFC 3161 (TimeStampToken DER, Base64) |
| `firma_sello_fecha` | La fecha y hora que certifica la autoridad |
| `firma_sello_tsa` | La dirección de la autoridad |

Lo firmado antes de V31 queda en NULL y se sigue verificando como antes.

La verificación (`GET /api/contratos/{c}/documentos/{id}/verificacion`) devuelve
`firmaCriptografica` y `selloDeTiempo`, y la descarga los repite en las
cabeceras `X-SICOT-Firma` y `X-SICOT-Sello`:

| `firmaCriptografica` | Significa |
| --- | --- |
| `VALIDA` | La firma corresponde al contenido y la clave es de SICOT |
| `INVALIDA` | La firma no corresponde al contenido actual: el documento se reporta además como `ALTERADO` |
| `CLAVE_NO_RECONOCIDA` | La firma corresponde, pero con una clave que este servidor no reconoce: una clave anterior no declarada en `FIRMA_CLAVES_ANTERIORES`, o una firma fabricada por alguien con acceso a la base. Avise a sistemas |
| `SIN_FIRMA` | Firmado sin firma criptográfica (antes de V31, o sin clave configurada) |

| `selloDeTiempo` | Significa |
| --- | --- |
| `VALIDO` | El token sella exactamente esta firma y está bien firmado por la autoridad |
| `INVALIDO` | Hay token, pero no corresponde a esta firma, está dañado o lo firmó otra autoridad |
| `SIN_SELLO` | Sin autoridad configurada, o la autoridad no respondió al firmar |

## Puesta en marcha (cuando el servidor esté prendido)

### 1. Generar la clave

En el servidor (o en un equipo de confianza), **fuera** de la carpeta del
repositorio:

```bash
openssl ecparam -name prime256v1 -genkey -noout | openssl pkcs8 -topk8 -nocrypt -out firma-sicot.pem
chmod 600 firma-sicot.pem
openssl pkey -in firma-sicot.pem -pubout -out firma-sicot-publica.pem
```

- `firma-sicot.pem` es **la clave privada**. Nunca va al repositorio (está en
  `.gitignore`), nunca se envía por correo ni chat. Guarde una copia cifrada
  fuera del servidor, igual que la llave de los respaldos: si se pierde, las
  firmas viejas siguen verificando (la clave pública queda en cada documento),
  pero SICOT tendría que firmar con una clave nueva.
- `firma-sicot-publica.pem` es pública: se puede entregar a quien quiera
  comprobar documentos.

### 2. Configurarla

En el `.env` del servidor, en una sola línea:

```bash
echo "FIRMA_CLAVE_PRIVADA=$(base64 -w0 firma-sicot.pem)" >> .env
```

Alternativa: montar el archivo en el contenedor en solo lectura y definir
`FIRMA_CLAVE_PRIVADA_ARCHIVO` con su ruta dentro del contenedor (tiene
prioridad sobre `FIRMA_CLAVE_PRIVADA`).

Una clave configurada pero ilegible (cifrada con contraseña, RSA de menos de
2048 bits, texto que no es una clave) **detiene el arranque** con un mensaje
que dice qué hacer: si alguien configuró una clave, espera que se use.

### 3. Sello de tiempo (opcional)

```bash
FIRMA_TSA_URL=https://freetsa.org/tsr
FIRMA_TSA_TIEMPO_DE_ESPERA=PT5S
```

Si la autoridad no responde en ese tiempo, el documento queda firmado y sin
sello; nunca se bloquea una firma por la autoridad. El sello se pide después de
guardar la firma, fuera de la transacción, para no retener una conexión de la
base mientras se espera por la red.

Para aceptar solo los sellos de esa autoridad, descargue su certificado (para
freeTSA, `tsa.crt` en su página), móntelo en el contenedor y defina
`FIRMA_TSA_CERTIFICADO_ARCHIVO` con su ruta. Sin él, SICOT comprueba que el
token esté bien firmado por el certificado que trae dentro, pero no quién es
esa autoridad.
Por eso, mientras no esté definido, la verificación de cada documento sellado
lo dice: «Este servidor no tiene fijado el certificado de esa autoridad, así
que SICOT no puede confirmar que el sello lo emitió ella».

### 4. Reiniciar y comprobar

Al arrancar, el log del backend dice
`Firma criptográfica de SICOT activa: SHA256withECDSA con la clave de huella …`.
Anote esa huella: es la que identifica la clave de SICOT. La misma huella se
calcula con:

```bash
openssl pkey -pubin -in firma-sicot-publica.pem -outform DER | sha256sum
```

## Rotar la clave

1. Genere una clave nueva y anote la huella de la anterior.
2. Ponga la nueva en `FIRMA_CLAVE_PRIVADA` y la huella de la anterior en
   `FIRMA_CLAVES_ANTERIORES` (varias, separadas por comas).
3. Reinicie. Lo firmado con la clave anterior sigue saliendo como `VALIDA`.

Si la clave anterior se filtró, **no** la declare en `FIRMA_CLAVES_ANTERIORES`:
sus firmas pasarán a `CLAVE_NO_RECONOCIDA`, que es lo correcto.

## Comprobar un documento sin SICOT

Con los campos que devuelve la verificación (`firma`, `clavePublica`,
`selloToken`) y el archivo descargado:

```bash
echo "<firma>" | base64 -d > firma.bin
{ echo "-----BEGIN PUBLIC KEY-----"; echo "<clavePublica>" | fold -w64; echo "-----END PUBLIC KEY-----"; } > publica.pem
openssl dgst -sha256 -verify publica.pem -signature firma.bin documento.pdf
# → Verified OK

echo "<selloToken>" | base64 -d > sello.tst
openssl ts -reply -in sello.tst -token_in -text          # fecha y autoridad
openssl ts -verify -data firma.bin -in sello.tst -token_in -CAfile cacert.pem -untrusted tsa.crt
# → Verification: OK  (cacert.pem y tsa.crt: los certificados de la autoridad)
```

Compruebe además que la huella de `publica.pem` sea la de la clave de SICOT
(paso 4 de la puesta en marcha): una firma válida con otra clave no prueba nada.
