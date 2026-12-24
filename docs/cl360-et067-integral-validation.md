# ET-067 · prueba integral 24 diciembre 2026
- No datos de producción, notificaciones, solicitudes externas ni CI.
- Código base F3–F8 + aviso aprobado y candidato de registro automático. Se ejercitó el handler Edge real con adaptador de transporte estrictamente local y los RPC SQL del proyecto.
- Bloqueo reproducido: la alta automática con actor técnico no enlazaba la evidencia de recepción, preentrevista ni dossier (las lecturas exigían creador humano).
- Corrección candidata: docs/cl360-saas-f3-autoregistration-evidence.candidate.sql. Exige ledger exacto, vínculo de vacante y reclutador, evento de actor técnico, consentimiento vigente; conserva ruta humana, ACL y bloqueo por revocación. No habilita el piloto.
- PGlite: pruebas integrales 19/19, regresión previa 78/78.
- PostgreSQL real 17.12: pruebas integrales 19/19 en modo single-user, 26 llamadas locales del handler. Servidor multi-sesión no disponible: el entorno deniega crear socket Unix incluso tras solicitud de ejecución autorizada. No se afirma concurrencia real comprobada.
- Candidato ficticio: consentimiento previo, 7 respuestas, recepción única, asignación, expediente 7/7 confirmado por humano, agenda con aceptación explícita, cita confirmada, pipeline privado, revocación, aislamiento y no duplicación al tomar manualmente.
- Producción (consulta agregada): gate=false, 0 sesiones completas, registro auto no instalado, 22 pipelines habilitados.
- Último requisito antes de activación: PG17 multi-sesión para submit/submit, submit/manual, retiro/revisión, y agenda concurrente; revisión de migración y una sola validación CI agrupada. No abrir piloto ni aplicar candidato aún.
