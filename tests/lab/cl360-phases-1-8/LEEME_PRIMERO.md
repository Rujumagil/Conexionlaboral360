# Conexión Laboral 360 · Fases 1–8
**Laboratorio del 23 de diciembre de 2026.** Entrega técnica de candidatos locales. No se instaló nada en producción. Esta copia de revisión para GitHub contiene identificadores sintéticos; NO es una migración productiva. No se debe fusionar hasta completar Fase 9. No se enviaron mensajes, no se crearon candidatos reales, no se cobraron servicios ni se activaron compuertas.
 
## Estado y evidencia
| Fase | Resultado local | Comprobaciones |
|---|---|---:|
| 1 Motor central | Fuente canónica, toma idempotente, procedencia y revisión de coincidencia de identidad; parche UI | 34 SQL + 7 JS |
| 2 Rastreador | Puntos verdes, blancos y ámbar según hechos canónicos; lectura sin datos nuevos | 23 |
| 3 THAY conversacional | Configuración revisada por vacante, consentimiento previo, una pregunta a la vez, verificación y entrega a RH | 19 |
| 4 Captación y seguimiento | Control de seguimiento, firma, autorización, 60 segundos, 24 h, pausa humana, opt-out y deduplicación; solo borrador | 84 aserciones, algunas reutilizan configuración tenant |
| 5 Agenda | Disponibilidad declarada y validada, propuesta, aceptación, confirmación, idempotencia; recordatorio borrador | 12 unitarias + 1 SQL |
| 6 Expediente | Checklist versionado, evidencia por origen, inspección humana y vencimiento; sin puntuar candidato | 19 |
| 7 Contratación y resultados | Cohortes, personas únicas, citas, resultados de etapa; contratos/costos sin evidencia quedan nulos | 5 |
| 8 Supervisión | ANDY excepciones; conocimiento con propuesta, aprobación y revisión independiente, sin autopublicar | 5 |
| Cruce F1/F2/F6 | Vista conjunta sobre copia de Main, expediente verde solo revisión humana y fuente exacta | 7 |
 
Total: **216 comprobaciones locales reportadas** de distinta granularidad; no son 216 E2E ni una certificación. Los logs de la reproducción de este paquete están en verification/. F4 incluye comprobaciones heredadas. Los ensayos de módulos puros y SQL PGlite son necesarios, pero no sustituyen PostgreSQL real concurrente, pruebas del proveedor o validación del usuario autenticado.
 
## Orden de integración (Fase 9)
1. Comprobar Main actual de los dos repositorios y respaldos, revisar que ningún cambio nocturno ajeno colisione. No sustituir integraciones activas. Código compartido actual se leyó de Main c7b1a13... de Conexionlaboral360.
2. En PostgreSQL de aislamiento: instalar dependencias canónicas existentes. Revisar migración F1, después F6. Las entradas G&C legacy NO se importan; compuerta central web G&C OFF. Integrar consentimiento por versión exacta y aviso confirmado antes de habilitarla. Aplicar F5 y F7/F8 SQL en clon. F4 depende de tres SQL candidatos tenant en cl360-thay-tenants-local/private (no instalarlos directamente en producción).
3. El código de F3 y F5 genera decisiones operativas propuestas, no ejecuta transportes. Adaptar a entrada firmada, estado durable por empresa y vacante, recepción registrada y comandos existentes autenticados. No impersonar a persona; no inferir autorización de seguimiento de un consentimiento de datos. No reusar tokens ni crear segunda máquina de estados de proveedor.
4. Usar puente conjunto en cl360-night-integration-local/saas/recruiter con F1+F2+F6; el archivo recruiter.js parte de Main leído. Puede revisarse como diff y aplicar SOLO si se comprueba base. No reemplazar cambios nuevos. El tracker incluye los puntos de recepción, contacto, preentrevista, dossier, cita, asistencia y contratación, sin declarar completos los que no tengan fuente. Todavía no hay editor de checklist/dossier ni persistencia de fin de preentrevista de F3; el punto permanece blanco hasta el registro durable.
5. Aplicación actual crea personas por solicitud explícita. La protección de duplicado de F1 bloquea coincidencias de teléfono de fuentes web en la misma empresa para revisión humana (no fusión automática); no garantiza aún unicidad de creación manual simultánea ni vinculación de cada candidato a todas sus vacantes. Construir flujo de resolver identidad explícito y prueba concurrente real antes de activar.
6. Integrar vista de agenda de slots reales y persistencia de oferta, revisión de checklist, reportes/ANDY y cola exclusiva de seguimiento con idempotencia, vencimiento y handoff. La ruta de envío F4 no está implementada: se preparan borradores, no despacho ni agenda automática. La primera respuesta vigente G&C y rutas oficiales siguen intactas.
7. Probar caso sintético por cada combinación: 2 empresas, 2 reclutadores, titular y supervisor, web/Meta, aviso aceptado y negado, solicitud duplicada, mismo teléfono otra empresa, entrevista con requisitos faltantes, toma humana, propuesta de cita, confirmación, no asistencia, reprogramación, contratación registrada, reporte y datos privados bloqueados. Verificar con navegador real móvil 320/390px y escritorio. No usar un candidato real como fixture.
8. Auditar retención y eliminación por fuente, accesos directos, RLS, conflictos/versión y observabilidad; probar recuperación de entregas inciertas sin reenvío, 24 h, opt-out y costo. Se requieren aviso y consentimiento específicos, no clasificar/descartar por atributos protegidos; RH decide contratación.
9. Solo cuando el ensayo integrado pase, preparar PR agrupado por repositorio y una validación final por repo. No fusionar ni habilitar hasta revisión de exact head y despliegue. La rama de revisión no autoriza habilitación ni despliegue productivo.

## Reproducción
Node 22 o superior, PGlite fijado a 0.6.4. En laboratorio con la dependencia instalada: `bash run-local-rehearsals.sh`. En un entorno nuevo: `npm ci` (si se dispone de lock y conexión autorizada) o `npm install --ignore-scripts --no-audit --no-fund`, después el script. No ejecutar candidate SQL en la producción. Las pruebas del tracker visual con navegador están separadas (Chromium no disponible en el entorno actual); la integración de componentes UI y sintaxis se hizo sobre copia de archivos.
 
Cada fase contiene README, fuentes y tests. No hay secretos, tokens, números de candidatos, credenciales ni node_modules en el paquete. Solicitudes anteriores no se migran ni se reescriben. La fuente de verdad para reportes será el expediente y sus eventos trazables; no se promete 100% de viabilidad ni contratación autónoma. La meta es 100% de requisitos obligatorios confirmados y tasa empírica de validación por RH.
