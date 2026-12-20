# Centro de conexiones de CL360
La ruta del piloto es `/crm/?vista=conexiones`. El acceso sigue dependiendo de la sesión y del perfil habilitado del CRM. No es una consola para administrar otras empresas. No muestra correos externos, identificadores de proveedor, tokens ni datos de otros reclutadores.

## Disponible en esta entrega
- Cuenta propia: confirma mediante `auth.getUser()` si una identidad de Google ya está ligada al mismo usuario verificado. No vincula, revoca ni cambia métodos por su cuenta.
- Messenger: abre la bandeja personal ya protegida por asignación. Tener acceso a ella no implica ser titular de una página ni que un webhook esté saludable.
- Google Calendar, WhatsApp Business e Instagram profesional: estados pendientes explícitos. No hay botones de autorización simulados.

## Requisitos para activar autorizaciones nuevas
1. **Google Calendar:** cliente OAuth web dedicado o expresamente aprobado para Calendar, Calendar API y pantalla de consentimiento configuradas. Registrar un callback exacto en un entorno de pruebas, validar estado ligado al usuario y al espacio, guardar secretos solo en el servidor y solicitar el permiso mínimo según la operación. No mezclar el acceso con Google del CRM con los permisos de Calendar o Gmail. Probar vinculación, expiración, revocación y dos cuentas separadas.
2. **Messenger/Instagram:** la empresa propietaria administra sus activos en Meta. Verificar App Review, permisos efectivamente concedidos y la página o cuenta exacta antes de enlazar el activo; el reclutador recibe conversaciones asignadas. Mantener intactos los canales actuales. Ensayar una página de prueba, webhook y dos espacios separados antes de habilitar clientes.
3. **WhatsApp:** verificar onboarding de Meta, probar con número de prueba y destinatario consentido, y confirmar elegibilidad de coexistencia si la empresa ya usa WhatsApp Business. Nunca retirar o migrar un número existente como requisito de prueba.

El backend debe rechazar un mismo activo reclamado por otra empresa sin una transferencia explícita. Ningún estado aparecerá como activo solo por pulsar un botón. Las pruebas de esta entrega no autorizan proveedores ni envían mensajes.

### Herramientas operativas

- Agenda de CL360 abre «Mi agenda» con el alcance personal, sin Google Calendar.
- «Verificar bandeja» reutiliza solo la lectura personal autenticada de Messenger. No consulta en segundo plano, no muestra nombres, textos ni conteos de conversaciones y distingue acceso no verificable, bandeja vacía y conversaciones asignadas. No comprueba el estado de la página, los permisos de Meta ni el webhook.
- No se habilitaron páginas ni canales adicionales. Google Calendar queda en pausa.
