# Sistema Móvil de Inventario — Almacén Central y +200 Bancas (Excel + Word)

Aplicación web móvil rápida (PWA offline-first) + Libro Maestro de Excel (`.xlsx`) + Generador de Reportes en Word (`.docx`) para controlar consumibles por cantidad y equipos con serial entre el almacén y más de 200 bancas/sucursales.

## Archivos listos para usar (`entregables/`)
- `Inventario-Almacen-y-Bancas.xlsx`: Libro Excel estructurado en **7 hojas** (`Resumen_General`, `Inventario_Almacen`, `Equipos_Activos`, `Directorio_Bancas`, `Historial_Entregas`, `Historial_Levantamientos`, `Entradas_Almacen`).
- `Inventario-Bancas-Movil-Portable.html`: Versión todo-en-uno portable que funciona con doble clic en cualquier navegador sin instalar servidores.
- `Reporte-General-Inventario.docx`: Reporte ejecutivo completo en Word con toda la información del Excel.
- `Conduce-Entrega-Banca-Ejemplo.docx`: Constancia formal de entrega de mercancía/equipos a una banca con fecha y firmas.
- `Acta-Levantamiento-Banca-Ejemplo.docx` y `Acta-Levantamiento-Almacen-Ejemplo.docx`: Actas formales de levantamiento físico con fecha.

## Cómo usarlo desde tu teléfono
1. **En la misma red Wi-Fi (desarrollo/uso local):**
   ```powershell
   cd inventario-bancas
   npm run dev
   ```
   Abre en el navegador del celular la dirección `Network: http://192.168.x.x:5173` que muestra la consola.
2. **Instalado como App (PWA) gratis en Android / iPhone (24/7 fuera de casa):**
   Sube la carpeta `inventario-bancas/dist` a GitHub Pages, Cloudflare Pages, Netlify o Vercel (estático gratuito, sin servidor ni base de datos externa). Ábrelo en Chrome/Safari del celular y toca **"Agregar a pantalla de inicio"**.
3. **Cargar tus +200 bancas reales en segundos:**
   - Opción A: Edita la hoja `Directorio_Bancas` en `Inventario-Almacen-y-Bancas.xlsx` desde tu PC y súbelo en la pestaña **Excel / Word → Importar Excel (.xlsx)**.
   - Opción B: En la pestaña **Bancas → Pegar Lista (+200)** pega las filas copiadas directamente desde cualquier Excel o texto (`Código | Nombre | Zona | Dirección | Encargado | Teléfono`).
