# CL360 · Precisión de cristal
Segunda fase del estándar visual, inspirada en la jerarquía de superficies de Liquid Glass de macOS, adaptada al logotipo y paleta de CL360. No replica los componentes ni la identidad de Apple.

- Cabecera, navegación lateral, dock móvil, selector y burbuja ANDY: bordes suaves, reflejo interior, sombras de profundidad y translucididad con fallback opaco. El desenfoque de cabecera/dock está en una pseudo-capa para no romper el anclaje de los menús fijos.
- Contenido operativo: tarjetas blancas, tipografía local Manrope/Inter, tinta azul, estados verde/ámbar diferenciados. Metas y alertas visibles; ningún dato nuevo ni interpretación distinta.
- ANDY: mismos formularios, acciones y datos; superficie sobria y emblema rojo propio. Bandeja de conversación con controles conservados.
- Alcance: hoja compartida `assets/cl360-liquid-glass.css`, dos páginas privadas, color del manifest y prueba de UI. No se cambia JS, API, RLS, permisos, runtime de THAY, candidatos, correo, citas, estado o autenticación. No se modifica la portada pública.
- Verificación: captura real de fixture sintético, móvil 320/390/412px, desktop 1440px, burbuja, menú y selector; pruebas existentes de flujos sin acceso a producción.
