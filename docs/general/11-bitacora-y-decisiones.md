# 11 · Bitácora y decisiones

## Decisiones (ADR resumidas)

Formato: **ID · fecha · decisión** — contexto y consecuencia. Si una decisión cambia, no se borra: se agrega una nueva que la reemplaza.

| ID | Fecha | Decisión | Motivo |
|----|-------|----------|--------|
| D-001 | 2026-11-20 | Dos repositorios (`financial-control-api`, `financial-control-app`) y raíz sin git para docs generales | Separar despliegues y bases de conocimiento |
| D-002 | 2026-11-20 | TypeScript en API y app | Un solo lenguaje, tipos para montos y fechas |
| D-003 | 2026-11-20 | API con Hono + Drizzle ORM | Ligero, veloz, migraciones SQL versionadas y modelos tipados |
| D-004 | 2026-11-20 | SQLite en el mismo contenedor de la API (volumen `/data`) | Un solo usuario; sin servicio extra; respaldo simple |
| D-005 | 2026-11-20 | Montos en centavos enteros, tasas en puntos básicos | Evitar errores de redondeo con decimales |
| D-006 | 2026-11-20 | Saldos calculados desde movimientos, no almacenados | Evitar descuadres; costo despreciable en SQLite |
| D-007 | 2026-11-20 | App React + Vite + Motion + Tailwind, PWA con `vite-plugin-pwa` (`injectManifest`) | Desarrollo rápido con npm local; un único SW para caché y FCM |
| D-008 | 2026-11-20 | Un solo usuario administrador con credenciales en `.env` (hash Argon2id) | Uso personal; sin mantenimiento de usuarios |
| D-009 | 2026-11-20 | Un único `.env` por repo, sin ejemplos ni variantes por entorno; en producción se usan las mismas variables en Dokploy | Simplicidad para proyecto personal |
| D-010 | 2026-11-20 | Sesión por JWT en cookie httpOnly, dominios `app.` y `api.` del mismo dominio base | Cookie *same-site*, sin tokens en `localStorage` |
| D-011 | 2026-11-20 | Jobs programados con Croner dentro del proceso de la API | Sin servicios adicionales |
| D-012 | 2026-11-20 | Gmail con OAuth `gmail.readonly`; los gastos detectados siempre requieren aprobación | Privacidad y control del usuario |
| D-013 | 2026-11-20 | Diseño **B · Noche**: oscuro, acento lima `#A3E635`, Inter + Space Grotesk, barra inferior flotante | Elegido entre 3 propuestas |
| D-014 | 2026-11-20 | Node 24 LTS en API (`node:24-slim`) y app; `better-sqlite3` se compila en la etapa `deps` del Dockerfile | No hay binario precompilado para Node 24 en better-sqlite3 13 |
| D-015 | 2026-11-20 | Componentes de UI propios (Button, Input, Sheet…) en lugar de shadcn/ui; shadcn se suma a demanda | Menos dependencias y Motion integrado |
| D-016 | 2026-11-20 | URLs de la app en español (`/movimientos`, `/deudas`, `/mas`); código y API en inglés | URLs legibles para el usuario |
| D-017 | 2026-11-20 | Todo el código con comentarios en español: encabezado por archivo y JSDoc por función/ruta/modelo | Pedido del usuario: máximo orden y legibilidad |
| D-018 | 2026-11-20 | Fuentes autoalojadas solo con subconjunto latino | Bajar el precache de la PWA (~800 KB menos) |
| D-019 | 2026-11-20 | Producción en proyecto Dokploy propio "FINANCIAL CONTROL"; dominios `finanzas-app` y `finanzas-api.paulperez.dev`; seed automático al arrancar | Mismo esquema que el resto de apps del servidor; producción lista sin pasos manuales |
| D-020 | 2026-11-20 | Push con FCM HTTP v1 vía `fetch` y JWT firmado con `node:crypto` (sin `firebase-admin`) | Menos dependencias y arranque más liviano |
| D-021 | 2026-11-20 | Gmail con REST + `fetch` (sin `googleapis`); refresh token cifrado AES-256-GCM | Ligereza; el token nunca queda en claro |
| D-022 | 2026-11-20 | Gráficas propias en SVG/HTML en lugar de Recharts; series `#199e70` (ingreso), `#d95926` (gasto), `#3987e5` (neutra) validadas con la guía de dataviz | Lima/naranja de marca fallaban la prueba de daltonismo y la banda de luminosidad sobre fondo oscuro |
| D-023 | 2026-11-20 | Seed idempotente en cada arranque y jobs (alertas 08:00, respaldo 03:00, Gmail cada 15 min) dentro del proceso de la API | Producción sin pasos manuales y sin servicios extra |
| D-024 | 2026-11-20 | Proyecto Firebase propio `financial-control-fc26` | Aislado de los demás proyectos del usuario |
| D-025 | 2026-11-20 | El SW atiende el evento `push` directamente (sin `firebase/messaging/sw`) | Con el SDK, con la app abierta el mensaje iba a la página y no se mostraba notificación; si la página aún no escuchaba, se perdía. El token se sigue pidiendo con el SDK en la página |
| D-026 | 2026-11-23 | Los aportes a un deseo son apartados virtuales (`wish_contributions`): no mueven dinero ni crean movimientos | El dinero suele quedarse en la misma cuenta; así no se ensucian saldos ni reportes. Lo ahorrado se calcula sumando aportes (regla D-006) |
| D-027 | 2026-11-23 | Capacidad de ahorro = promedio de ingresos − gastos de los últimos 3 meses completos con movimientos; se sugiere destinar el 50 % a un deseo | Recomendación conservadora que deja colchón; el usuario puede escribir otro monto mensual |
| D-028 | 2026-11-23 | Plan de deseos en 4 frecuencias (diaria, semanal, quincenal, mensual); la recomendación usa la frecuencia del ingreso recurrente más grande | La recomendación sigue el ritmo en que cobra el usuario. "Quincenal" pasó a ser 15 y fin de mes (D-030) |
| D-029 | 2026-11-23 | Retiro/depósito de efectivo = transferencia + comisión en la categoría sembrada "Comisiones bancarias"; el arqueo se guarda como ajuste de saldo | Reutiliza transferencias y ajustes existentes; la comisión sí cuenta como gasto |
| D-030 | 2026-11-23 | "Quincenal" = días 15 y fin de mes (`semimonthly`, 24 al año) en recurrentes, deudas y deseos; "cada 2 semanas" (`biweekly`) queda como opción aparte. La migración 0004 pasó los recurrentes `biweekly` a `semimonthly` | Así se paga el salario del usuario (El Salvador); con 14 días las fechas se desfasaban |
| D-031 | 2026-11-23 | Un recurrente puede llegar hasta `early_days` antes de su fecha: desde ese día se pide confirmarlo; al confirmarlo antes se registra con la fecha real (hoy) y la regla avanza a su siguiente fecha programada. Sin fecha explícita: hoy si es antes de la fecha, la fecha programada si es el mismo día o después | El salario suele caer el 13 o el 29 y a veces justo el 15 o fin de mes; el movimiento debe tener el día en que llegó el dinero |
| D-033 | 2026-11-23 | Cuenta de ahorro de los deseos en el ajuste `wish_savings` (`{ accountId }`, no tarjetas de crédito). Un aporte con `fromAccountId` distinta crea la transferencia origen → ahorro (`wish_contributions.transaction_id`); quitar el aporte la anula; eliminar o cancelar el deseo la conserva | El usuario quiere que lo que aparta para un deseo quede junto en una cuenta real; el ajuste (no una columna en cuentas) garantiza una sola cuenta de ahorro |
| D-034 | 2026-12-06 | **Fondos iniciales**: `transactions.budget_month` guarda el mes contable de un ingreso (solo el siguiente al de su fecha; null = el suyo). Los totales mensuales cuentan ingresos por mes contable y gastos por fecha; los saldos no cambian. Asignación automática opcional por "últimos N días del mes" (`opening_funds`), no por día fijo; en recurrentes se usa la fecha programada | El salario del 30 de noviembre dejaba diciembre "sin ingresos" y con 1000 % gastado. Un día fijo de corte fallaría en febrero (fin de mes el 28); sumar el sobrante del mes anterior no corregía noviembre ni los reportes |
| D-032 | 2026-11-23 | Los PATCH usan `parcial()` (lib/schemas) en lugar de `.partial()` | En Zod 4, `.partial()` conserva los `.default()`: pausar un recurrente lo volvía mensual, archivar una cuenta ponía su saldo inicial en 0, cancelar un deseo cambiaba su prioridad |

