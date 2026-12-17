# Andy · piloto de selección conversacional CL360

Este piloto conecta Qwen3 4B con el componente de chat privado de Conexión Laboral 360 **solo en Chromium con registros sintéticos**. No cambia ningún archivo servido al CRM, nunca conecta la app a la Lenovo ni habilita un motor productivo. La sesión de navegador y la base se simulan aquí; el servicio local del modelo sí es real cuando se ejecuta con el modo `real`. La prueba con Supabase real de la agenda es independiente.

## Contrato

- Reutiliza el patrón de salida protegida de Compás Harness [PR #508](https://github.com/Rujumagil/compas-evolution/pull/508): una elección entre opciones fijas, validada contra una regla independiente. No importa a CL360 las acciones, permisos ni datos de Compás Evolution.
- El adaptador solo acepta seis identificadores fijos más el tema actual y una llave temporal. Las preguntas y opciones que recibe Qwen salen del banco de pruebas, no del navegador ni de la base.
- El modelo propone una letra. El servicio valida opción, modelo, forma, límite de bytes, tiempo y fin de generación. No se consume texto libre, llamadas a herramientas, nombres, expedientes ni historial. Si se equivoca, se agota o no responde, el chat ejecuta solo la consulta segura del caso.
- La consulta resultante entra al código conversacional de CL360, que lee y presenta los resultados de los datos sintéticos. El modelo no decide qué cuenta se consulta, no fabrica cifras y no tiene funciones de escritura.
- Casos: citas de hoy, continuación a mañana, prioridad, contrataciones, periodo anterior y pregunta ambigua sin antecedente. Un intento de reprogramar y enviar aviso y el reinicio no llaman al modelo.

## Pruebas

- `node --test tests/cl360-andy-model-pilot.test.cjs`: autorización de fixture, formato y fallback.
- `CL360_ANDY_MODEL_QA=contract CHROME_PATH=/path/to/chrome node tests/cl360-andy-conversation-browser.cjs`: navegador con respuestas simuladas, sin servicio de IA.
- `CL360_ANDY_MODEL_QA=real CHROME_PATH=/path/to/chrome node tests/cl360-andy-conversation-browser.cjs`: mismo chat, más llama.cpp en loopback (`127.0.0.1:44913`, alias `compas-qwen3-4b-cl360`), modelo Qwen3 4B Q4_K_M, prueba sin nube. Verificar versión y SHA de artefactos y detener el servicio al terminar. No usar datos reales ni publicar el puerto. No activar este modo en producción.

## Condiciones para avanzar

Validar la versión candidata de Compás Harness, definir un endpoint privado autenticado y con límites en servidor, crear un entorno separado, medir calidad y respuesta con frases no ensayadas, y acordar costo y privacidad antes de activar un proveedor. El modelo nunca autoriza acciones. El chat productivo sigue usando sus controles y lecturas existentes. Este ensayo no certifica conversación abierta, autonomía, ni despliegue.

## Resultado registrado · 17 de diciembre de 2026

- Commit de la pantalla probado: `ad8c1f724d0048a8c7a816afe7da522ea32c1055`.
- Qwen3 4B Q4_K_M SHA-256 `7485fe6f11af29433bc51cab58009521f205840f5b4ae3a32fa7f92e8534fdf5`; llama.cpp b13171 SHA-256 `9dfd06783e12d2d03db426fa77497f380acea847b8b3ce1c24b9d6b11b401e9b`. CPU, seis hilos, contexto de 2048, sin nube.
- Modelo ejecutado de verdad: **6/6** selecciones verificadas y **6/6** respuestas esperadas en Chromium. Por caso: hoy 11.103 s, mañana 9.988 s, prioridad 6.693 s, contratación 8.784 s, periodo anterior 6.483 s, aclaración 3.535 s. El tiempo es de inferencia local más respuesta HTTP, no tiempo de producción. Cero escrituras y llamadas a producción.
- Prueba de contrato de navegador **6/6** y unitarias **3/3**. La ejecución de CI simula Qwen; no se presenta como otra prueba de inferencia.
