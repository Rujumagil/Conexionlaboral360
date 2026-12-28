# Guardia contra abuso en las entradas públicas CL360

## Alcance
Doce acciones en siete Edge Functions existentes. Todos los límites y asignaciones de candidatos existentes siguen vigentes. Las solicitudes sin forma válida o con honeypot relleno nunca crean postulaciones. Las lecturas de chat, consultas de sueldo y comienzo/pasos del piloto guiado se limitan antes de tocar sus tablas. La consulta de estado guiada es local y no accede a SQL; la retirada de consentimiento queda exenta de la cuota nueva y sigue la validación del token existente. Messenger, THAY, acceso de reclutadores y otros productos no cambian.

- La cuota global por minuto (y por hora para las cuatro entradas de postulaciones) siempre precede a los límites de origen y sesión/teléfono.
- Las cabeceras de proxy son indicios y pueden ser manipuladas; nunca autentican. Un origen faltante no evita la cuota global. El apikey público tampoco autentica.
- Los datos de cuota son categorías, ventana, conteo y HMAC de duración de un día. No guardan teléfonos, tokens, IP en claro, nombres ni respuestas. Las filas caducadas se eliminan al observar la siguiente ventana (48 h, sin tráfico no hay nueva escritura). Los contadores saturan sin crear filas ilimitadas.
- No hay CAPTCHA, proveedor ni servicio pago nuevo. No sustituye WAF/Turnstile para ataques volumétricos. Puede posponer temporalmente una postulación legítima durante un pico; observación previa y ajuste evitan falsos positivos.
- Preserva contrato de origen de funnel-event legado (github.io únicamente); no amplía acceso desde otro dominio.
- Las respuestas 429 y 503 no se convierten en postulaciones aceptadas. Los clientes existentes permiten reintentar.

## Despliegue ordenado y probado con datos ficticios
1. Validar que los 7 archivos Edge actuales coinciden con este PR/base y conservar su versión para reversión; comprobar ACL y configuración de datos.
2. Ejecutar la migración candidata en laboratorio, luego en producción únicamente con autorización del responsable. Dos tablas nuevas con RLS y sin grants de datos; RPC exclusivo para service_role. Verificar 12 filas en mode=off, permisos 0 para anon/authenticated y ningún cambio de registros existentes.
3. Desplegar cada función manteniendo slug y verify_jwt=false original. Los bundles deben contener el archivo de cada función y el módulo compartido. Usar las rutas del repositorio relativas a supabase/functions (ej. 'cl360-apply/index.ts' y '_shared/cl360-public-abuse.ts'); en Fly también '_shared/gemini-data-policy.ts'. No agregar secretos ni cambiar CORS. Primero la migración, después funciones. Si RPC falta o no confirma un booleano, las funciones responden 503 antes de la operación (cierre seguro).
4. Verificar OPTIONS permitido/denegado y solicitudes sintéticas que no escriben datos; no enviar candidatos reales para QA. Para el modo OFF, el RPC no guarda contadores; pruebas de escritura permitida, bloqueo de cuota y fallos backend se ejecutan sólo en PGlite y fixtures.
5. Cambiar las 12 rutas a mode='observe' una vez desplegadas y verificadas. Si no hay tráfico suficiente, conservar observación y revisar con el responsable antes de pasar a enforce. Consultar exclusivamente agregados por ruta/tipo como:
```sql
select r.route,r.mode,b.kind,max(b.hits) as max_hits, count(*) filter (
  where b.hits>case b.kind when 'global' then r.global_limit when 'global_hour' then r.global_hour_limit when 'source' then r.source_limit else r.subject_limit end
) as saturated_buckets from cl360_saas_private.public_abuse_routes r
left join cl360_saas_private.public_abuse_buckets b on b.route=r.route and b.window_start >= now()-interval '24 hours'
group by r.route,r.mode,b.kind order by r.route,b.kind;
```
No exponer hash de origen ni sujeto. Si hay tráfico benigno saturado, elevar límites documentados dentro de los máximos y volver a observar. Cuando no haya saturación indebida, activar enforce sólo por ruta verificada. Reversión rápida: ejecutar docs/cl360-public-abuse.rollback.sql para volver a modo OFF; si la nueva dependencia provoca un incidente, restaurar las versiones desplegadas originales antes de retirar el RPC.
