# Dashboard ejecutivo y operacional compartido
## Composición
- Cabecera más compacta, empresa autorizada y actualización; mismo layout para todos.
- Seis tarjetas accionables: vacantes activas asignadas, postulaciones nuevas por contactar, entrevistas abiertas de hoy, seguimientos vencidos, plazas objetivo y conversaciones abiertas cuya última entrada no tiene una salida aceptada posterior. El último indicador no equivale a un candidato ni atribuye al humano/THAY. Sólo se excluyen dos conversaciones de prueba confirmadas en el workspace G&C (no se excluyen las mismas claves en otras empresas); se muestra el conteo de exclusión, sin afectar la bandeja real. No inferir pruebas por nombres, números o texto.
- Meta semanal fija por persona/empresa; si no existe, “Meta no configurada”. Si falla RPC, “Sin datos” y sin cifras antiguas.
- Prioridades accionables y etapa actual asignada. Distribución por etapa no es un embudo de transiciones.
- Resultados Día/Semana/Mes por actor y fecha efectiva, asistencia = asistieron / (asistieron + no asistieron); sin denominador no se calcula porcentaje. Tendencia 4 semanas, actual parcial, sin objetivo retrospectivo.
- Recepción THAY y campañas como accesos secundarios; sin mezclar candidatos, conversiones o ROI sin atribución.
- G&C: bloque compacto de historial anterior al final de Inicio; 4 indicadores y selector semanal, detalle en Reportes. Las cifras anteriores no se suman a KPI canónicos; Eterni no muestra datos G&C. No hay mensajes anteriores en el dashboard.
## Datos
No copias ni persistencia local. Candidate SQL read-only agrega sólo vacantes activas asignadas y evidencia de mensajes con acceso habilitado y mismo workspace/actor, sin leer cuerpo, contacto, ni conversación de otras empresas. Usa rol exacto del RPC existente; no muestra contador de Messenger para supervisor. Cifras definitivas de contratación por eventos canónicos siguen en RPC existente.
## Revisión
Diseño responsive con iconos SVG sin textos alternativos redundantes, navegación teclado, gráficos CSS y texto accesible. QA usa datos ficticios en ambas empresas y capturas Chromium 1440/390. No activa despliegue, pagos, nuevas campañas, mensajes ni producción.
