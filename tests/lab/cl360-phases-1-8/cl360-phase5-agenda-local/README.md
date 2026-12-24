# CL360 · Fase 5 — Agenda inteligente local

Estado: candidato de integración, sin despliegue, sin envío de mensajes ni cambios
en datos de producción. Todas las pruebas emplean datos sintéticos.

## Contrato y límites

1. El reclutador autenticado declara explícitamente ventanas/horarios positivos
   para una postulación propia. La ausencia de citas en su calendario personal
   NO constituye disponibilidad. No generar citas a partir de un calendario vacío.
2. La nueva RPC candidata `cl360_saas_agenda_verify_slots` filtra esas opciones
   contra los conflictos de la persona canónica y del reclutador actual (estados
   scheduled/confirmed, intervalos semiabiertos), sin exponer el resto de las citas.
   Solo authenticated, con el guard existente y la asignación exacta. Para
   reprogramar se puede excluir únicamente la cita activa de esa misma postulación.
3. El motor local `agenda-planner.mjs` conserva una oferta temporal (máx. 24 h,
   opciones posteriores al vencimiento) con IDs estables de reserva y confirmación,
   fecha UTC y zona IANA para presentar el horario exacto.
4. El candidato escoge una opción explícitamente. El adaptador debe verificar
   el origen autenticado del candidato, el evento exacto y su asociación a la
   postulación; alternativamente el reclutador puede registrar de manera explícita
   que el candidato aceptó, con procedencia distinta. No inferir el consentimiento
   de una respuesta ambigua. No se usa un canal real en esta fase.
5. El reclutador decide/aprueba. Se exige revisión de versión y una nueva consulta
   de opciones verificadas, con antigüedad máx. 60 s. No hay reserva automática
   ni garantía previa de que aún esté libre.
6. El adaptador usa la sesión real del reclutador, NO service_role ni impersonación,
   para llamar a `public.cl360_saas_interview_command`. schedule y confirm son
   operaciones separadas. Un error de transporte conserva la solicitud exacta;
   no crea otro UUID ni presenta un falso éxito. Conflictos se informan como
   opción no disponible y se requiere nueva aprobación; nunca se selecciona otro
   horario silenciosamente.
7. Después del comando, reconciliar por el ID y versión de su recibo y por
   `public.cl360_saas_interview_history` bajo la misma sesión. La historia pública
   no expone request_id: el adaptador vincula el recibo del comando exacto al
   evento por (interview_id,version,action) y comprueba el estado actual. No
   reconstruir el requestId a partir de un texto del candidato. Si historial
   limitado/ausente o estado/versión cambiado: revisión manual, jamás confirmar
   por un recibo histórico. 
8. Reprogramar cancela la confirmación previa a efectos del flujo (la RPC canónica
   cambia a scheduled), vuelve a requerir aceptación/aprobación y confirmación.
   Cancelar, asistir y no asistir son comandos separados, con versión prevista;
   jamás equivalen al cambio de estado de contratación. El seguimiento tras una
   entrevista permanece aparte.
9. Basta preparar borradores de recordatorio después de confirmar y verificar
   consentimiento y transporte autorizado en el ámbito exacto. Aquí no existe
   un scheduler, no se activa cron y no se mandan recordatorios.

## Canonical repository interfaces

Repositorio Conexionlaboral360, rama main leída sin escritura:
- docs/cl360-saas-interviews.sql: `cl360_saas_interview_command(p_workspace,
  p_application,p_request,p_action,p_interview,p_version,p_starts_at,p_ends_at,
  p_mode,p_location)`, y `cl360_saas_interview_history(p_workspace,p_application)`.
  La RPC canónica autentica, verifica asignación, bloquea la persona, serializa
  por reclutador y valida solapamiento dentro de la transacción; compara
  versiones, valida repeticiones idénticas y registra eventos. Se mantiene
  como única escritora de citas. `tests/cl360-saas-interviews-concurrency.cjs`
  es la prueba de concurrencia existente (no ejecutada aquí; requiere PostgreSQL
  desechable y dos conexiones reales). No se confunde una simulación con
  evidencia de concurrencia real.
- docs/cl360-saas-calendar.sql: `cl360_saas_interview_calendar(p_workspace,p_from,
  p_until,p_page)`, solo calendario personal, paginado a 200, rango máximo 43 días.
  Se conserva para UX, no como fuente positiva de horarios.

## Pendientes de integración antes de publicar o activar

- Persistir declaraciones explícitas de disponibilidad del reclutador y ofertas
  con política de acceso por tenant, ID, versión, expiración y evidencia exacta;
  persistir comandos/recibos inmutables, recuperación y auditoría sin PII.
  Este motor es puro, no un store duradero.
- Conectar la acción de ofrecer/aceptar a una sesión autenticada o a un ingreso
  firmado existente con resolución exacta de postulación, persona, actor y
  evento. El mock de verifyAcceptance no es validación criptográfica.
- Reprogramación: almacenar una nueva oferta y aceptación; actionCommand crea
  el payload del reschedule, no administra ciclo de vida ni persistencia de
  esa oferta. La UI solo puede llamar desde flujo aprobado.
- Conectar el botón agenda al adaptador autenticado real y a los eventos de
  fase 1. UI del pipeline debe reflejar agendado/confirmado/asistió únicamente
  después de evidencia canónica, no texto generado por THAY.
- Verificar despliegue de migración contra esquema íntegro, seguridad de roles,
  repeticiones, concurrencia real de dos sesiones, pruebas navegador→API→DB y
  sincronización canónica. Ninguna ejecución de CI/GitHub esta noche.
- Si se autoriza en el futuro el transporte, usar outbox durable y clave de
  deduplicación por versión de cita, respetar ventana/canal, consentimiento,
  cancelación y toma de control humana; bloquear entrega ante incertidumbre.

## Repetir pruebas locales (sin instalar dependencias)

```bash
node --test tests/agenda-planner.test.mjs
PGLITE_MODULE=/ruta/local/@electric-sql/pglite/dist/index.js node --test tests/agenda-sql.test.mjs
```

Resultado de esta ejecución: 12 pruebas unitarias aprobadas, 1 fixture SQL
PGlite aprobado (permisos, aislamiento de empresa y asignación, ambos ejes de
conflicto, opciones adyacentes, exclusión de canceladas, slots duplicados,
rechazo de exclusión de cita ajena). El fixture SQL no usa datos reales ni
reproduce todo el esquema ni verifica concurrencia PostgreSQL.
