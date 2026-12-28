# MesFlow — Control de Gastos y Ahorros a 5 Años

Aplicación web instalable en el celular (PWA) creada para **Santiago y Laura** con el objetivo de llevar el control mensual de ingresos, gastos base fijos, gastos variables/hormiga, detección de fugas y progreso real de ahorro hacia la meta **Casa Chía Sin Deudas 2031**.

## Por qué cuesta `$0/mes` y dura 5–10+ años sin perder datos

1. **Cloudflare Workers + D1 (SQLite en la nube, plan gratuito):**
   - Hasta **5 GB gratis** de base de datos SQL relacional (suficiente para décadas de movimientos).
   - **No se pausa ni se borra por inactividad**, a diferencia de otros planes gratuitos.
   - Todos los montos se guardan en **pesos colombianos enteros (`INTEGER`)**, sin errores de redondeo decimal.
2. **Respaldo automático en Google Drive (formato abierto):**
   - Crea y actualiza automáticamente la carpeta **`MesFlow - Respaldos`** en tu Google Drive con:
     - `mesflow_movimientos.csv` (abrible en Excel y Google Sheets, UTF-8 con BOM).
     - `mesflow_respaldo_completo.json` (copia exacta versionada para restaurar en 1 clic).
     - `mesflow_YYYY-MM.json` (corte histórico mensual).
3. **Descarga y restauración manual en 1 clic:**
   - Siempre puedes descargar el CSV o JSON a tu PC/celular desde **Ahorros → Centro de Respaldos Eternos**.
4. **Acceso privado por lista blanca:**
   - Solo entran los correos de Google autorizados del hogar (`blenderparatodos@gmail.com` como administrador inicial + el correo Gmail de Laura).

---

## Pantallas incluidas

- **Inicio (Dashboard):** Semáforo del mes con **Plata Libre Real Hoy** (descuenta desde el día 1 los gastos base pendientes), **Detector de Fugas** vs. mes anterior (alerta amarilla `80%`, roja `100%`), barras de progreso de **Meta Casa Chía (`$531.440.000`)** y **Fondo de Emergencia (`$20.000.000`)**, e historial de 12 meses.
- **Base (Checklist mensual):** Plantilla de pagos fijos (Enel, Vanti, Acueducto, Claro, Administración San Carlos, Mercado, Emmanuel, Areandina) para marcar como **Pagado** ajustando el valor real del recibo.
- **Lista (Movimientos):** Búsqueda y filtros por tipo (`Base`, `Variable`, `Ingreso`, `Ahorro`) y por persona (`Santiago` / `Laura`), con edición y eliminación rápida.
- **Categorías:** Creación, edición, topes mensuales y archivado seguro de categorías, subcategorías y plantilla de gastos fijos.
- **Ahorros:** Bolsillos independientes (*Fondo de Emergencia*, *CDTs Casa Chía*, *Cesantías Santiago*, *Cesantías Laura*, *Apto San Carlos*), gestión de correos del hogar y centro de respaldos Drive / Excel / JSON.

---

## Uso local (Windows PowerShell)

```powershell
# 1. Instalar dependencias
npm install

# 2. Copiar variables locales (.dev.vars está en .gitignore)
Copy-Item .dev.vars.example .dev.vars

# 3. Crear y poblar base de datos SQLite D1 local
npm run db:migrate:local
npm run db:seed:local

# 4. Iniciar en desarrollo
npm run dev
```

*(En `localhost`, aparecerá el botón **Entrar en Modo Local (Santiago)** para probar sin configurar Google OAuth).*

---

## Pruebas y verificación

```powershell
npm run types       # Regenerar tipos de Cloudflare Workers (worker-configuration.d.ts)
npm run typecheck   # Verificar TypeScript en Vue + Worker + compartido
npm test            # Pruebas unitarias de lógica financiera, fugas, CSV y respaldos (vitest)
npm run build       # Compilar bundle de producción (Worker + PWA cliente)
```

---

## Despliegue gratuito en Cloudflare Workers + D1

```powershell
# 1. Iniciar sesión en Cloudflare
npx wrangler login

# 2. Crear la base D1 gratuita y copiar el database_id real en wrangler.jsonc
npx wrangler d1 create mesflow-db

# 3. Regenerar tipos, migrar esquema y cargar categorías iniciales en la nube
npm run types
npm run db:migrate:remote
npm run db:seed:remote

# 4. Guardar clave secreta de sesión (nunca subirla a Git)
npx wrangler secret put SESSION_SECRET

# 5. Compilar y desplegar
npm run deploy
```

### Activar inicio de sesión con Google y respaldo automático en Drive (gratis)

1. Entra a [Google Cloud Console](https://console.cloud.google.com/), crea un proyecto gratuito y habilita **Google Drive API**.
2. En **Credenciales → OAuth Client ID (Aplicación web)**, agrega la URI de redirección autorizada:
   ```text
   https://<tu-subdominio-mesflow>.workers.dev/api/auth/google/callback
   ```
3. Agrega los secretos en Cloudflare:
   ```powershell
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   ```
4. Entra con tu correo `blenderparatodos@gmail.com` y acepta el permiso `drive.file`. Desde la pestaña **Ahorros**, agrega el correo Gmail de Laura para que entre desde su celular.
