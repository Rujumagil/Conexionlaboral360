# Acceso con Google · Conexión Laboral 360

La app conserva contraseña y recuperación. Google usa PKCE en las rutas canónicas `/crm/` y `/saas/recruiter/`. El botón se ofrece sólo cuando Auth confirma que el proveedor está habilitado. La app no provisiona miembros ni asigna roles: siguen mandando los accesos del CRM y las membresías SaaS de la cuenta autenticada. No habilita enlaces de identidad manuales, invitaciones ni acceso de candidatos.

## Verificar y habilitar

1. Confirmar el cliente web OAuth de Google Cloud destinado a **Compás One** y el público permitido. No reutilizar sin revisar un cliente de Aula u otro entorno.
2. En Google Cloud, agregar el origen JavaScript autorizado para `https://conexionlaboral360.app` y la URI de retorno exacta `https://qwxydjotwhniahaovrff.supabase.co/auth/v1/callback`. Para un cliente en pruebas, las cuentas de prueba se agregan a la audiencia del cliente sólo si corresponde.
3. En Supabase Auth de Compás One, guardar el ID y secreto directamente en el proveedor Google. No poner el secreto en GitHub, navegador, chat ni logs. En **URL Configuration**, añadir las dos URLs exactas de la app: `https://conexionlaboral360.app/crm/` y `https://conexionlaboral360.app/saas/recruiter/`. No cambiar Site URL, correo/contraseña, recuperación o las demás URLs existentes. No abrir un wildcard.
4. El interruptor Google en Supabase es de proyecto, no de página. Si el proyecto mantiene el registro activado, Auth puede crear identidades OAuth nuevas, pero una identidad sin membresía no tiene acceso a CL360. Si se requiere bloquear su creación incluso en Auth, validar por separado una política de alta de Google y su efecto sobre todo Compás One; no cambiar el registro global a ciegas.
5. Verificar en una sesión autorizada que el correo Google verificado corresponde al usuario ya registrado y conserva su identidad/folio. Confirmar rechazo de una cuenta no autorizada en el entorno aislado y probar contraseña y recuperación. El CRM y SaaS no intercambian permisos por el sólo hecho de compartir proyecto. Supervisores dependen por separado de su provisión. No enviar cuentas, códigos, tokens ni contraseñas para la prueba.
6. Para revertir sólo este frente, revertir el PR; si se habilitó el proveedor, coordinar su apagado con otras apps del mismo proyecto antes de tocarlo.

Documentación: [Google en Supabase](https://supabase.com/docs/guides/auth/social-sign-in/auth-google), [URLs permitidas](https://supabase.com/docs/guides/auth/redirect-urls) y [vinculación de identidades](https://supabase.com/docs/guides/auth/auth-identity-linking).
