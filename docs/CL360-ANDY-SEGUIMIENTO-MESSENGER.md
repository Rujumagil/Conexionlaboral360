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
