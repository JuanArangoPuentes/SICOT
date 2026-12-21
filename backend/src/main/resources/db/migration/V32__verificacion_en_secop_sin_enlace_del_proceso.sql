-- ═══════════════════════════════════════════════════════════════════════════
-- El sub-paso 2.3 ya no dice «con el enlace del proceso».
--
-- POR QUÉ
-- -------
-- El enlace del proceso que trae la designación (OpportunityDetail?noticeUID=
-- CO1.NTC.…) abre el aviso público del proceso de selección, de meses antes, y
-- no el contrato. El 21-12-2026 se quitó de la ficha y del sub-paso: en su
-- lugar SICOT da los pasos de Alex, con capturas, para entrar al contrato con
-- el usuario del supervisor. La plantilla (GcconP010Plantilla) ya siembra el
-- texto nuevo en los contratos que se registren; esto pone el mismo texto en
-- los que ya existen.
--
-- Solo se cambia la descripción que sigue siendo exactamente la de la
-- plantilla anterior: si alguien la editó, se respeta.
-- ═══════════════════════════════════════════════════════════════════════════
UPDATE subetapas
   SET descripcion = 'Entrando al contrato en el SECOP II con su usuario, verifique las cantidades, especificaciones'
                  || ' y valores del contrato. SICOT le muestra lo que publica el SECOP y le señala'
                  || ' lo que no coincide con lo registrado.'
 WHERE codigo = '2.3'
   AND nombre = 'Verificación de especificaciones en SECOP II'
   AND descripcion = 'Con el enlace del proceso, verifique en el SECOP II las cantidades, especificaciones'
                  || ' y valores del contrato. SICOT le muestra lo que publica el SECOP y le señala'
                  || ' lo que no coincide con lo registrado.';
