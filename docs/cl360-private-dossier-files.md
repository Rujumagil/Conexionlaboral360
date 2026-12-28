# CL360: expedientes documentales privados (candidato, OFF)

No activa carga ni certifica cumplimiento legal. No migra documentos existentes, modifica candidatos o concede acceso a agentes. QA exclusivamente ficticio.

## Capas de protección
* SQL de núcleo: cinco tablas privadas RLS con privilegios directos revocados y gate singleton OFF. La unidad independiente cl360-private-dossier-bucket.candidate.sql aborta ante colisión; no adopta un bucket existente.
* Bucket privado, estándar, sin versionado, acepta exclusivamente ciphertext application/octet-stream, máximo 5,242,908 bytes (5 MiB originales + nonce de 12 y tag de 16). La política RESTRICTIVE para anon/authenticated deniega toda operación en este bucket, aun ante políticas permisivas antiguas. El gate comprueba la política exacta y bucket real.
* Cada alta requiere prueba verificada, específica por tipo de documento, versión del aviso y postulación. La RPC de consentimiento solo se reserva al backend confiable: jamás inferir consentimiento de Messenger o de un booleano del navegador. Conservar huella de prueba sin texto del documento, teléfono, nombre o archivo original; evidencia íntegra por separado según política autorizada.
* Cada consulta exige empresa/postulación/vacante/reclutador asignado exactos, rol CL360 vigente, origen consentido vigente, sesión Supabase AAL2 real y factor TOTP verificado. No basta ser supervisor, dirección, agente o miembro CRM.
* Proxy verifica autorización y consentimiento antes de leer cuerpo; solo PDF/JPG/PNG originales hasta 5 MiB con firma básica y SHA-256. Firma y MIME no equivalen a antivirus: solo escáner verificado permite promover el metadato de cuarentena y almacenar. Rechazo/error no habilita acceso.
* AES-256-GCM antes de guardar: nonce aleatorio 96 bits, tag 128 bits, contexto autenticado de ruta opaca empresa/postulación/archivo, MIME, tamaño, SHA y ID clave. Storage recibe exclusivamente ciphertext, sin sobreescritura. Descarga comprueba desencriptado e integridad. Llaves no salen del entorno servidor ni se pasan a agentes.
* Ticket de 60 s, de un uso, hash en DB, misma sesión/actor/expediente; nueva comprobación de consentimiento y permisos al redimir. No generar una URL firmada de Storage que sea reutilizable o accesible sin sesión. POST autenticado devuelve adjunto genérico no-store. Registro separado de consulta, emisión, redención y entrega. Sin bytes, tokens, nombres originales o respuestas crudas en logs.
* Vencimiento máximo 30 días (más corto si vence origen o consentimiento). Revocación, etapa final o legal hold bloquean acceso. Retención marca pendientes; jamás borra bytes vía SQL. Adaptador interno requiere revisión explícita, revalida hold, llama solo Storage API y confirma ausencia del objeto. El proceso de derechos debe serializar cambios de hold con eliminación externa antes de activar worker; aprobar también retención de metadatos/auditoría y custodia de claves. No se afirma conformidad legal por este plazo piloto.
* /saas/recruiter/dossier/: entrada desde «Ver expediente», IDs opacos en fragmento, no query HTTP; controles ocultos cuando acceso falla o está OFF.

## Instalación por etapas — mantener OFF
1. Revisar y aplicar únicamente núcleo OFF; comprobar 5/5 tablas RLS, grants restringidos, enabled=false, cero consentimientos/archivos/tickets/audit, datos y roles actuales intactos.
2. Crear bucket/política mediante propietario autorizado de Storage. MCP postgres en producción NO es propietario de storage.objects ni puede SET ROLE a su dueño. No ampliar permisos de roles existentes. Gate permanece cerrado si falta política.
3. Provisionar escáner propio revisado y credencial. Probar contenido sintético inocuo y EICAR aislado; API devuelve JSON {"clean":true,"sha256":"<mismo SHA-256>","engine":"<etiqueta de versión>"}; ninguna información real sale a terceros sin autorización. No hay antivirus real seleccionado ni chequeado en este PR.
4. Provisionar llave AES-256 aleatoria (32 bytes, base64url sin padding) en secretos CL360_DOSSIER_KEYRING_JSON (mapa ID:clave), CL360_DOSSIER_ACTIVE_KEY_ID. Probar recuperación y rotación manteniendo claves previas mientras conservan ciphertext. No copiar llaves a git/chat.
5. Desplegar Edge Function cl360-private-dossier-files inicialmente CL360_DOSSIER_FILES_ENABLED ausente/false. Auth y RPC verifican JWT. Configurar CL360_DOSSIER_SCANNER_URL HTTPS y CL360_DOSSIER_SCANNER_TOKEN solo secreto servidor; revisar política de logs, región y costos. Nunca exponer service_role.
6. Integrar/validar consentimiento documental específico, retiro/ARCO; responsable aprueba aviso y plazo, hold, worker de revisión y prueba de eliminación física. MFA tras alta verificada de reclutadores.
7. Ensayar end-to-end en laboratorio con 2 empresas sintéticas, archivos inocuos, malware, acceso cruzado/directo bloqueado, revocación, ciphertext, rotación, auditoría, retención y rollback. Solo después podrá aprobarse habilitar gate y Edge. No probar con datos reales.

## Rollback y QA
El SQL rollback apaga gate, preserva metadatos y bloqueo. Deshabilitar también Edge con bandera de entorno; no liberar permisos ni borrar datos.
QA: node tests/cl360-private-dossier-files.test.mjs y node tests/cl360-private-dossier-edge.test.mjs. Validación PGlite y proxy simulados; no antivirus real, autenticación de clientes, creación de políticas cloud o cifrado real de producción.
