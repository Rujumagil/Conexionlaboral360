# Pipeline privado por vacante
Módulo independiente de la cartera general. Se muestra exclusivamente si la lectura autenticada devuelve un alcance activo para el reclutador, empresa y vacante exactos. El despliegue no crea candidatos ni habilita alcances por sí solo.

Cuatro grupos de hitos auditados: captación y registro, validación externa, RH y permanencia. Cada avance es una confirmación humana individual, no una evaluación automatizada. Los hitos de contratación requieren la contratación canónica y su evento; los de permanencia requieren además la fecha cumplida, sin inferir presencia efectiva. Las evaluaciones externas son solo hitos operativos, no se almacenan datos ni resultados médicos, psicométricos o de otra clase sensible. Los importes de comisiones son configuración privada y el estado de cobro requiere confirmación del reclutador; ningún pago, facturación, transferencia o contacto externo se ejecuta. El posible bono no se cuenta como ingreso. La consulta no devuelve teléfonos ni documentos. No se copia historial de otras vacantes.

La habilitación administrativa posterior debe validar la vacante, afiliación y asignación vigentes, y las condiciones comerciales en una fuente autorizada. Deshabilitar el alcance conserva los eventos y oculta la interfaz. No modificar el rol del usuario. Uso de la sesión real del reclutador para registrar un hito; no impersonar para pruebas.

Pruebas locales: `node tests/cl360-freelance-pipeline.test.mjs` (PGlite, fixture sintético) y `node --test tests/cl360-freelance-pipeline-ui.test.cjs`. Prueba integrada usa el navegador, dos empresas sintéticas y los RPC reales.

## Extensión multivacante
La segunda migración conserva el proceso configurado, sus registros y permisos. Agrega selección por vacante, plantillas estándar (sin prueba de manejo ni cierre de garantía contractual) y completa (incluye ambos), e hitos opcionales marcados expresamente como "No aplica", nunca verdes. Los importes desconocidos permanecen nulos y no habilitan el registro de cobros. Los nuevos cobros confirmados guardan el importe configurado en el evento; no se efectúan pagos. Habilitar otras vacantes solo desde su asignación exacta y una fuente aprobada, sin copiar condiciones económicas de otra vacante.

Pruebas de extensión: `node tests/cl360-freelance-pipeline-multi.test.mjs` y `node --test tests/cl360-freelance-pipeline-ui.test.cjs`. El navegador comprueba selección, un avance real contra SQL sintético y aislamiento.
