# Eterni: registro automático de postulaciones web (candidato, no activación)
La recepción web actual guarda un consentimiento validado en la bandeja privada. Este candidato convierte únicamente esas recepciones cuando existe un alcance explícito vigente para la vacante y reclutador. El centro de candidatos recibe una aplicación `new` (no calificada, no contratada). El identificador técnico queda separado del usuario humano y la evidencia existente exige el enlace exacto de recibo/actor. F3 persistente, Messenger, G&C, Liverpool y Qualtia quedan fuera.

## Despliegue
1. Ejecutar las validaciones SQL y de integración en el laboratorio aislado con el esquema actual. El archivo candidato incluye control de deriva de las dos funciones de evidencia; si cambia el esquema, revisar antes de aplicar.
2. Solo después de revisión/merge y de pruebas en laboratorio, aplicar el candidato. No crea alcances ni activa registros.
3. Para un piloto, el administrador de base de datos debe confirmar la ruta única vigente de ET-020, ET-063, ET-064 y ET-065 mediante `cl360_saas_private.eterni_web_route(ref)`. Insertar un alcance por combinación exacta de espacio, vacante y reclutador, con vencimiento y límite pequeño. No usar una máscara de todas las vacantes.
4. Habilitar exclusivamente ese alcance. Para pruebas anteriormente recibidas, usar `cl360_saas_private.eterni_web_auto_register(receipt_id)` solo con IDs verificados de registros ficticios pendientes; no llamar globalmente para toda la cola. Si ya están tomados, conservarlos intactos.
5. Validar por consulta al ledger y cartera del usuario autorizado: nombre, vacante, asignación, estado new, evento v1, recibo y evidencia. Repetir la llamada con el mismo ID: no crea otro candidato. Confirmar visibilidad en móvil.
6. Detener la automatización deshabilitando sus alcances (no se pierden recibos ya guardados ni se eliminan aplicaciones). No modificar F3 ni su gate.

## Pruebas obligatorias de laboratorio
- Sin consentimiento: receive rechaza y no crea recibo ni aplicación.
- Alcance ausente/cerrado/vencido: recibe normalmente, no crea candidato automáticamente.
- Alcance vigente y ruta única: una persona, una aplicación, un evento, un ledger; la cola se marca tomada.
- Reenvío del mismo ID, mismo nombre/teléfono con nuevo ID, o teléfono ya registrado en la misma vacante: no duplicar; posible coincidencia queda en revisión, sin mezclar identidades.
- Otro espacio, otra vacante, reclutador distinto, asignación revocada, F3 o solicitud ARCO: no registrar.
- Forzar una falla de escritura: la cola original se conserva, sin personas/eventos huérfanos.
- Evidencia del dossier y acceso por reclutador autorizado; otros usuarios no pueden ver la postulación.
- Dos recepciones concurrentes y toma humana concurrente: verificar barrera por teléfono/vacante, una sola aplicación.
- Verificar privileges: anon, authenticated y service_role no pueden ejecutar funciones del alcance automático ni leer/escribir tablas privadas.
 
Las pruebas de Node son comprobaciones estructurales, no reemplazan la prueba transaccional con PostgreSQL. No habilitar producción basándose solamente en ellas.