## Bitácora de avance

Entradas en orden cronológico inverso (lo más reciente arriba).

### 2026-12-06 — Fondos iniciales (ingresos de fin de mes para el mes siguiente)
- Problema: con el salario del 30 de noviembre, diciembre aparecía sin ingresos y con un gasto del 1000 %, y noviembre se veía más holgado de lo real.
- API: columna `budget_month` (migración `0006_fondos_iniciales`), `lib/budget-month.ts` (últimos días del mes, validación), totales mensuales por mes contable con `openingFundsCents` y `carriedOverCents` (dashboard, reportes, resumen mensual y capacidad de ahorro), asignación automática en ingresos manuales, recurrentes (por fecha programada) y cobros de deudas, `GET /transactions/opening-funds`, `PATCH /transactions/:id/budget-month` y ajuste `openingFunds` (D-034).
- App: interruptor "Cuenta para {mes}" en el formulario de ingresos, detalle "para {mes}" en las filas, tarjeta del inicio con "Incluye $X del mes anterior" y aviso cuando hay gastos sin ingresos, y la pantalla **Fondos iniciales** en Más.
- La asignación automática empieza **desactivada**: se activa en Fondos iniciales. Los ingresos ya registrados (el salario del 30 de noviembre) se pasan con un toque en esa pantalla.
- Pruebas: API 80 (10 nuevas; falla `alertas de cuotas`, que depende de la fecha y ya fallaba antes del cambio) · App 28 (3 nuevas).

