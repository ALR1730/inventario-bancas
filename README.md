# Sistema Móvil de Inventario — Almacén Central y +200 Bancas (Excel + Word)

Aplicación web móvil rápida (PWA offline-first) con autenticación y sincronización en la nube (**Supabase PostgreSQL + RLS**), Libro Maestro de Excel (`.xlsx`) y Generador de Reportes en Word (`.docx`) para controlar consumibles por cantidad y equipos con serial entre el almacén y más de 200 bancas/sucursales.

## Enlaces en producción
- **Vercel (Producción):** https://inventario-bancas.vercel.app/
- **GitHub Pages:** https://alr1730.github.io/inventario-bancas/

## Plantillas limpias incluidas (`entregables/`)
- `Inventario-Almacen-y-Bancas.xlsx`: Libro Excel estructurado en **7 hojas** (`Resumen_General`, `Inventario_Almacen`, `Equipos_Activos`, `Directorio_Bancas`, `Historial_Entregas`, `Historial_Levantamientos`, `Entradas_Almacen`).
- `Inventario-Bancas-Movil-Portable.html`: Versión portable todo-en-uno para abrir en navegador local.
- `Reporte-General-Inventario.docx`: Plantilla base del reporte ejecutivo general en Word.

## Cómo usarlo desde tu teléfono y PC
1. Abre https://inventario-bancas.vercel.app/ en el navegador de tu teléfono e inicia sesión con tu cuenta.
2. Toca **"Instalar"** (Android/Chrome) o **Compartir → Agregar a pantalla de inicio** (iPhone/Safari) para usarlo como app nativa incluso sin señal en la calle.
3. Para cargar tus +200 bancas reales en segundos:
   - **Opción A:** Edita la hoja `Directorio_Bancas` en `Inventario-Almacen-y-Bancas.xlsx` y súbelo en **Excel / Word → Importar Excel (.xlsx)**.
   - **Opción B:** En **Bancas → Pegar Lista (+200)** pega tus filas copiadas de Excel o texto (`Código | Nombre | Zona | Dirección | Encargado | Teléfono`).
4. Todos los cambios se guardan localmente para operar sin conexión y se sincronizan automáticamente con Supabase en cuanto haya red, manteniéndose actualizados entre celular y PC.
