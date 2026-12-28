# CL360 · identidad y aislamiento (dos etapas)
 
## Fase A: habilitar el enrolamiento (aditiva)
- Publicar el portal /saas/security/ y enlaces a Seguridad de mi cuenta, con encabezados estrictos. La página muestra **enrolamiento**, no seguridad obligatoria de CL360.
- Aplicar **cl360-security-mfa-enrollment.candidate.sql**. Solo crea cuatro tablas privadas con RLS, funciones nuevas, estado de despliegue `enrollment` y catálogos de revisión. No altera ninguna función, política previa, membresía, rol, expediente, permiso ni factor Auth de un usuario.
- El titular puede configurar voluntariamente TOTP desde su sesión, con QR seguro o clave manual local. Solo se registra la confirmación vinculada al usuario, nunca su secreto ni código. El administrador de Dirección conserva su autorización actual con doble factor.
- Registrar tres roles compartidos existentes sin membresía de producto y alcances implícitos de superadministración compartida para revisar. No revoca ni añade permisos.
- **Todavía no se exige MFA para los datos de CL360**. Nuevas cuentas pueden acceder como antes hasta la fase B; el portal muestra esto de forma explícita. No prometer obligatoriedad antes del cambio.
 
## Fase B: aplicar controles obligatorios (requiere QA real previa)
1. Confirmar E2E en laboratorio sin datos reales con GoTrue/REST, THAY, ambas empresas, revisión histórica y flujo de alta/activación por Dirección. Ejecutar pruebas de autenticación real con usuarios ficticios. Pedir a titulares existentes confirmar voluntariamente su TOTP durante la fase A.
2. Verificar que las huellas de los once helpers aditivos siguen coincidiendo, y que las 43 definiciones de producción y los permisos privados coinciden. Aplicar **cl360-security-mfa-staged.candidate.sql** solo tras esa aprobación técnica.
3. Este SQL agrega controles a 43 definiciones exactas y 18 políticas restrictivas existentes limitadas a las filas de espacios registrados CL360. Ninguna cuenta existente pierde automáticamente su rol. Los accesos históricos registrados incluyendo la administración implícita compartida se conservan en el alcance que tenían; revisarlos individualmente antes de revocar. Los nuevos roles compartidos no heredan acceso a los datos CL360.
4. La fase B da acceso provisional únicamente a cuentas de fase A que aún no confirmaron TOTP; una vez confirmadas se exige AAL2 de una sesión viva y factor real. Nuevos clientes pueden iniciar sesión y completar la configuración, pero no consultar datos antes de verificar y confirmar el segundo factor. El acceso de otras empresas Compás no cambia.
5. Si hay incidencia, usar rollback de fase B **cl360-security-mfa-staged.rollback.sql**. Restaura las 43 definiciones exactas y retira solo las 18 políticas nuevas; conserva factores Auth, usuarios, historial, los registros de verificación y catálogos de fase A. El estado vuelve a `enrollment`.
 
## Evidencia previa
- PGlite 43/43 huellas restauradas tras replay y rollback; 34/34 PL/pgSQL y 9/9 SQL compilados con comprobación de cuerpos mediante catálogos sintéticos. Esto valida forma, compilación y reversibilidad, no todas las acciones reales.
- Pruebas sintéticas de las funciones reales caller_product_role/lock_recruiter: gracia de piloto, nuevo trial y miembro compartido sin autorización, claim AAL2 falso, factor de otro actor, confirmación real sintética y factor retirado, alcance de empresa, acceso anónimo y no afectación a espacios Compás externos.
- En la investigación de dependencias de THAY, 16 raíces técnicas alcanzan 47 símbolos sin llamadas a las definiciones parcheadas ni impersonación JWT. Registro técnico exige actor sin usuario Auth y usa escritura de servidor con permiso privado. Solo la revisión humana usa caller/lock.
- Pendientes: recorrido real Auth/REST y Messenger con datos ficticios, revisión de todas las APIs compartidas de Compás, recuperación de segundo factor y aprobación individual de legacy. No certificar seguridad total.
 
## Validación
`NODE_PATH=<node_modules> node tests/cl360-security-mfa-enrollment-sql.cjs` verifica fase A aditiva. `NODE_PATH=<node_modules> node tests/cl360-security-mfa-sql.cjs` valida control representativo de fase B. `node tests/cl360-security-mfa-browser.cjs` portal con API simulada. `node tests/cl360-saas-commercial-owner-trial-pglite.cjs` aprobación de Dirección sin regresión.
