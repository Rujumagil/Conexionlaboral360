# Transición del CRM de Astrid a CL360 SaaS

## Conciliación previa de solo lectura

`cl360-recruiter-transition-preflight.sql` devuelve solo totales para un espacio activo y un único perfil vigente. No devuelve nombres, teléfonos, notas ni identificadores de candidatos. Las categorías son excluyentes; una coincidencia única con vacante válida es **una propuesta para revisión humana, no una autorización de importación**. Los vínculos confirmados válidos se cuentan aparte y no resuelven vacante ni consentimiento. Teléfonos coincidentes de otro reclutador o de otra empresa no se utilizan.

## Secuencia de transición

1. Mantener intacta la agenda actual. Tomar un respaldo cifrado y restringido antes de la migración, y verificar recuperación en un entorno aislado. Conservar el registro de origen y la procedencia de la agenda.
2. Ensayar el nuevo workspace y el rol específico Reclutador con cuentas ficticias. La membresía base y la membresía SaaS deben verificarse por separado. Un acceso del piloto anterior no acredita permisos para el nuevo.
3. Definir con Astrid el mapa de vacantes reales. Vincular cada expediente aprobado a una postulación explícita del mismo espacio; no inferir la vacante por zona, teléfono o texto libre. Las coincidencias de identidad aprobadas solo ayudan a revisar. No crear consentimiento por defecto.
4. Si procede una transición paralela, iniciar con postulaciones nuevas; la cartera previa permanece en la agenda actual hasta confirmar identidad, vacante y trazabilidad. No contar dos veces los mismos resultados ni llevar citas sin resultado como inasistencias. Mantener notificaciones y agentes externos desactivados.
5. Antes de habilitar el día a día: validar altas, informes personales, múltiples entrevistas, historial, permisos de dos empresas y rollback de acceso sin borrar datos. La aplicación sigue en el piloto anterior hasta una aceptación de la reclutadora.

No hay DDL, escritura de datos ni cambio de roles en esta entrega.

## Prueba reproducible

Con `@electric-sql/pglite@0.6.1` instalado en el entorno de pruebas, ejecutar:

```sh
node --test tests/cl360-transition-preflight.qa.cjs
```

Usa datos ficticios en PostgreSQL local y ejecuta la consulta en transacción de solo lectura. Verifica que dos perfiles coincidentes bloquean la conciliación, que no aparecen coincidencias de terceros y que ni los números coincidentes ni los vínculos antiguos autorizan importaciones.
