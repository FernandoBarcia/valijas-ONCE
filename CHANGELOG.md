# Historial de cambios

## 1.6.1

- Corregida la pérdida de pesos y medidas al borrar o sustituir los dígitos de la cantidad de bultos.
- Las medidas solo se descartan al confirmar una reducción o al restablecer deliberadamente el envío. Un campo vacío conserva la cantidad anterior.

## 1.6.0 — 2026-12-09

- Edición individual del peso y las medidas de cada bulto mediante «Editar paquetes».
- Exportación de paquetes con características distintas en el mismo TXT de Correos.
- Herencia de Configuración para los campos sin personalizar.
- Revisión previa con peso y medidas; los paquetes con características diferentes aparecen en filas separadas.
- Conservación de personalizaciones en el navegador y las copias completas; compatibilidad con copias anteriores.
- Al reducir cantidades se eliminan los datos de los bultos retirados. Nuevo envío elimina todas las personalizaciones.
- README y ayuda actualizados.

Validación: 65 pruebas del generador y almacenamiento, y compilación del HTML. La comprobación visual automática no pudo completarse por un fallo del navegador del entorno.
