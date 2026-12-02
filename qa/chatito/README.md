# Chatito QA · Conexión Laboral 360

Prueba local y desechable del procedimiento SQL de alta desde Messenger. Desde esta carpeta:

```bash
npm ci --ignore-scripts
npm test
```

Cada ejecución abre PostgreSQL en memoria, carga el procedimiento del repositorio y simula la identidad `chatito-qa@example.invalid` con un rol operativo local. Crea exclusivamente una vacante de prueba y conversaciones sintéticas. No usa credenciales ni acceso de producción, no envía correo y no se conecta a Meta.

Valida consentimiento y revisión, propiedad del chat, alta y teléfono, seguimiento, idempotencia y separación entre seguimiento y cita. La identidad no inicia sesión en Supabase Auth: este ensayo no verifica la interfaz, las políticas de producción, ni la recepción de mensajes reales.


## Prueba opcional con Supabase Auth real, en local (Linux amd64)

Para comprobar además la contraseña y la identidad con el servicio oficial de Auth, ejecuta este bloque desde `qa/chatito`. Los procesos solo se enlazan a `127.0.0.1`, sin correo saliente. El comando se puede repetir en el mismo directorio temporal para reutilizar la cuenta. No compartas el archivo de credenciales generado.

```bash
qa="$PWD"
sandbox="$(mktemp -d)"
cp auth-smoke.mjs "$sandbox/"
cd "$sandbox"
npm install --no-audit --no-fund embedded-postgres@17.12.0-beta.19 pg@8.16.3
curl -fL https://github.com/supabase/auth/releases/download/v2.199.0/auth-v2.199.0-amd64.tar.xz -o auth.tar.xz
tar -xJf auth.tar.xz
node auth-smoke.mjs "$qa/schema.sql" "$qa/../../docs/cl360-messenger-reviewed-intake-v2.sql"
```

Se inicia el servicio oficial de Auth, se verifica una sesión con una cuenta local y se usa la identidad devuelta para registrar una conversación sintética mediante el procedimiento SQL. No se prueba aún la interfaz web ni el webhook de Meta.