### 2026-11-23 — Cuenta de ahorro para los deseos
- En **Deseos** se elige la **cuenta de ahorro** (tarjeta con su saldo y lo apartado). Desde entonces, **Apartar** pide de qué cuenta **sale** el dinero y crea la transferencia hacia la cuenta de ahorro ("Ya estaba en …" no mueve nada). Cada aporte muestra "Desde …" (D-033).
- Quitar un aporte anula su transferencia (el dinero vuelve a la cuenta de origen). La compra al contado propone pagar desde la cuenta de ahorro.
- Los aportes anteriores (virtuales) no se mueven; la tarjeta indica cuánto de lo apartado está fuera de la cuenta.
- Migración `0005_ahorro_deseos`: `wish_contributions.transaction_id`. Endpoints `GET`/`PUT /wishes/savings`.
- Pruebas: API 70 · App 25. Verificado en viewport móvil con una base desechable.

### 2026-11-23 — Salario quincenal que llega antes
- **Quincenal = 15 y fin de mes** (`semimonthly`) en recurrentes, deudas y plan de deseos; "Cada 2 semanas" (`biweekly`) queda aparte (D-030). Al elegir quincenal, la próxima fecha se lleva al 15 o al fin de mes.
- **Confirmación anticipada** (D-031): campo **Puede llegar antes** (0–7 días) en los ingresos recurrentes. Desde ese día el inicio muestra **¿Ya te llegó tu salario?** con **Ya llegó** (registra con la fecha de hoy) y **Ajustar** (abre la regla con monto y fecha "Llegó el"). Avisos: al abrir la ventana, el mismo día y, si sigue sin confirmar, un día después. En modo automático se puede confirmar antes; si no, se registra solo en su fecha.
- Migración `0004_salario_quincenal`: columna `recurring_rules.early_days` y paso de los recurrentes `biweekly` a `semimonthly` (próxima fecha al 15 o fin de mes; ingresos con 3 días de anticipo).
- **Corrección** (D-032): los PATCH ya no rellenan con valores por defecto los campos que no se envían (afectaba cuentas, categorías, deudas, reglas de Gmail, recurrentes, movimientos y deseos).
- Pruebas: API 69 · App 25. Verificado en viewport móvil con una base desechable.

