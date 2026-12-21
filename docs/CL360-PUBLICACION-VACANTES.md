# CL360: publicación supervisada de vacantes

**Estado: revisión en QA.** No aplicar a producción ni activar empresas reales con este cambio. No modifica /vacantes ni el catálogo actual de G&C.

- La bolsa se habilita por empresa con un ajuste inicialmente inexistente o apagado. Solo owner/admin puede publicar al habilitar la empresa; si el ajuste autoriza reclutadores, únicamente el asignado activo puede publicar su propia vacante. Supervisores y demás usuarios siguen en consulta.
- El botón en Gestión de vacantes pide el nombre público de empresa, puesto y zona antes de confirmar. Por defecto ninguna vacante aparece en la bolsa. Retirar conserva la operación interna y el historial. Cerrar retira la ficha; reabrir no la repone.
- SQL de publicación separado con proyección de cuatro campos: identificador público, empresa visible, puesto y zona. No publica datos de candidatos, UUID internos, contactos, notas ni metadatos. Log interno de publicación/retirada y cierre. No incluye URL de postulación por empresa: el flujo de postulación actual no debe recibir vacantes de otras empresas por error.
- Orden en laboratorio: aplicar dependencias SaaS por el flujo existente, después docs/cl360-saas-job-board.sql sobre base desechable. Ejecutar las pruebas de dos empresas y de navegador de vacantes. Solo luego coordinar alta de empresa explícita y vincular su postulación autenticada a la ficha antes de reflejarla en la bolsa pública de producción.
