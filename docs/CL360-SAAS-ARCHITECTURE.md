# CL360 SaaS — fase 0: arquitectura y auditoría (#54)

## Alcance y evidencia
Auditoría de solo lectura en Compás One, 16 dic 2026 (fecha local), contrastada con el CRM en main. No modifica esquema, datos, permisos, configuración, facturación ni despliegues. Ejecutar `docs/cl360-saas-inventory.sql` con un operador autorizado; devuelve exclusivamente metadatos de catálogo, nunca expedientes, valores de usuarios, cuerpos de funciones o tokens. Resultado de esa consulta comprobado contra la base real.

| Inventario | Resultado |
|---|---:|
| Tablas públicas CL360 | 29 |
| Tablas con RLS habilitada | 29 |
| Tablas con columna workspace_id | 23 |
| Políticas | 40 |
| Políticas con referencia literal al piloto | 12 |
| Funciones CL360 (incluye esquema privado del equipo) | 40 |
| Funciones con referencia literal al piloto | 26 |
| Funciones SECURITY DEFINER | 25 |
| Restricciones con referencia literal al piloto | 7 |

RLS habilitada no equivale a aislamiento validado. Una tabla sin política puede ser intencionalmente privada; revisar grants y rutas privilegiadas, no abrirla para resolver errores. Una referencia literal puede ser una protección deliberada del piloto; no eliminarla indiscriminadamente. La consulta no descubre alias indirectos, llamadas de Workers/Edge Functions, permisos efectivos ni rutas de almacenamiento; éstas son comprobaciones obligatorias adicionales.

## Base reutilizable
- `organizations`, `workspaces`, `workspace_members`, `workspace_invitations` ya existen. Usarlos como identidad organizacional y membresía a nivel del ecosistema.
- `workspace_subscriptions` ya existe; verificar relación con catálogo y entitlements antes de añadir facturación. No reutilizar automáticamente planes de otros productos.
- `cl360_recruiter_profiles` y `cl360_recruitment_teams` tienen claves compuestas por workspace. Los registros semanales tienen FK compuesta hacia el perfil. Conversaciones y seguimientos tienen vínculos de candidato que incluyen workspace. Conservar esas garantías.
- Los roles globales de membresía e invitación son compartidos por otros productos y restringidos por CHECK. No conceder permisos comerciales convirtiendo reclutadores en sales/admin globales. El piloto de equipo usa un acceso excepcional con membresía viewer/inactive; preservarlo hasta una migración explícita y validada.
- El CRM selecciona un único workspace en el arranque y reutiliza ese contexto en lecturas, escrituras y UI. La interfaz de piloto también contiene etiquetas de equipo específicas. No cambiar esa constante sin migrar las garantías del backend.
- Los candidatos actuales tienen unicidad por workspace/teléfono/vacante; eso no constituye una identidad canónica independiente de las postulaciones. Coordinar con #47.

## Decisión propuesta: aislamiento comercial explícito
Una organización cliente puede tener uno o varios workspaces autorizados. La primera entrega comercial soportará un workspace CL360 por cliente; el identificador oficial de aislamiento es workspace_id. Las empresas contratantes de una agencia se modelan dentro de ese workspace; no confundirlas con organizaciones suscriptoras.

1. Registro de activación CL360 por workspace (administrado por servidor) separado de la membresía y del estado de suscripción. No habilita automáticamente ningún workspace Compás.
2. Rol CL360 específico por miembro, vinculado a la clave compuesta de workspace_members. Roles propuestos: propietario/administrador CL360, supervisor, reclutador, colaborador. Validar estado activo de workspace, activación, membresía y rol CL360 en cada operación del producto.
3. Dueño/administrador CL360 gestiona equipo y configuración del propio workspace. Supervisor ve equipo explícitamente autorizado. Reclutador ve sus asignaciones y vacantes permitidas; colaborador, sólo recursos explícitamente asignados. No conferir poderes globales. Invitación y revocación por flujo de servidor; verificar identidad, estado, expiración y roles en aceptación.
4. Contexto de sesión: lista de espacios autorizados derivada de servidor; si hay más de uno, selector explícito. Workspace de entrada no es autorización. Limpiar estado, cachés, canales y respuestas asíncronas al cambiar contexto o cerrar sesión. Sin fallback al espacio de otro cliente.
5. Transición piloto: mantener rutas actuales intactas hasta probar la nueva ruta aislada y reconciliar permisos. Los permisos comerciales no se obtienen mediante las excepciones de piloto. No migrar expedientes históricos con consentimientos inferidos.
6. Incorporación: primero control de acceso y provisioning manual autorizado, luego invitaciones, ATS y suscripción. No aceptar pagos hasta validar seguridad y disponibilidad.

## Pruebas que bloquean la salida
Usar base aislada y datos completamente ficticios (organización A, B; dos reclutadores por A; usuario revocado; usuario sin activación CL360 y administrador del producto distinto).
- A no puede leer, insertar, editar, reasignar, eliminar, exportar, descargar, recibir mensajes ni consultar KPIs de B, incluso manipulando identificadores, URL, filtros o RPC.
- Reclutadores A1/A2 sólo acceden a asignaciones propias o colaboración explícita. Supervisor sólo equipo permitido. Administrador CL360 no adquiere permisos globales.
- Usuario con acceso a otro producto o workspace suspendido/revocado no puede ingresar ni obtener datos por API; los cambios de contexto no mezclan resultados de solicitudes anteriores.
- Revisar políticas permisivas en conjunto (OR), USING/WITH CHECK, grants, funciones definer, FKs compuestas, vistas, almacenamiento, límites y canales. Pruebas directas bajo roles reales y pruebas de integraciones.
- Portal público muestra únicamente vacantes publicadas del sitio solicitado; ninguna candidatura ni dato interno.
- Repetir regresiones del piloto actual; comprobar recuentos, historial, autorización, agenda y reportes. Migración reversible e idempotente, con evidencia de conciliación.

## Siguiente PR
Implementar activación y membresías específicas CL360 (esquema aditivo + pruebas PostgreSQL de aislamiento), sin tocar políticas del piloto. Después verificar lista de workspaces y selector de sesión. El nombre y el esquema definitivos están pendientes de revisión; no es una migración aprobada.

Estado de fase 0: inventario inicial de BD y arranque CRM verificado; inventario integral de Workers, funciones Edge efectivamente desplegadas, almacenamiento, grants efectivos y pruebas cruzadas pendiente. No declarar el producto listo para vender.
