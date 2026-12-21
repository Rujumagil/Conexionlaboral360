# Retención de expedientes de origen Qualtia (borrador cerrado)

**Esta migración no borra nada, no inicia tareas y no habilita borrado automático.** Alcance exclusivo de fichas creadas al tomar una solicitud de la cola privada Qualtia/Eterni. No reusar para G&C, nómina, otros expedientes, otros canales ni la arquitectura multiempresa sin aprobación separada.

## Proveniencia: integrar antes del primer expediente real

Aplicar `docs/cl360-qualtia-retention.sql` después del SQL de intake. En la función existente `public.cl360_qualtia_intake_take`, mantener la relectura idempotente (`q.taken_at is not null`) **antes** de crear un expediente. Tras llamar a `cl360_saas_create_linked_application`, exigir que `(saved->>'created')::boolean IS TRUE` y que el ID devuelto sea válido; ante error o reutilización inesperada, fallar sin tocar registros. Tras actualizar `application_id` y `taken_at` y limpiar nombre/teléfono de la cola, ejecutar:

```sql
perform cl360_saas_private.qual_retention_mark(q.id,created_id);
```

La transacción completa revierte si la procedencia no se puede comprobar. El marcador captura sólo el ID de la persona **creada por esa toma**. Una fila histórica sin marcador, o cualquier reclamación que reutilizó un expediente, **no** es candidata al borrado automático; no rellenar por nombres, teléfonos, fecha de captura o similitud.

## Fecha y ejecución

- Fecha de cierre: el evento humano exacto, de la misma versión y expediente, que dejó la etapa terminal `closed` o `hired`. No se usa la fecha de alta, un cambio de reloj mutable ni el vencimiento de la prueba. El vencimiento se calcula un año calendario después de ese evento, en el horario operativo de México. No borra expedientes abiertos ni aquellos sin evidencia válida de cierre.
- La caducidad de 30 días de la cola pendiente y limpieza de hashes se mantiene independiente. Una vez tomada la ficha, el nombre y teléfono ya no existen en la cola; el comprobante de consentimiento vinculado se elimina con el expediente cuando vence.
- La rutina sólo procede cuando el marcador y sus claves congeladas corresponden a la solicitud, vacante, historial y aplicación originales. Al vencer, elimina sólo el expediente y registros de entrevistas, tareas, eventos y reasignación que lo referencian de forma exacta. Sólo borra a la persona de origen si **no** hay otro expediente referenciándola. No toca personas compartidas o ajenas. Una referencia nueva no contemplada o un candado concurrente revierte todo el expediente y se reporta para revisar; no ampliar cascadas.
- `select cl360_saas_private.qual_retention_prune()` como operador autorizado sólo da conteos; no revela datos o IDs. `qual_retention_prune(true,25)` sólo puede ejecutar si otra aprobación de operación habilita el interruptor privado. Ni una migración ni el opt-in de candidato lo activan. Los permisos quedan negados a API, roles públicos y de servicio.

## Antes de activar el calendario de eliminación

1. Confirmar evidencia de toma y cierre en ambiente aislado, con dos cuentas y recorridos terminales `closed` / `hired`, caso abierto, persona compartida, filas no relacionadas y un FK desconocido que debe bloquear. Inspeccionar permisos y FKs del ambiente real; no hacer borrado de prueba con registros reales.
2. Verificar que la configuración de backups/retención del proveedor y cualquier exportación fuera del producto siga el procedimiento aprobado. Revisar excepciones formales aplicables y **no activar automáticamente** si un caso necesita conservación; este borrador no tiene gestión de excepciones por persona. No prometer borrado retroactivo de backups por esta función.
3. Hacer el primer conteo en modo seco y revisar los resultados. Para autorizar eliminación irreversible, decidir por separado la activación, frecuencia, rol dueño de la tarea, supervisión y alerta con conteos (sin PII). El cron de la cola pendiente no debe invocar esta rutina hasta esa decisión.
4. Los reportes exactos basados en expedientes activos dejan de incluir los que ya vencieron. Si se requieren métricas históricas, diseñar agregados irreversiblemente anónimos por separado: no conservar expedientes ni una nueva tabla de identidades sólo para mantener un KPI.
