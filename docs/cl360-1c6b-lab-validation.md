# CL360 1C.6b — Validación 22 diciembre 2026

- Base PostgreSQL aislada: 26/26 comprobaciones y 3/3 accesos autorizados.
- Emisor Compás One: 38/38 pruebas locales.
- Dos empresas ficticias: aislamiento aprobado.
- Eco sobre esquema real: 3/3, concurrencia 2/2 sin duplicados.
- Eliminación y replay: no se resucita el mensaje; política de retención automática pendiente.
- Auth/PostgREST locales: sesión real y E2E con proveedor simulado aprobados.
- Meta Laboratorio: entrada real recuperada por Graph, un envío real aceptado, historial único y recepción confirmada por operador. Alcance cerrado y credencial temporal retirada.
- Panel: copia sanitizada del historial visible para el reclutador autenticado.

No hubo cambios de producción. No se validó el callback externo en vivo ni se habilitó el botón de envío comercial. Antes de publicación: revisión de permisos, migraciones, pruebas de regresión, ruta autenticada de envío y plan de activación/retención.

- Regresión PostgreSQL local: 111 resultados PASS, incluido eco sin recibo, recibo incorrecto y adopción autorizada.
