# Cierre operativo de reclutamiento · 17 dic. 2026

## Recorrido del piloto que usa Astrid

1. En **Inicio**, selecciona **Mis registros**. **Equipo autorizado** es una vista compartida deliberada y no amplía el alcance de Andy.
2. En **Candidatos**, busca el expediente existente; las coincidencias no se fusionan automáticamente. **Nuevo candidato** abre el formulario de registro diario con tu cuenta, sin crear nada hasta confirmar.
3. En **Agenda**, programa o modifica una entrevista y registra asistencia, inasistencia o cancelación. Una entrevista vencida sin resultado no se cuenta como inasistencia. La contratación exige registro por separado.
4. En **Pendientes**, revisa los resultados de entrevistas y expedientes por valorar. Las tareas CRM vencidas pueden consultarse en Andy; no son el mismo conjunto que las entrevistas del calendario.
5. En **Reportes → Resumen → Exportar PDF**, elige estadísticas sin datos individuales o el detalle para uso interno. El detalle omite el campo de teléfono y las observaciones. La fecha efectiva, no el día del registro original, determina la semana de contratación.

Este cambio conserva la selección de alcance al pasar de Inicio a Candidatos, Agenda o Reportes. El directorio permite seleccionar de forma explícita al equipo autorizado. No cambia permisos ni instala tablas. Android y escritorio usan la misma lógica.

## Límites de la liberación

- El piloto actual de Astrid no es la versión SaaS multiempresa. El código SaaS integra entrevistas múltiples, cronología, tareas y KPIs, pero el esquema de postulaciones SaaS no estaba presente en la base de producción al corte del 17 de diciembre. La validación aislada no equivale a migración.
- No se modifican ni duplican expedientes de Astrid ni se activan agentes, cron, WhatsApp, push o mensajes salientes. Andy sigue consultando únicamente los registros de su sesión. Nora no se activa por este cambio.
- Antes de trasladar la operación al SaaS: respaldar y probar recuperación; conciliar expedientes, responsables, vacantes, entrevistas y consentimientos sin inventar ni fusionar datos; ensayar el mapa de transición con dos empresas ficticias; comprobar acceso y aceptar el flujo con la reclutadora.
- Validar la descarga/guardado PDF en el dispositivo habitual de Astrid: las pruebas automatizadas comprueban el contenido y la llamada al flujo de impresión, no el cuadro nativo de guardado de Android.

## Detalle verificable del panel personal
Los indicadores de la portada del piloto abren exactamente los registros contabilizados en el mismo periodo y alcance. Mantienen la distinción entre fecha de entrevista y fecha registrada de contratación. La tasa de asistencia abre el denominador verificable (asistieron y no llegaron); no incluye pendientes ni canceladas. No representa personas únicas si existen varios registros de origen. Una consulta fallida borra el detalle previo; cambiar de periodo o alcance cierra la selección. Abrir un expediente desde «Mis registros» conserva la restricción al reclutador de sesión, incluso al mostrar coincidencias de origen. La opción de volver regresa al panel personal. No se cambian roles, autenticación, permisos, datos ni canales.