### 2026-11-23 — Fase 6: efectivo y deseos
- **Efectivo**: en cuentas de tipo efectivo, botón **Contar efectivo** (billetes de $100 a $1 y monedas de $1 a 1¢, total en vivo y diferencia con la app; al guardar crea el ajuste de saldo). Botones **Retirar** y **Depositar** en todas las cuentas: `POST /transactions/cash` registra la transferencia y, si hay comisión, el gasto en la nueva categoría sembrada "Comisiones bancarias" (D-029). El dashboard muestra **En efectivo** bajo el patrimonio.
- **Deseos** (`/deseos`, en Más): precio, categoría, prioridad, tasa si se compra a cuotas, fecha objetivo y enlace. Se aparta dinero con aportes virtuales (D-026). El detalle estima la capacidad de ahorro desde el historial (D-027) y, para diario/semanal/quincenal/mensual, calcula cuánto apartar para comprarlo al contado, el menor número de cuotas que cabe en el presupuesto (amortización francesa si hay tasa) y cuánto apartar para llegar a la fecha objetivo. Recomienda comprar ya, cuotas sin intereses o ahorrar (con los intereses que se evitan), en la frecuencia del salario (D-028). **Lo compré** registra el gasto al contado o crea la deuda con sus cuotas y el gasto de la prima.
- Migración `0003_deseos` (`wishes`, `wish_contributions`). Lógica pura en `financial-control-api/src/lib/wish-plan.ts`, `financial-control-app/src/features/wishes/lib/frequency.ts` y `features/accounts/lib/cash-count.ts`.
- Pruebas: API 58 (12 nuevas) · App 25 (11 nuevas). Verificado de punta a punta en viewport móvil con una base desechable (conteo → ajuste, retiro con comisión, plan y hoja de compra).

### 2026-11-20 — Alineación del formulario de deudas
- Cuota, frecuencia, día de pago, total de cuotas y tasa en una sola rejilla de 2 columnas (antes una de 3 que, sin día de pago, quedaba desfasada). Etiquetas más cortas para que no salten de línea y desalineen los campos.
- Campos de fecha alineados a la izquierda en Chrome Android (estilo base en `index.css`).

