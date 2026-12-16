# 02 · Stack tecnológico

Criterio principal: **ligero y veloz** (en desarrollo y en producción), con buen soporte de **migraciones y modelos**, y **TypeScript de punta a punta** para compartir el mismo lenguaje y forma de pensar en API y app.

> Las versiones exactas se fijan al hacer el scaffolding de cada repo (usar las estables vigentes) y se anotan en el `docs/` del repo correspondiente.

## Resumen

| Capa | Tecnología | Por qué |
|------|-----------|---------|
| Lenguaje | **TypeScript** | Tipos en API y app, menos errores con montos y fechas |
| Iconos | **lucide-react** | Iconos de trazo, se importan uno por uno (sin peso extra) |
| Calidad | **Biome** + **Vitest** | Lint y formato en una sola herramienta rápida; pruebas en API y app |
| Runtime API | **Node.js 24 LTS** (en Docker, imagen `node:24-slim`) | Estable, misma versión mayor que la PC de desarrollo |
| Framework API | **Hono** | Muy ligero (~14 kB), rápido, API moderna, middlewares integrados (CORS, JWT, cookies) |
| Validación | **Zod** + `@hono/zod-validator` | Validación de entrada declarativa y tipos inferidos |
| ORM / migraciones | **Drizzle ORM** + **drizzle-kit** | Esquema en TypeScript = modelos tipados; migraciones SQL generadas y versionadas; sin runtime pesado |
| Base de datos | **SQLite** (`better-sqlite3`, modo WAL) | Cero servicios extra: vive en el mismo contenedor que la API, rapidísima para un solo usuario, respaldo = copiar un archivo |
| Tareas programadas | **Croner** | Cron sin dependencias, corre dentro del proceso de la API |
| Hash de contraseña | **Argon2** (`@node-rs/argon2`) | Estándar actual, binarios precompilados |
| Push (servidor) | **FCM HTTP v1 con `fetch`** + JWT de cuenta de servicio firmado con `node:crypto` | Sin `firebase-admin`: menos dependencias, mismo resultado |
| Gmail (fase 5) | **Gmail API REST con `fetch`** (`gmail.readonly`) | OAuth2 y lectura sin el paquete `googleapis` |
| App | **React** + **Vite** | Arranque instantáneo y HMR rápido con npm local |
| Estilos | **Tailwind CSS** | Sin CSS muerto en producción, diseño consistente |
| Componentes | **Propios** sobre Tailwind (shadcn/ui a demanda) | Button, Input, Sheet… con Motion integrado; se suman piezas de shadcn/ui (Radix) solo cuando hagan falta |
| Animaciones | **Motion** (`motion/react`) | Transiciones de página, gestos y layout animations |
| Rutas | **React Router** | Estándar, integra bien con `AnimatePresence` |
| Datos del servidor | **TanStack Query** | Caché, reintentos, estados de carga, persistencia offline |
| Estado local | **Zustand** | Mínimo y sin boilerplate (UI, preferencias) |
| Formularios | **React Hook Form** + **Zod** | Rápidos y con la misma validación que la API |
| Gráficas | **Propias en SVG/HTML** | Livianas, colores validados para daltonismo, panel táctil y vista de tabla |
| PWA | **vite-plugin-pwa** (`injectManifest`) | Service worker propio que combina caché + mensajes de Firebase |
| Push (cliente) | **Firebase JS SDK** (`firebase/messaging`) | Token del dispositivo y notificaciones en primer plano |
| Despliegue | **Dokploy** | API y app como servicios Docker con dominio y HTTPS |

## Decisiones clave

### ¿Por qué SQLite y no PostgreSQL/MySQL?

- Es una app de **un solo usuario**: no hay concurrencia de escritura que justifique un servidor de base de datos.
- La base vive **dentro del mismo contenedor** de la API (un volumen montado), sin servicio adicional, sin consumo extra de RAM.
- Respaldos triviales (`VACUUM INTO` diario a un archivo con fecha).
- Drizzle permite migrar a PostgreSQL más adelante cambiando el dialecto si algún día hiciera falta.

### ¿Por qué Hono y no Express, NestJS o Laravel?

- Express es más lento y anticuado en tipos; NestJS y Laravel son pesados para este tamaño de proyecto.
- Hono es mínimo, rápido, con tipos de primera y corre igual en Node, Bun o edge si se quisiera cambiar el runtime.

### ¿Por qué Drizzle y no Prisma?

- Drizzle no necesita motor ni cliente generado pesado; el esquema es TypeScript puro.
- Las migraciones son archivos `.sql` legibles y versionados en git.
- Las consultas se escriben casi como SQL, sin sorpresas de rendimiento.

### ¿Por qué React + Vite?

- Vite da arranque y recarga casi instantáneos con el npm instalado en la PC.
- Motion tiene su mejor soporte en React (`AnimatePresence`, `layout`, gestos).
- Ecosistema maduro para PWA y Firebase.

## Entornos de ejecución

| Proyecto | Desarrollo | Producción |
|----------|-----------|-----------|
| API | Docker (`docker compose`), código montado con recarga en caliente | Imagen Docker en Dokploy |
| App | `npm run dev` local (Vite) | Build estático servido por contenedor ligero en Dokploy |
