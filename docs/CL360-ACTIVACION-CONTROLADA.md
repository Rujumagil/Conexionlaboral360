# Activación controlada: plataforma, coordinación y soporte

Este candidato no instala nada automáticamente. El acceso del panel publicado seguirá cerrado hasta validar las condiciones siguientes. El CRM legado sigue siendo el flujo operativo hasta terminar los controles.

## Antes del cambio

- Respaldo lógico reciente, cifrado o guardado localmente bajo control del propietario; comprobación de integridad y restauración aislada. No subir un respaldo, UID, cuenta o credencial a GitHub. Verificar por separado los archivos físicos y las claves administradas que requieran otro mecanismo de respaldo.
- Ejecutar el preflight de solo lectura para el espacio autorizado; revisar perfiles vigentes sin una membresía base activa. No corregir esa diferencia con cambios masivos de roles compartidos.
- Comparar el esquema real con la base de pruebas de PostgreSQL 17. Usar el job de Auth/PostgREST y regresiones de esta rama como evidencia aislada. La aprobación automatizada no activa roles.
- Mantener separados operador de plataforma, coordinación de la empresa y reclutadores. Usar UIDs de las identidades ya verificadas; no crear otra cuenta ni reasignar expedientes para obtener acceso.

## Orden de liberación

1. Instalar tablas y funciones de forma aditiva con el catálogo cerrado: base de accesos, aprovisionamiento, invitaciones y equipo, reclutamiento/vacantes/entrevistas/agenda/seguimiento/indicadores/ANDY, reporte, panel general y Soporte. Revisar privilegios y que el esquema privado no esté expuesto por PostgREST.
2. Alta con alcance de plataforma: solo operador verificado. Prueba negativa de expedientes. Activar el espacio de la empresa y sus membresías únicamente cuando todos los responsables estén identificados. Coordinación no significa propietario de la plataforma. El panel de permisos no debe habilitar clientes sin revisión.
3. Probar por separado las sesiones de operador, coordinación, reclutador y usuario sin membresía; confirmar que el CRM sigue intacto. No liberar canales ni automatizar mensajes. El contacto de Soporte se designa por empresa; las consultas técnicas quedan dentro del alcance revocable.
4. Confirmar equivalencia con el origen de los registros antes de cualquier transición; conservar el rastro histórico y las conexiones actuales. No mover datos como parte de este cambio técnico de acceso.

## Reversión

No restaurar toda la base compartida como primer recurso. Revocar solo el operador o la habilitación CL360 introducida en el cambio, preservar las tablas de auditoría y volver a la versión de la interfaz anterior si corresponde. No apagar Google, retirar el propietario compartido, borrar registros ni perder cambios posteriores. Volver a comprobar que el CRM anterior atiende a la reclutadora. Restauración completa solo ante un incidente de datos y con plan separado.
