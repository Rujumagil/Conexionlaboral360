# Alta personal revisada de Messenger (candidato de integración)

La bandeja personal actual concede solo lectura. El RPC V2 rechaza a una reclutadora con membresía general inactiva, incluso cuando es la dueña de la conversación. La migración candidata reutiliza el RPC V2 y añade un permiso privado e independiente de alta, revocable y vacío en la instalación. No concede pertenencia general, lectura de otros chats ni envío.

- Solo la reclutadora activa y con equipo, con ambos permisos, puede prevalerse de la nueva ruta; el chat debe estar abierto, asignado a ella y pertenecer al mismo espacio de Messenger. La nueva ruta solo asigna el seguimiento a sí misma.
- Sin consentimiento confirmado, revisión humana y vacante activa no se crea expediente. Un reintento devuelve el enlace ya creado. Una coincidencia de teléfono en G y C se envía a revisión sin devolver datos del expediente, aunque sea de otra vacante. No se fusiona automáticamente.
- Se conserva la conversación y se crean solo el expediente como nuevo, su vínculo y un seguimiento auditado. No se agenda ni marca contratación. No se copian transcripciones ni se envía nada.
- El bloqueo por teléfono serializa V2; se mantiene el bloqueo anterior por vacante para V1. Esta garantía no sustituye la auditoría de duplicados en otros canales o altas históricas.

Pendiente antes de publicar: revisar el contrato de producción exacto, ensayar la migración y reversión, conectar el formulario humano de la bandeja personal, comprobar la gestión de coincidencias sin exponer información de reclutadores ajenos, y validar en QA el ciclo completo. No otorgar el permiso en producción ni habilitar una llamada autónoma. Las pruebas usan Postgres embebido con dos empresas ficticias y no envían mensajes.
