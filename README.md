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

## Registro de usuario y sincronización en la nube (Supabase)
Cuando las variables `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY` están configuradas en el build, la app muestra una pantalla de **Iniciar Sesión / Crear Cuenta** y sincroniza el inventario completo entre celular y PC.

1. Crea un proyecto gratuito en Supabase y ejecuta la migración `supabase/migrations/20261218000001_create_user_inventories.sql` en el SQL Editor (crea `public.user_inventories` con Row Level Security por usuario).
2. Copia `.env.example` a `.env` y completa la URL y la clave pública (anon) de **Project Settings → API**.
3. Configura las mismas dos variables en Vercel (Project → Settings → Environment Variables) y en GitHub (Repository → Settings → Secrets and variables → Actions → Variables) para que GitHub Pages compile con acceso a la nube.
4. Reconstruye y despliega (`npm run build`). Sin estas variables la app sigue funcionando en modo local/offline con exportación e importación manual de Excel.
