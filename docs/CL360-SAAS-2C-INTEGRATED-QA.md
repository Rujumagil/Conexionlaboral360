# CL360 SaaS 2C — ensayo integral aislado

17 dic. 2026 UTC. Base SaaS #67 df65fd7a1992d75422eab2a434a9827c80c1a7fa; 14/14 CI (siete workflows; [ANDY](https://github.com/Rujumagil/Conexionlaboral360/actions/runs/49975256042)). Comparación de Main 6f3a20dfbc582eb90a9ce11c3516affbe8586ceb con base común f9d151931197294f03b774a02233c852490a2f24: 5 archivos de Main (CRM legado y QA), 31 de candidato 2C, cero rutas en común. No se fusionó la cadena ni se migró producción.

## Dependencias verificadas
Orden: catálogo de activación/roles 1A, provisioning 1B1, invitaciones 1B2 (refuerza organización activa), equipo 1C, postulaciones 2A, vacantes 2B, entrevistas 2C.1, calendario 2C.2, seguimientos 2C.3, KPIs 2C.4, prioridades ANDY 2C.5. Instalar 1A–2B en orden (no asumir que Main desplegó SQL); los scripts 2C se reinstalaron tras ejecutar el flujo sin pérdida de registros de prueba. El catálogo privado y el lock de reclutador verifican rol/organización/activación/membresía vigentes. RLS y permisos SQL de tabla/RPC ya comprobados en las pruebas PostgreSQL 17 anteriores.

## Criterios de aceptación comprobados en QA

| Función | Evidencia integrada |
| --- | --- |
| Registro de postulación y vacante asignada | Dos empresas ficticias, candidatos separados; registro desde navegador llama RPC SQL real local |
| Entrevistas múltiples, estados y cambios | Suite PG17 2C.1 + una cita con alta/confirmación/reprogramación; 3 eventos y versión 3 |
| Calendario | Día, semana, mes y apertura de historial renderizados desde SQL |
| Seguimientos | Alta y completar desde navegador; 2 eventos; se conserva cronología |
| KPIs | Programación y reprogramación, tasa sin observaciones, tarea completada; contratación atribuida a nuevo titular; actor anterior conserva sus resultados |
| ANDY | Prioridades de cita/tarea solo después de activación; tras completar y reasignar, desaparecen de vista correspondiente; empresa B permanece opt-out |
| Aislamiento | Empresa B no lee actividad A; reclutador ajeno no lee; reasignación transfiere acceso; suspender organización impide cartera, sin contacto externo |
| Móvil y recuperación | Chromium 390 sin desbordamiento y cierre de sesión limpia cartera |
| Instalación repetible y legado | Reinstalación 2C no altera conteos de postulaciones/eventos/consentimiento; tabla legacy sintética conserva sentinel |

Prueba local PGlite 0.6.1 y Chromium, con sesiones sintéticas y llamadas RPC a **SQL real local** vía puente Playwright; verifica flujo de UI/SQL, no PostgREST, auth Supabase real ni Worker desplegado. Resultado final: 2 postulaciones, 3 eventos entrevista, 2 seguimiento, 1 consentimiento, sentinel intacto; precedente PG17 109/109 más negativos y concurrencia. Workflow nuevo pendiente de validación de GitHub. Prohibido presentar el resultado como certificación de producción.

## Bloqueantes de publicación/conciliación
- Verificar esquema actual, versiones y propietarios/grants efectivos del proyecto Supabase autorizado, configuración Data API y advisors; ejecutar una prueba con dos sesiones reales de entorno aislado, sin secretos ni PII. No asumir que la ruta SaaS publicada en Main está operativa.
- Auditar registros del piloto solo con agregados autorizados: identidad canónica, postulaciones/vacantes, propietario, historias/citas/resultados, consentimientos; no inventar fechas o estados, no fusionar por teléfono sin evidencia, conservar registro de origen. Proponer mapa de conciliación y verificar recuentos/duplicados/aislamiento antes de migrar. No tocar el historial de Astrid.
- Preparar respaldo y rollback por desactivación de ruta/activación, sin eliminar tablas con datos; probar entorno y revisiones sobre Main actualizado. No habilitar push, cron, comunicaciones, facturación ni IA generativa: ANDY 2C es bandeja interna de prioridades consultada, no scheduler.
- Estado: 90% candidato técnico por CI previo; prueba integral local nueva aprobada. 100% exige integración en entorno autorizado y aceptación de flujo/conciliación.
