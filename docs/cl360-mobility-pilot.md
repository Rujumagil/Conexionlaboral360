# CL360: movilidad por vacante (candidato técnico)
Este cambio prepara la lógica de movilidad y presentación. No activa rutas, no cambia los permisos ni publica vacantes nuevas.
- Datos privados: tabla de perfiles por workspace/vacante, rutas versionadas, paradas, días, ida y regreso y validación del responsable. La fuente original y el catálogo de trabajo no pertenecen al repositorio público.
- Datos públicos: solo estado de transporte, cobertura autorizada y fecha de vigencia. No exponer direcciones privadas, datos de candidatos, evidencias o tarifas.
- THAY: pregunta primero por municipio/colonia aproximados, muestra hasta tres rutas verificadas por coincidencia de zona, pide confirmar parada accesible y compara todos los días de trabajo. No afirma distancias ni usa geocodificación sin un servicio validado.
- El evaluador produce movilidad confirmada o revisión humana (traslado no confirmado). No determina contratación ni rechaza por domicilio. Una ruta sin servicio de vuelta, sin día de turno o caducada nunca produce confirmado.
- Las respuestas actuales de THAY (traslado si/revisar) permanecen compatibles con el receptor. El flujo adicional de selección de parada y registro debe integrarse con una nueva versión de contrato de intake, verificación en servidor y permisos por empresa.
- Publicidad: municipios/colonias a partir de cobertura activa autorizada, no inferencias a partir de datos personales. Ninguna cantidad salarial en creatividades. No enviar anuncios ni mensajes desde esta función.
- Antes de liberar el piloto: confirmar versión vigente de rutas/paradas y horarios de jueves, regreso, transporte por cuenta propia, cupos, asignación, aviso de privacidad y publicar la ficha mediante el flujo autorizado. Probar con datos ficticios y bloqueo entre tenants.
