# Fase 9 · Ensayo integrado sobre PGlite (sin producción)
Base de CL360: main c7b1a13ffd9fc454d9a4d356df14985074b83fe8. Base de Compás One comparada: a12cabd9fd2e2376f30f5c20bc1dd862356ba8b8. Rama de laboratorio; **no fusionar ni habilitar el envío**. Todas las identidades, números, mensajes y recibos de esta prueba son sintéticos.

## Reproducir
Desde tests/lab/cl360-phases-1-8 con Node 22+ y la dependencia PGlite fijada instalada:
```sh
bash run-local-rehearsals.sh
node cl360-phase9-integration/flow.test.mjs
```
El runner crea una PGlite desechable en memoria, usa las tablas/código canónico de las fixtures y las definiciones actuales de Main en fixtures (interviews, followups, aplicación); los segmentos de transición/historial se extraen para no reemplazar el guard de rol y creación ya ensayados. No conecta Supabase remota ni el proveedor. Se espera 15 puntos integrados en unos segundos más el tiempo necesario para simular el comienzo de la cita.

## Qué se verificó
- Consentimiento antes de respuestas estructuradas, preentrevista y recibo sintético exacto.
- Recepción, aplicativo único, repetición idempotente, aislamiento dos empresas (incluso mismo teléfono sintético).
- Vínculo humano Messenger y procedencia separados, no consentimiento inferido.
- Seguimiento a los 60 segundos con autorización separada: borrador único, sin despacho, cancelación con toma humana.
- Visualización derivada por evidencia, checklist de RH, etapas que no cambian por declaración.
- Huecos de agenda verificados, cita propuesta/aceptada, solicitud repetida, reprogramación, confirmación, inasistencia y asistencia distintas.
- Estado de contratación mediante comando de RH, reportes de personas (contratos reales no verificados = nulo), permisos de supervisor, ANDY y aprendizaje no autopublicable.

## Barreras antes de producción
1. **No hay adaptador real F3/4**: aquí se simulan las pruebas de sesión/recibo y del proveedor, se inserta un candidato ficticio en la cola y se siembra un recibo de mensaje ficticio para probar el SQL. No se verificó firma real, escritura durable de preentrevista, registro de consentimiento/retención, ni worker de seguimiento ni egress de todas las rutas actuales. Las compuertas reales permanecen cerradas.
2. El punto de preentrevista del tracker permanece blanco sin evidencia durable, deliberadamente. Queda conectar formulario/recepción con el repositorio de estado, agenda/solicitud y evidencia documental. El motor no debe puntuar o rechazar automáticamente a personas.
3. Real PostgreSQL multiproceso y Docker no disponibles en este entorno, por lo que las carreras entre fuentes, alta manual, reservas y transportes siguen pendientes. El navegador local no está disponible y el navegador remoto no alcanza el localhost; faltan las pruebas autenticadas en escritorio/móvil.
4. Validar aviso por empresa y canal, revisión humana, retención completa y aislamiento directo por PostgREST; no sembrar valores sintéticos en la base real.
5. Solo tras completar esos puntos y reproducir la integración en un clon autorizado: PR integrado según repositorio, una validación final por repo y despliegue verificado con compuertas apagadas. No prometer 100% de viabilidad: medir requisitos confirmados por RH y contratación real.

Esta prueba es un checkpoint reproducible de la Fase 9, no una certificación de la plataforma en vivo.
