# Entrada común del reclutador · transición G&C

Borrador. No migrar expedientes, no crear vacantes, no activar permisos ni modificar planes con este PR.

## Estado verificado (23/dic/2026, sólo conteos y metadatos)

- CRM anterior G&C: workspace c7ab2a78-08e0-4a29-8a3b-fadaf244002f; 5 vacantes activas, 26 registros semanales de Astrid.
- SaaS G&C: workspace 055b611b-aefe-4f3b-a80e-74042f7ff166; Astrid es recruiter activo (core chat_agent), 0 vacantes activas y 0 postulaciones asignadas, 3 conversaciones Messenger asignadas.
- Su membresía legacy manager es distinta. El espacio canónico sólo tiene una membresía de producto: la reclutadora. No se sustituye por admin, porque eso rompe la autorización de reclutamiento y Messenger. Un candidato independiente aborda administración de catálogo sin cambiar esas membresías.
- Eterni y otras empresas conservan su espacio SaaS independiente. No se importan candidatos, teléfonos, agenda, resultados de campañas, mensajes ni tablas legacy.

## Comportamiento de entrada

Usuarios exclusivamente SaaS que llegan al CRM antiguo y obtienen un rol verificado recruiter/supervisor irán a /saas/recruiter/#inicio. Usuarios exclusivamente legacy preservan su CRM y accesos. El piloto de equipo legacy con viewer/inactive + perfil activo sigue igual. En una doble membresía G&C se habilita un acceso explícito al MISMO centro de reclutamiento moderno para el espacio G&C. Mientras el catálogo esté incompleto o no se pueda verificar, ese acceso es opcional y el CRM anterior permanece disponible para continuar las operaciones sin pérdida.

La redirección por defecto de G&C dual sólo se admite en la raíz CRM sin parámetros ni fragmento y si están comprobadas las 5 fichas legacy activas EXACTAS y sus cinco códigos correspondientes, activos y asignados al actor por el RPC de SaaS, **además de la ruta web canónica verificada**. El gate de entrada web está explícitamente cerrado: asistente/index.html usa cl360-apply y docs/cl360-thay-gc-ready.sql inserta en cl360_candidates legacy; nuevas postulaciones web aún llegan allí. Ni siquiera un catálogo completo autoriza redirección automática. La revisión previa a autorizar la población del catálogo debe confirmar que el flujo de postulación web, agenda y reportes pueda operar; el puente histórico no sustituye esa validación. No redirige deep links, notificaciones, agenda, expedientes, campañas ni una entrada histórica explícita. El centro nuevo ofrece acceso a la operación anterior y recepción web en transición sólo para el espacio G&C seleccionado, después de verificar la misma sesión y la membresía activa legacy. Es un enlace autorizado, no una combinación de métricas. La entrada histórica usa `/crm/?legacy=1`, conservando el parámetro al navegar. Se puede volver en cualquier momento al centro común. La selección de empresa desde URL sólo se acepta si figura en los espacios SaaS autorizados; ninguna de las dos rutas concede permisos.

Una diferencia del diseño respecto al producto final es deliberada: no se ocultará operativa existente detrás de un cero de datos moderno (catálogo y solicitudes aún no están poblados). El catálogo es una proyección explícita, no una copia del historial.

## Reconciliación de catálogo pendiente

| Slug de fuente activo comprobado | Código destino estable | Zona pública aprobada | Objetivo real de contratación |
| --- | --- | --- | --- |
| coto-la-cima | GC-COTO-LA-CIMA | Miravalle | 10 |
| coto-magnolias | GC-COTO-MAGNOLIAS | San Agustín | 10 |
| coto-montero | GC-COTO-MONTERO | Zona del Parián | 10 |
| obra-sutaj | GC-OBRA-SUTAJ | Revolución | 10 |
| servicio-colon | GC-SERVICIO-COLON | Zona de Colón / Centro Sur | 10 |

Todos tienen public_work_zone vacío en fuente, pero el adaptador público revisado assets/cl360-public-jobs.mjs contiene exactamente este mapeo de slugs y zonas. Junior confirmó 10 puestos por zona el 23/dic: 50 plazas en cinco fichas, no 50 vacantes artificiales. No se añaden domicilios, horarios, salarios, cupos distintos ni sedes no confirmadas. El código se deriva del slug, no de datos personales. La meta operativa semanal (cinco contrataciones efectivas) es otro indicador, no se confunde con estas plazas.

Plan de preparación:
1. Zonas públicas por slug verificadas; objetivo inicial confirmado 10 por puesto. Verificar catálogo activo exacto, sin slugs duplicados; verificar que no hay destinos con código conflictivo ni referencias incompatibles antes de ejecutar.
2. Establecer capacidad autorizada de administración de catálogo para Astrid sin modificar su rol recruiter/chat_agent ni otros tenants (PR separado). No cambiar plan ni roles de equipo.
3. Aplicar una reconciliación transaccional exacta por workspace con auditoría, claves únicas (workspace_id,code) y (workspace_id,vacancy_id,user_id). Si código ya existe, comprobar título/zona/objetivo/estado; nunca sobreescribir diferencias. Si coincide, asignar una vez; si hay conflicto abortar. Comparar totales por estado y assignments antes/después. No copiar PII ni historial.
4. Validar con prueba autenticada de G&C y de un segundo tenant: cinco vacantes visibles, flujo de entrada web/THAY actual (sin enviar candidatos de prueba reales), Messenger, historial explícito, agenda/seguimientos y reportes. Confirmar que no se ocultan o mezclan registros anteriores. Sólo después de implementar y verificar una recepción canónica de nuevas postulaciones web consentidas, validar agenda/reportes/histórico y catálogo completo, cambiar explícitamente el gate de default modernizado.
5. Rollback de interfaz: revertir la ruta/bridge; no borrar registros, permisos, auditoría ni expedientes. Si vacantes ya vinculadas a aplicaciones, no eliminarlas. Los registros legacy permanecen en su fuente. 

Tests: helper de ruta puro, navegador Chromium con dos empresas y actores, catálogo incompleto/completo, selección de empresa, historial legacy, acceso móvil, legacy-only y no autorizado. Los tests existentes de SaaS usan SQL aislado con dos tenants. No se ha modificado producción ni enviado mensaje alguno.

CI apilada anterior: 19/19 aprobadas. La rama se rebasa sobre el main que ya contiene #196; la validación exacta posterior a este rebase se vuelve a ejecutar antes de integrar.
