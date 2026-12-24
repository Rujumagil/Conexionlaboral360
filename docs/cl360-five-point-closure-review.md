# CL360 — cierre de experiencia de reclutamiento (24 diciembre 2026)

## Este cambio
- Reloj autorizado de Messenger al lado del contacto (amarillo, naranja al faltar <=1 h; no habilita envíos). La prueba de navegador diferencia la etapa ATS canónica y la etiqueta de puntos de progreso; ambas son intencionales. Se reproduce el fallo del selector anterior con Chromium local y se comprueba 320/390 px sin desbordamiento.
- Agenda: confirmación y recordatorio como borradores editables, revisión de resultados vencidos, reprogramación e inasistencia comprobada; guardias de alcance al abrir tareas. No incluye transporte ni escritor automático.
- Panel de calidad: una consulta agregada separada de la cohorte operacional. Excluye marcadores QA inequívocos, no presupone que un registro sin marca sea real verificado; usa personas distintas, eventos y confirmaciones humanas vigentes. Las tasas con denominador cero son nulas. Viabilidad y contratos efectivos se muestran sin evidencia hasta contar con sus propias fuentes. El SQL es candidato de solo lectura y el módulo no bloquea la interfaz cuando el RPC falta.

## Validación y pendientes fuera de este cambio
- Continuidad THAY oficial: candidato local (20 pruebas de SQL simulado + 6 de entrada firmada); conversación por referencia y una pregunta por turno, optout/ventana/toma humana. No se activa sin aviso específico de Messenger, sender con reserva durable, eco real y prueba controlada.
- Embudo: 29 pruebas en PostgreSQL 17.12 single-user, 26 llamadas Edge locales, hasta asistencia y registro de contratación por humano; el estado actual y la documentación se prueban sin inventar viabilidad. El candidato de registro automático y su proyección de evidencia siguen sin desplegarse por falta de prueba física multisesión. No habilitar como si se hubiera verificado concurrencia real.
- No se modifican permisos, credenciales, datos reales, envíos, campañas, reglas de THAY, pagos ni asignaciones. No automatizar rechazo/contratación ni inferir viabilidad de respuestas declaradas.
