# Ensayo de captación CL360

Ámbito inicial: la bolsa de vacantes y el asistente existentes. No es el formulario comercial que vende CL360 ni activa campañas, WhatsApp, mensajes reales, reasignaciones o el nuevo SaaS.

- Los enlaces a la preentrevista mantienen solo las cinco etiquetas UTM válidas. No propagan identificadores de clic, teléfonos, otros datos ni el selector de número de contacto. La vacante sigue siendo la elegida del catálogo.
- El endpoint existente valida la autorización y recibe el ID del expediente del RPC privado. Un PATCH filtrado por empresa, ID y campo de atribución vacío conserva el primer conjunto de etiquetas guardado. La postulación sin UTM sigue funcionando. Una UTM es una etiqueta declarada, no prueba de una conversión publicitaria.
- La prueba de navegador usa vacantes y persona ficticias. La del endpoint inyecta un RPC controlado que devuelve el mismo ID para una postulación reenviada; valida el contrato y la conservación de tags. No sustituye una prueba con PostgreSQL/PostgREST ni prueba deduplicación por formatos de teléfono diferentes.
- Antes del encendido de un piloto real: validar en un entorno aislado el upsert de la misma vacante, asignación a un reclutador autorizado, acceso de ese reclutador al expediente, bandeja Web con consentimiento, agendado y bloqueo a otra empresa. Confirmar que un parche fallido no se cuenta como conversión ni modifica una campaña anterior. Usar únicamente datos de prueba. No habilitar ni desplazar la operación vigente para pasar el ensayo.
