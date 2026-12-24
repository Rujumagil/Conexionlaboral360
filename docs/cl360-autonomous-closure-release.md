# CL360 · Suite de operación integrada
Entrega agrupada sobre la base de pipelines privados; no activa canales nuevos, no envía mensajes, no crea candidatos/pruebas reales, no decide contrataciones.

## Migraciones y orden
1. `cl360-saas-freelance-preinterview.sql` y `cl360-saas-freelance-preinterview-intake-revocation.sql`: sesión guiada privada, invitación/digest/consentimiento, ARCO y evidencia válida. Compuerta vacía y Edge env desactivada. No publicar como aviso vigente el texto marcado borrador.
2. `cl360-saas-messenger-followup-review.sql`: seguimiento interno por mensaje firmado exacto, propuesta única y cancelación por control humano, sin transporte.
3. `cl360-saas-agenda-verify-slots.sql` y `cl360-saas-agenda-offers.sql`: ofertas persistentes, aceptación explícitamente registrada por RH, reserva canónica y recordatorio interno; nunca envía confirmaciones automáticamente.
4. `cl360-saas-dossier-checklist.sql`: perfiles de requisitos explícitos, evaluación humana por campo, limpieza de evidencia al perder origen. No se guardan archivos, datos sensibles ni se decide empleo.
5. `cl360-saas-cohort-supervision.sql`: cohorte, lista de prioridades ANDY y portafolio de cobros registrados; no infiere contratos ni transferencias.
6. `cl360-saas-faq-review-ledger.sql`: ledger privado desactivado con revisión independiente por supervisor, no publica ni aprende a partir de mensajes crudos.

**No instalar** `cl360-saas-f3-autoregistration.candidate.sql` como migración activa. Es candidato de laboratorio de registro técnico, no identidad humana; aún debe ampliarse el lector canónico y probar el bloqueo PostgreSQL de dos conexiones, corrección, retiro y procedencia. El flujo web anterior conserva su toma manual. `cl360-saas-freelance-preinterview-ops.sql` es runbook separado, solo tras aprobar aviso y verificar privacidad; no modifica otros trabajos. No activar THAY multivuelta Messenger ni entregas externas con esta suite.

Prueba local de instalación combinada: `node tests/cl360-closure-combined-sql.cjs` sobre SQL canónico real y fixture sintético; pruebas por componente en tests. El navegador integrado usa datos sintéticos, roles reales del fixture y RPC SQL; la validación local PGlite no demuestra concurrencia física ni entrega externa. Validar el comportamiento previo por los workflows agrupados del repositorio antes de desplegar. Las compuertas de automatización no deben expandirse sin ensayo controlado, consentimiento vigente y auditoría. Mantener tareas y registros históricos sin migrarlos o duplicarlos.
