# Administración general de CL360
La ruta `/saas/platform/` corre separada de `/saas/recruiter/`. Lista sólo empresas con espacios ya registrados en el catálogo CL360. Permite pausar y reanudar un acceso de producto ya establecido, con estado esperado y auditoría. No activa espacios pendientes, no cambia roles, no da acceso a expedientes ni altera cuentas, facturación u otros productos.

## Habilitación controlada
Aplicar la base CL360 y este módulo sólo en entorno aislado. Probar sesión real Supabase Auth/PostgREST para operador, supervisor de una sola empresa, reclutador y usuario sin autorización. Usar los UID verificados; no codificar correos en GitHub. El operador no necesita membresía de reclutamiento. El coordinador debe ser supervisor solamente en su empresa y una activación separada le permite la vista de métricas agregadas. No cambiar el registro previo ni las conexiones de la Reclutadora 1. Requiere respaldo y reconciliación con el CRM actual antes de producción. La credencial de servicio nunca se usa en el navegador.

Revocar el operador por catálogo con servidor autorizado, o revertir la UI sin eliminar auditoría ni historial de acceso. Si una empresa no está provisionada o luce pendiente, no se puede activar aquí: completar su control de onboarding antes de conceder acceso. El acceso por correo/contraseña conserva la sesión compartida; alcance de Google directo para esta ruta no forma parte del cambio.

## Panel ejecutivo

Aplicar el resumen `cl360-saas-platform-overview.sql` después del control de plataforma. Resumen distingue empresas únicas de espacios y muestra estado efectivo, no números de ATS. Empresas usa paginación y filtros de los espacios cargados. Actividad muestra los últimos 12 cambios de disponibilidad confirmados, sin UUID de usuarios ni detalles de candidatos. El historial no es una pantalla de aprobación para nuevas altas.
