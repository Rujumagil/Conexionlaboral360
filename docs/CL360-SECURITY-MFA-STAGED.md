# CL360 · identidad y aislamiento por empresa (candidato)
 
## Orden de despliegue
1. Verificar en un laboratorio sin datos reales y con inicio de sesión real de cuentas ficticias. Debe preservarse la prueba existente de aprobación de Dirección. La prueba PGlite adicional usa identidades y sesiones sintéticas, no tokens reales.
2. Publicar primero el portal /saas/security/ y sus enlaces; no imponer el acceso antes de que el portal sea funcional.
3. Ejecutar el SQL candidato con un rol de esquema autorizado. Las 43 definiciones deben coincidir exactamente con su huella de catálogo. La transacción falla antes de confirmar si alguna cambió. No modifica expedientes, roles de usuarios ni filas previas.
4. Verificar totales de RLS, concesiones, cuatro cuentas existentes sin TOTP y tres membresías heredadas del catálogo de Conexión Laboral 360. NO exponer nombres, correos, secretos ni registros de candidatos.
5. Pedir a cada titular de cuenta activar su autenticador desde Seguridad de mi cuenta. La primera confirmación AAL2 cierra permanentemente su gracia; nunca reabrir la gracia en una recuperación ordinaria. Los nuevos clientes pueden iniciar sesión, registrarse y preparar su autenticador, pero no consultar expedientes sin confirmar AAL2.
6. Dirección consulta el resumen de roles heredados con su autenticación actual. Revisar cada acceso antes de aprobar revocaciones o ajustes; esta migración no revoca ni eleva roles. Las integraciones del sistema siguen usando sus credenciales de servicio autorizadas.
7. Si hay incidencia de acceso, usar el rollback exacto en transacción; restaura los guardas y políticas previas sin borrar factores Auth, datos ni registros nuevos. Mantener los registros de transición para poder retomar.

## Alcance
- Guardia de sesión: exige auth.users activa, confirmación de correo, sesión real del mismo usuario sin OAuth client, claims que coinciden con el AAL de sesión y factor TOTP verificado de esa sesión. No confía solamente en el claim. La confirmación registra que el usuario requiere TOTP desde ese momento.
- No añade permiso de acceso a ningún espacio. Los guardas existentes conservan sus verificaciones de empresa, membresía, roles y reclutador; 18 tablas ya protegidas reciben una política restrictiva adicional, limitada a las filas de espacios registrados en CL360. Las otras empresas de Compás no cambian. Las vacantes públicas siguen siendo públicas.
- Nuevas membresías compartidas sin una membresía CL360 no obtienen acceso a las filas privadas por sí mismas. Se conservan compatibilidades históricas actuales sin añadir nuevas. Se bloquean roles heredados que cambian o se desactivan mientras no se autorice su ajuste.
- Cubiertos: acceso general y bloqueo de operaciones, equipo, soporte, operadores CL360 (no administración central de Compás), rutas históricas de mensajería y web, toma de candidatos Qualtia/Liverpool/freelance, privacidad THAY, academia antigua y reportes legado. Reglas existentes de Dirección no se sustituyen.
- Pendientes antes de certificar: prueba E2E con GoTrue/REST real y ambas empresas para el catálogo de 43 funciones; auditoría de funciones compartidas no CL360 que leen tablas del CRM usando privilegios de servidor y de almacenamiento; revisión individual de permisos heredados; activación real y recuperación de TOTP en las cuentas del usuario. Las pruebas de este candidato no certifican todo Compás, no autorizan revocaciones ni garantizan ausencia de filtraciones.
 
## Pruebas
`NODE_PATH=<directorio de PGlite> node tests/cl360-security-mfa-sql.cjs` (paquete @electric-sql/pglite). Prueba las definiciones reales de caller_product_role y lock_recruiter contra esquema ficticio; otras funciones se actualizan solo si sus huellas exactas siguen coincidiendo. Ejecutar también `tests/cl360-saas-commercial-owner-trial-pglite.cjs`.
`node tests/cl360-security-mfa-browser.cjs` prueba el portal real con API simulada y datos inventados.
