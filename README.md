# Financial Control — API

API de **Financial Control**, una app personal de finanzas: cuentas, ingresos, gastos y transferencias, deudas con proyección de pagos, presupuestos con alertas, movimientos recurrentes, deseos de compra con plan de ahorro y detección de gastos a partir de correos de Gmail.

La app (PWA) está en [financial-control-app](https://github.com/paulalvarado/financial-control-app).

## Qué hace

- **Cuentas y movimientos:** efectivo, bancos, tarjetas y billeteras; ingresos, gastos y transferencias con búsqueda, paginación por cursor y deshacer.
- **Deudas:** nuevas o iniciadas hace tiempo, pagos con desglose, proyección con interés y simulación de abonos extra.
- **Presupuestos** mensuales por categoría con alertas por umbral, sin avisos duplicados.
- **Recurrentes:** salario, suscripciones y servicios, en modo recordatorio o automático, con frecuencias semanal, quincenal (15 y fin de mes), mensual o anual.
- **Fondos iniciales:** un ingreso de fin de mes (por ejemplo, el salario del 30) puede contar para el presupuesto del mes siguiente.
- **Deseos:** precio, prioridad y fecha objetivo, con un plan de ahorro diario, semanal, quincenal o mensual calculado desde el historial.
- **Gmail:** lee correos de bancos, tiendas y apps, crea *gastos detectados* y pregunta por notificación si el gasto es real antes de registrarlo.
- **Notificaciones push** (Firebase Cloud Messaging), **reportes** y exportación CSV.

## Detalles técnicos

- **Gmail en solo lectura** (`gmail.readonly`) con OAuth; el refresh token se guarda cifrado con AES-256-GCM.
- **Sincronización idempotente** con reglas por remitente y expresiones regulares que se prueban desde la app; si ya existe un movimiento del mismo monto en ±1 día, se marca como posible duplicado.
- **Dinero en centavos enteros** y **saldos calculados desde los movimientos**, nunca guardados.
- **Seguridad:** contraseña con Argon2id, sesión en cookie `HttpOnly`, verificación de `Origin` y límite de intentos en el login.
- **Jobs programados** (Croner): alertas diarias, sincronización de Gmail y respaldo diario con `VACUUM INTO` y retención configurable.
- **Pruebas de integración** contra SQLite en memoria, con Google y Firebase simulados.

## Stack

Node.js 24 · TypeScript · Hono · Zod · Drizzle ORM · SQLite (better-sqlite3, WAL) · Croner · Firebase Admin (FCM) · Gmail API (OAuth 2.0) · Vitest · Biome · Docker

## Correr en local

Todo corre dentro de Docker. Crea un `.env` en la raíz con las variables descritas en [docs/entorno-docker.md](docs/entorno-docker.md) y luego:

```bash
docker compose up --build --watch            # API en http://localhost:3000
docker compose run --rm api npm test         # pruebas
```

Las migraciones y los datos iniciales se aplican solos al arrancar.

## Documentación

- [Documentación general](docs/general/README.md): visión, arquitectura, modelo de datos, notificaciones, integración con Gmail, seguridad, despliegue, roadmap y bitácora de decisiones.
- [Documentación de la API](docs/README.md): arquitectura y convenciones, base de datos, entorno y endpoints.

## Despliegue

Dokploy en un VPS propio: imagen Docker multi-etapa, volumen persistente para SQLite y despliegue automático en cada push a `main`.
