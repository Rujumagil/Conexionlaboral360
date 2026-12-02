# Chatito QA · Conexión Laboral 360

Prueba local y desechable del procedimiento SQL de alta desde Messenger. Desde esta carpeta:

```bash
npm ci --ignore-scripts
npm test
```

Cada ejecución abre PostgreSQL en memoria, carga el procedimiento del repositorio y simula la identidad `chatito-qa@example.invalid` con un rol operativo local. Crea exclusivamente una vacante de prueba y conversaciones sintéticas. No usa credenciales ni acceso de producción, no envía correo y no se conecta a Meta.

Valida consentimiento y revisión, propiedad del chat, alta y teléfono, seguimiento, idempotencia y separación entre seguimiento y cita. La identidad no inicia sesión en Supabase Auth: este ensayo no verifica la interfaz, las políticas de producción, ni la recepción de mensajes reales.
