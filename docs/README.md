# financial-control-api — Base de conocimientos

API REST de Financial Control. Corre **siempre en Docker** (desarrollo y producción).

**Stack**: Node.js LTS · TypeScript · Hono · Zod · Drizzle ORM · SQLite (better-sqlite3, WAL) · Croner · firebase-admin · googleapis (fase 5).

## Índice

| Documento | Contenido |
|-----------|-----------|
| [Arquitectura y convenciones](arquitectura.md) | Estructura de carpetas, capas, módulos, jobs, convenciones de código |
| [Base de datos](base-de-datos.md) | Drizzle, migraciones, seeds, respaldos |
| [Entorno y Docker](entorno-docker.md) | `.env`, `docker compose`, comandos, Dockerfile, despliegue |
| [Endpoints](api-endpoints.md) | Contrato de la API REST |

## Inicio rápido

```bash
cd financial-control-api
docker compose up --build --watch     # API en http://localhost:3000
docker compose exec api npm run db:migrate
docker compose exec api npm run db:seed
```

## Documentación general

Visión, modelo de datos, reglas de negocio y despliegue global: [../../docs](../../docs/README.md).