### 2026-11-20 — Botón para instalar la app
- Tarjeta **Instala la app** en Más y Ajustes: usa el diálogo de Chrome/Edge (`beforeinstallprompt` guardado al arrancar), pasos de Safari en iPhone y, en Ajustes, la indicación del menú del navegador cuando no hay oferta. Se oculta al abrirse instalada. Detalle en la [doc de PWA de la app](https://github.com/paulalvarado/financial-control-app/blob/main/docs/pwa-y-notificaciones.md).

### 2026-11-20 — Push activado en producción
- VAPID y cuenta de servicio cargadas en `.env` y Dokploy; credenciales verificadas contra Google y FCM.
- Las pruebas desde Ajustes no mostraban nada: FCM aceptaba el envío, pero con la app abierta el SDK del SW entregaba el mensaje a la página (solo *toast*) y, recién activado el permiso, nadie lo escuchaba. Ahora el SW muestra siempre la notificación y avisa a la página con `PUSH_RECIBIDO` para refrescar datos (D-025).
- La API ya no desactiva dispositivos por cualquier `INVALID_ARGUMENT` (solo si se refiere al token) y registra el motivo de cada rechazo de FCM.
- Las pruebas de la API borran las variables `FIREBASE_*`: nunca llaman a Firebase aunque el `.env` real las tenga.

### 2026-11-20 — Fases 2 a 5 completas
- **Fase 2 · Núcleo financiero**: cuentas (saldo calculado, ajuste), categorías (reasignación al borrar), movimientos (paginación por cursor, búsqueda, deshacer, sugerencia de categoría), deudas nuevas y existentes (pagos con desglose, proyección con interés, simulación de abonos), dashboard real y caché offline en IndexedDB. Las pruebas detectaron un error en la subconsulta de saldos (columna sin calificar) y se corrigió.
- **Fase 3 · Alertas y planificación**: recurrentes (recordatorio o automático), presupuestos con alertas por umbral sin duplicar, centro de notificaciones, ajustes de avisos y horario de silencio, job diario (cuotas, recurrentes, resumen mensual) y push FCM. Proyecto Firebase creado; faltan VAPID y cuenta de servicio (paso manual en las consolas de Google).
- **Fase 4 · Reportes y respaldos**: ingresos vs gastos, gasto por categoría, evolución de deuda, exportación CSV (BOM para Excel), respaldo diario con `VACUUM INTO`, retención y descarga desde Ajustes.
- **Fase 5 · Gmail**: OAuth solo lectura, reglas por remitente con probador, sincronización idempotente con detección de duplicados, pantalla "Por aprobar" con gestos y acciones Sí/No desde la notificación. Falta crear las credenciales OAuth (paso manual en las consolas de Google).
- Pruebas: API 45 (integración con SQLite en memoria y Google simulado) · App 14 (lógica pura). Cada fase verificada con capturas en viewport móvil y desplegada por push a `main`.
- Nota de entorno: en Git Bash, Vitest de la app falla con "reading 'config'" porque la unidad queda en minúscula (`c:`) y Node carga `vitest` dos veces; ejecutarlo desde PowerShell/cmd.


### 2026-11-20 — Primera publicación en Dokploy
- Repos **privados** en GitHub: `paulalvarado/financial-control-api` y `paulalvarado/financial-control-app` (sin `.env`, bases de datos ni secretos; revisado antes del primer commit). `.gitattributes` con LF.
- Dokploy: proyecto nuevo **FINANCIAL CONTROL** (no se tocó el proyecto existente "FINANCE APP"). Apps `API` y `APP` con Dockerfile target `prod`, auto-deploy por push a `main`, volumen `financial_control_data` en `/data`.
- Dominios `https://finanzas-app.paulperez.dev` y `https://finanzas-api.paulperez.dev` (Cloudflare con proxy + Let's Encrypt).
- La API ahora ejecuta el seed (idempotente) al arrancar, para que producción tenga categorías sin entrar al contenedor.
- Verificado en producción: health, CORS, login con cookie `Secure; HttpOnly; SameSite=Lax`, navegación completa en viewport móvil y auto-deploy al hacer push.

### 2026-11-20 — Fase 1: base técnica de API y app
- **API** (`financial-control-api`): Hono + Drizzle + SQLite en Docker. Migración `0000_inicial` con `accounts`, `categories`, `transactions`, `debts`, `debt_payments` y `settings` (CHECKs de montos positivos, desglose de pagos y transferencias). Seed de 21 categorías y ajustes. Auth del administrador con JWT en cookie httpOnly, sesión deslizante, `logout-all` por versión de sesión, límite de 5 intentos/15 min y guardia anti-CSRF. 12 pruebas de integración en verde. Imagen `prod` verificada (migra al arrancar, logs JSON, health check).
- **App** (`financial-control-app`): Vite + React + Tailwind v4 + Motion con el diseño B. Login, rutas protegidas, inicio, movimientos, deudas y "Más" (estados vacíos), barra inferior flotante con indicador animado, transiciones direccionales, hoja de alta rápida con teclado numérico, PWA con service worker propio y aviso de actualización. 10 pruebas de utilidades en verde. Verificado de punta a punta contra la API (login → inicio → alta rápida → más) con capturas en tamaño móvil.
- **Pendiente de la fase 1**: despliegue en Dokploy (definir si se reutiliza el proyecto "FINANCE APP" existente, que hoy tiene una base MySQL) y DNS en Cloudflare.
- **Siguiente paso**: Fase 2 — cuentas, categorías, movimientos, dashboard con datos reales y deudas.

### 2026-11-20 — Fase 0: documentación inicial
- Creada la estructura de carpetas: `docs/`, `financial-control-api/docs/`, `financial-control-app/docs/`.
- Documentados visión, stack, arquitectura, modelo de datos, módulos, push, Gmail, seguridad, entorno/despliegue y roadmap.
- **Siguiente paso**: Fase 1 — scaffolding de la API (Docker + Hono + Drizzle) y de la app (Vite + React + PWA).
