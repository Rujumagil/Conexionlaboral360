# CL360 2: seguimiento visual de la postulación (candidato local)

## Contrato de evidencia
- Verde, «Verificado»: únicamente registro canónico comprobado; blanco, «Pendiente»: aún sin registro acreditado; ámbar, «Requiere revisión»: error, inconsistencia, revocación o incidencia. Texto y símbolos acompañan todos los colores.
- Registro de postulación: cartera autenticada; contacto: etapa canónica o evento confirmado. No se presumen hitos por etapas posteriores.
- Recepción digital: RPC de fase 1 con aplicación exacta, fuente web, marca temporal y aviso de privacidad vigente. No equivale a preentrevista concluida. Un enlace Messenger acredita únicamente enlace, no entrevista ni consentimiento.
- Expediente validado por RH: blanco explícito hasta integrar fuente documental/decisión de la fase 3; no implica falta de documentación.
- Cita/asistencia: RPC de historial de entrevistas; asistencia solo con resultado confirmado por RH. Cancelación/incomparecencia requiere revisión.
- Contratación: etapa actual «hired» y evento canónico de contratación. No se deduce de agenda o puntuación.
- Sin puntuación o decisión automatizada; sin escritura, acceso adicional, mensajes, ni PII nueva.
- Limitación: el historial de etapas tiene tope 100 y entrevistas un límite del RPC; cuando la evidencia no aparece no se da por hecha. No se presume ausencia cuando la agenda es parcial.

## Integración local (mañana, junto al resto)
1. Copiar candidate-tracker.js y candidate-tracker.css al directorio saas/recruiter; copiar la prueba al directorio tests.
2. Ejecutar python docs/apply-phase2-integration.py RUTA_CHECKOUT_LOCAL. Aplica exclusivamente el anclaje del expediente dentro de render y la etiqueta recruiter.js existente (también preserva versiones nuevas), con comprobación de ambos archivos antes de escribir. Si el anclaje cambia, revisar manualmente. No ejecutar sobre producción.
3. node --check saas/recruiter/recruiter.js; node --test tests/cl360-candidate-tracker.test.cjs.
4. Integrar la RPC autenticada de central intake (fase 1) junto con el contrato existente de historial/agenda. Si esa RPC no está disponible o rechaza la consulta, se mostrará ámbar solo en recepción digital, sin enviar ni modificar nada.
5. Ejecutar la suite final de navegador integrada con reclutador autorizado, supervisor según reglas de la cartera, sin permisos y dos empresas, no utilizar datos reales. Confirmar que los detalles no cambian de candidato o empresa al navegar. 

Carga de tres RPC únicamente al desplegar el expediente existente «Ver expediente»; no se ejecuta en todas las filas cerradas. Cerrar/cambiar empresa/cambiar vista invalida la respuesta. La marca de actualización debe conservarse en cualquier release conjunto.

## Evidencia local de esta entrega
- Node: 23/23 casos PASS, incluidos fuentes revocadas, aislamiento, falta de consentimiento, cita parcial, resultado de asistencia, pruebas accesibles, lectura de RPC exacta y cancelación.
- Integración sobre copia de main leída por GitHub: parche aplicado correctamente; sintaxis recruiter.js verificada por node --check; etiquetas y nueva versión detectadas.
- Se incluye fixture visual sintético y prueba Playwright desktop/mobile, pero **no verificada visualmente en este entorno**: /usr/bin/chromium existe como wrapper, falta su ejecutable real y Playwright no tiene navegador instalado. No se descargó ni generó gasto. Ejecutar mañana con Chromium disponible: `CL360_CHROMIUM_PATH=/ruta/chromium python tests/visual-tracker-smoke.py` (o sin variable si Playwright tiene su Chromium instalado).
- Un receipt_id adicional en evidencia web se tolera e ignora; nunca se muestra.
