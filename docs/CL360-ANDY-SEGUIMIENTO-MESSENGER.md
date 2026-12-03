# ANDY: seguimiento privado después de Messenger

1. Una reclutadora con acceso a **Mensajes** toma el control humano.
2. Registra o vincula un expediente con autorización. Tanto la conversación como el expediente deben estar asignados a esa cuenta.
3. En **Hablar con Andy** aparecen sus casos por revisar. El enlace abre el chat exacto y el panel privado **¿Qué pasó con [candidato]?**. No se publica en Messenger ni se envía al modelo.
4. **No respondió** conserva la etapa y pide fecha de seguimiento; **Ya lo contacté** actualiza el contacto (y cambia de Sin contactar a Contactado), con seguimiento opcional; **Confirmé una entrevista** requiere fecha futura acordada, cambia a Entrevista y deja la actividad en **Seguimientos → Agenda inteligente**. El calendario del registro semanal no se modifica.
5. La consulta de pendientes es de solo lectura. No toma ni suelta el chat, no cambia la etapa al abrir y no envía mensajes. Las acciones siempre requieren una confirmación humana. La base rechaza cambios sobre estados que ya cambiaron o sobre chats reasignados.

## Publicación y aceptación

Aplicar la migración `20261202205000_cl360_andy_handoff_outcome.sql` antes de publicar la interfaz. No concede permisos nuevos de Messenger a cuentas de solo consulta del trabajo semanal. En un entorno de pruebas, revisar con un caso ficticio que el chat esté ausente antes de tomar el control, que solo la cuenta asignada vea la pregunta, y que una entrevista confirmada aparezca una sola vez en Agenda inteligente con la fecha acordada.

Pruebas locales:

```bash
node --test tests/cl360-andy-handoff-outcome.test.cjs
npm --prefix qa/andy-handoff ci --ignore-scripts
npm --prefix qa/andy-handoff test
```

### Qué cubre el piloto de Compás One

La prueba local comienza con una conversación ficticia ya recibida en la bandeja:
no llama el webhook de Meta, no envía mensajes y no crea registros externos.
Usa las funciones SQL reales de toma de control, alta revisada y seguimiento
privado. Dos intentos de registrar el mismo chat devuelven el mismo expediente.
Verifica también que no haya una entrevista antes de la confirmación, que un
reintento no duplique la actividad y que el permiso caduque al soltar el chat.

La entrega del webhook y la deduplicación del mensaje entrante se verifican
separadamente en Compás One. Sin esas verificaciones en un entorno aislado
con el esquema instalado, no se considera certificado Meta → One → CL360.

### Comprobación local de la interfaz

`npm --prefix qa/andy-handoff test` ejecuta también la interfaz real de
Mensajes y el renderizador de Agenda inteligente en un DOM simulado, con
PostgreSQL en memoria. Comprueba que el control humano antecede a la pregunta,
que el formulario no guarda sin marcar la confirmación, y que el filtro
**Entrevistas** muestra una sola fila incluso si se repite la operación.
No carga recursos externos, no usa candidatos reales y no afirma que una
vista previa de Cloudflare o un inicio de sesión real ya estén verificados.

### Piloto cerrado en el mismo proyecto

La migración instala la función **apagada**: la tabla de autorización empieza
vacía. La pregunta y su registro requieren una habilitación para una
conversación y su responsable concretos, con vigencia máxima de 24 horas.
Se mantienen las comprobaciones de control humano, responsable del expediente
y consentimiento. Este permiso no se concede a usuarios desde el navegador.

Antes de habilitar: verificar que es el chat de prueba autorizado, comprobar
teléfono y vacante sin inventar datos, y verificar que el responsable actual
está autorizado y es también el del expediente. No incluir otras conversaciones,
no enviar mensajes de prueba a Meta, y no hacer pruebas en la agenda semanal.
Al terminar, revocar la habilitación; hacerlo no borra ni modifica resultados
guardados. En producción, cualquier cita de ensayo requiere acordar antes
cómo identificarla y retirarla de la agenda de operación. No aplicar con una
activación por defecto ni mezclado con la publicación de Compás One.
