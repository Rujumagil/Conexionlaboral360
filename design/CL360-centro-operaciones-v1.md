# CL360 · Centro de operaciones V1

## Alcance
Navegación y superficie visual común para todos los espacios autorizados. Mantiene las pantallas y RPCs existentes, las rutas históricas, las asignaciones y la separación entre el registro anterior y la cartera canónica. No modifica Supabase, Meta, cuotas, permisos, etapas, candidatos ni comportamiento de envío.

- Escritorio: cinco destinos (Inicio, Candidatos, Conversaciones, Agenda, Vacantes) y grupo de Análisis con Reportes. Barra lateral translúcida y jerarquía discreta, sin repetir el producto.
- Móvil: cinco destinos en dock; el menú de tres líneas en cabecera contiene Reportes y acciones de cuenta. Selector circular y avisos existentes.
- Cartera: subnavegación contextual Cartera / Recepción THAY / Embudo privado (solo cuando el RPC existente lo autoriza).
- Agenda: Entrevistas / Seguimientos, conservando listas y contexto de candidato. Las rutas previas siguen funcionando, y el destino padre queda resaltado.
- ANDY: flotante en Inicio; acceso compacto en la cabecera de las otras áreas autorizadas. La sesión y la empresa siguen siendo exactas; en el detalle móvil de chat a pantalla completa no tapa el compositor. El diálogo conserva el flujo guiado y las revisiones.
- Conversaciones: el acceso directo de un supervisor vuelve a Inicio, además de las barreras de servidor existentes. El texto de ayuda es genérico para toda empresa.
- En sesiones no verificadas se mantienen ocultos el menú y los controles. No se incorporan roles nuevos.

## Criterios de aceptación
Chrome en 320, 390, 412, 1280 y 1440 px, sin desbordamiento. Cinco destinos primarios para reclutador; cuatro para supervisor sin conversaciones. Menú superior, enlaces contextuales y selección de padre correctos; no duplicar formularios o identificadores. Cambio de empresa y cierre de sesión eliminan la vista anterior. Reporte histórico conserva su permiso y URL. ANDY se puede abrir desde Cartera y conserva el mismo contexto. El flujo integrado de registro, agenda, seguimiento, historial, privacidad y supervisor continúa con las validaciones de servidor.

Los otros puntos de la auditoría (búsqueda paginada en servidor, perfiles por vacante, estados operativos verificados de THAY y contabilidad de consumo) son fases posteriores, no se declaran implementados por este cambio de navegación.
