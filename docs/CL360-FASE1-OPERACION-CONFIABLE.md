# CL360 Fase 1 — operación confiable
## 1A: bandeja Messenger SaaS, solo lectura
Hallazgo del 22 dic 2026: el RPC heredado `cl360_messenger_my_inbox`, sus enlaces de candidato y Web se limitan al workspace del piloto G&C. La arquitectura SaaS tiene catálogo de membresías y postulaciones independientes. No sustituir el UUID fijo por un parámetro sin una nueva autorización.

Esta entrega agrega `cl360_saas_messenger_my_inbox(p_workspace, p_conversation)` y un catálogo opt-in por conversación. No modifica el piloto, las tablas de conversaciones ni el sender. Una empresa activa sin registros habilitados recibe una lista vacía; una identidad ajena o suspendida recibe 42501. Solo el reclutador titular puede leer sus hilos Messenger habilitados. Supervisión transversal, otros canales, acceso a datos del contacto distintos del nombre, escritura y vinculación quedan fuera de esta entrega.

**Activación:** no hay filas iniciales ni permiso cliente/service_role para activar. Un operador de base de datos tendría que validar el entorno, la titularidad del activo Meta, el consentimiento y el enrutamiento real antes de habilitar hilos de un piloto aislado. No confundir acceso a bandeja con conexión del proveedor. Se devuelve el estado del hilo, no el estado del webhook, y no se consulta Meta.

### QA
El ensayo PostgreSQL 17 existente de postulaciones añade pruebas sintéticas en `tests/cl360-saas-recruiter-inbox.sql`: deny-by-default, separación A/B, mismo workspace con otro titular, no asignado, canal WhatsApp excluido, deshabilitado, mensajes con workspace incoherente, suspensión y anonimato. La definición SQL usa el esquema compartido inferido del RPC legado; validar columnas, tipos, permisos, índices y RLS efectivos en entorno aislado antes de aplicar. No constituye prueba de conexiones reales ni de producción.

## Orden restante
1. **1A:** aprobar CI, comprobar contrato real de esquema y hacer ensayo con dos sesiones en staging. Ninguna migración a producción hasta revisión.
2. **1B:** enlazar conversación ya autorizada con postulación SaaS existente del mismo workspace y titular; confirmación humana, identidad verificada, idempotencia y auditoría. No fusionar por teléfono ni modificar históricos.
3. **1C:** integrar bandeja SaaS en el panel y probar sesión compartida, reasignación y revocación; habilitar envío solo con validación servidor-a-servidor de activo, ventana y entrega, primero Messenger de prueba.
4. **1D:** terminar laboratorio WhatsApp oficial en Compás One; onboarding y coexistencia cuando proceda, sin desvincular número existente. Verificar webhook firmado, idempotencia, recepción, respuesta consentida y estados de entrega; después integrar CL360.
5. **1E:** QA de aislamiento A/B y roles, auditoría de privacidad/retención, respaldo y procedimiento de desactivación. Mantener producción y piloto G&C sin cambios hasta aceptación.

Rollback de 1A: no activar ninguna fila; si se ensayó en staging, deshabilitar sus filas allí y retirar la ruta consumidora. No borrar datos de producción.
