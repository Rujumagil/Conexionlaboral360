# Supervisor de reclutamiento SaaS

El supervisor activo y expresamente habilitado usa la misma ruta personal: **Mi reclutamiento** conserva las reglas de asignación de expedientes, vacantes, entrevistas, seguimientos y recordatorios internos; **Mi equipo** consulta sólo totales autorizados del espacio seleccionado. La vista no cambia los permisos de administración, asignación, canales o detalle ajeno, ni incorpora datos del CRM anterior.

## Corte semanal G&C

Lunes a sábado, Ciudad de México. El reporte cuenta una vez cada identidad ya registrada por etapa, con crédito para el primer actor elegible que registró esa etapa durante la semana. No concilia identidades duplicadas por teléfono. El equipo activo y el supervisor se muestran por separado; el total suma esas filas una vez, no a otros supervisores ni a personal inactivo. «Contactado» es una etapa registrada, no una confirmación de entrega. La etapa «Contratado» no establece fecha de ingreso. Aprobados, expedientes integrados, ingresos efectivos y metas no tienen fuente validada en este flujo y se muestran «Por confirmar», sin derivar porcentajes ni brechas. Exportación XLSX agregada, sin teléfonos, nombres de candidatos ni identificadores.

## Orden de activación y reversión

Reaplicar, en orden y en un entorno autorizado: `cl360-saas-access-foundation.sql`, `cl360-saas-recruiter-applications.sql`, `cl360-saas-vacancies.sql`, `cl360-saas-interviews.sql`, `cl360-saas-calendar.sql`, `cl360-saas-followups.sql`, `cl360-saas-recruiter-kpis.sql`, `cl360-saas-andy-reminders.sql` y `cl360-saas-supervisor-report.sql`. La instalación sola no activa supervisores. Una vez verificada la sesión y el rol de la persona designada, acreditar el permiso reemplazable en `cl360_saas_supervisor_activation` por empresa y asignarle exclusivamente sus propias vacantes mediante el flujo autorizado. Antes de producción: respaldo, prueba real Auth/PostgREST del entorno autorizado, revisión de registros y conexiones. Si se revoca la activación se vuelve a denegar ambas vistas al consultar; además se puede revertir el PR. El informe no conecta Messenger, WhatsApp ni otros canales, ni invita a usuarios.

## Separación de responsabilidades

- **Administrador general de plataforma:** gestiona empresas y sus accesos a CL360. Su rol global no concede expedientes, candidatos, agenda, mensajes, seguimiento ni reportes nominativos. No usan owner/admin de G&C como atajo para este panel.
- **Coordinación de G&C:** supervisor activo con habilitación individual exclusivamente en G&C, su bandeja personal por asignación y el reporte agregado de su equipo. Sin administración de plataforma, otras empresas o canales ajenos.
- **Reclutadora 1:** conserva su identidad, historial, asignaciones, agenda y conexiones. No duplicar ni reasignar expedientes al habilitar coordinación. Otras plazas se habilitan individualmente cuando se designen.

Google verifica identidad; no otorga acceso ni roles. En esta ruta SaaS sigue en piloto. Antes de aplicar, comprobar con el UID existente y sesiones separadas qué se permite y qué se deniega; conservar en paralelo el flujo vigente y no actualizar roles compartidos de otros productos sin evaluación.

## Vista ejecutiva y organización
Los indicadores del líder suman solamente los reclutadores activos del equipo; la gestión propia del líder se puede consultar por separado. La tabla y el Excel mantienen el corte y los criterios originales. Al cambiar de empresa, cerrar sesión o recibir un error, se descarta la vista y el detalle anterior. La actualización manual resalta cambios de conteo para el mismo ámbito y fecha; no simula actividad ni añade suscripciones automáticas.

En «Mi reclutamiento», el selector se limita a empresas y espacios autorizados que devuelve la sesión. Las tarjetas muestran la distribución actual de todas las asignaciones; pulsar una etapa filtra la lista ya autorizada. El filtro de vacante usa el nombre registrado en los expedientes cargados; etiquetas iguales se agrupan, sin producir métricas por vacante ni afirmar cobertura de expedientes no cargados. Los resultados por periodo siguen siendo personales y por espacio. No cambian SQL, roles, canales ni el CRM anterior.
