# CL360 — custodia de documentos RETIRADA permanentemente

Decisión funcional: CL360 nunca solicita, recibe ni almacena archivos, CV, identificaciones, fotos, copias o números de documentos. THAY pregunta únicamente si los requisitos y documentación están listos, y registra qué requisito falta o queda pendiente. Los originales se revisan en la entrevista presencial por el reclutador. No pedir un archivo «por otro canal seguro».

La ficha existente de candidatos conserva su checklist de criterios publicados, declaraciones y revisión humana. No se crea bucket ni se procesa ningún archivo. La antigua vista documental se mantiene como explicación informativa, sin controles de carga, inputs, descargas ni llamadas API. El Edge endpoint obsoleto devuelve siempre HTTP 410 sin leer cuerpo, secretos, ni contactar servicios, incluso si alguien cambia una variable de entorno. El adaptador de retención está retirado: no borra datos.

La migración candidata cl360-private-dossier-files.retire.candidate.sql valida primero 0 filas y que no exista bucket; bloquea permanentemente los cinco flags y revoca las RPC de archivos a anon/authenticated/service_role. No modifica ni borra postulaciones, entrevistas, consentimientos ni registros históricos; no toca las RPC de checklist. Si la base difiere, aborta sin escrituras. No activar el SQL histórico de bucket ni la capacidad de archivos anterior.

Auditoría de producción en momento de retiro: gate instalado OFF, cinco flags false, notice_version nulo, 0 consentimientos, 0 archivos, 0 tickets, 0 auditorías, 0 objetos y bucket inexistente. No se han recibido archivos por este módulo.

Avisos de privacidad previos que contemplaban una solicitud de CV se mantienen como histórico; su revisión prospectiva debe publicar nueva versión/digest coordinado con backend para conservar consentimiento previo y no invalidar entrevistas en curso.
