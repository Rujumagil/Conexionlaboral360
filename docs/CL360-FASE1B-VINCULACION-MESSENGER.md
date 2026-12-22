# CL360 Fase 1B — enlace de Messenger y expediente SaaS

Depende de 1A (PR #183) y de SaaS 2A; no sustituye los RPC del piloto G&C. No instala SQL en producción ni habilita proveedores.

## Contrato
- `cl360_saas_messenger_application_link(p_workspace,p_conversation)` devuelve solo `application_id` (o null) mientras el hilo esté habilitado, el contacto no haya cambiado y ambas asignaciones pertenezcan al reclutador activo.
- `cl360_saas_messenger_application_link_command(p_workspace,p_conversation,p_application,p_action,p_confirm)` acepta `link` y `unlink`; requiere confirmación expresa, acceso vigente, canal Messenger, contacto del mismo workspace y expediente existente del mismo reclutador. No admite identificador de actor suministrado por el cliente.
- Un enlace activo por conversación/workspace, con repetición idempotente y conflicto si se intenta sobrescribir. Una desvinculación explícita permite otro enlace, conserva quién confirmó/revocó y cuándo. No se fusionan personas ni se crean expedientes; tampoco se modifican etapas, documentos, conversaciones o mensajes.
- Las llaves foráneas eliminan los enlaces si se elimina su postulación o registro de autorización de hilo; deshabilitar en vez de eliminar conserva trazabilidad. El enlace se oculta ante reasignación inconsistente o cambio de contacto. Los casos bloqueados requieren una revisión operativa; no se reasignan automáticamente.
- El campo confirmación registra una declaración del reclutador de que verificó identidad y autorización. No comprueba por sí mismo el consentimiento del candidato ni sustituye la validación del operador al enrolar el hilo en 1A. Antes del piloto real debe definirse la evidencia de tratamiento autorizado, su conservación y la revocación con el responsable de privacidad.

## Siguiente interfaz (1C)
Mostrar únicamente expedientes de la cartera autorizada con referencia a la vacante. Selección explícita, aviso de verificación de identidad y autorización, confirmación y resultado devuelto por RPC; no adivinar por nombre/teléfono. Si un vínculo no puede leerse por cambio de contacto/asignación, requerir revisión; no sustituirlo. Enlazar y desvincular no envían mensajes.

## QA
La suite PostgreSQL 17 de reclutamiento incluye pruebas de alcance entre empresas, confirmación, repetición, conflicto, reasignación de expediente, identidad de contacto, revocación, deshabilitación y ausencia de cambios a personas/postulaciones/etapas. El contrato de tablas compartidas se reproduce con datos sintéticos. Aún se requieren pruebas de concurrencia reales, verificación del esquema/privilegios efectivos en staging y un ensayo autorizado antes de desplegar. No hay migración histórica ni nuevos secretos.
