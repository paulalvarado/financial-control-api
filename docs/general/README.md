# Financial Control — Documentación general

Base de conocimientos del proyecto **Financial Control**: una app personal (un solo usuario administrador) para controlar ingresos, gastos y deudas, con alertas push y, en una fase posterior, detección de gastos desde Gmail.

## Repositorios

| Repositorio | Contenido |
|-------------|-----------|
| [financial-control-api](https://github.com/paulalvarado/financial-control-api) | API REST (Node + Hono + Drizzle + SQLite), en Docker. Aquí vive esta documentación general. |
| [financial-control-app](https://github.com/paulalvarado/financial-control-app) | App PWA (React + Vite + Tailwind + Motion). |

## Índice

| # | Documento | Contenido |
|---|-----------|-----------|
| 01 | [Visión y alcance](01-vision-y-alcance.md) | Objetivo, usuario, alcance y lo que queda fuera |
| 02 | [Stack tecnológico](02-stack-tecnologico.md) | Tecnologías elegidas y por qué |
| 03 | [Arquitectura](03-arquitectura.md) | Componentes, flujos y comunicación |
| 04 | [Modelo de datos](04-modelo-de-datos.md) | Entidades, campos y reglas del dinero |
| 05 | [Módulos funcionales](05-modulos-funcionales.md) | Ingresos, gastos, deudas, presupuestos, dashboard |
| 06 | [Notificaciones push](06-notificaciones-push.md) | Firebase Cloud Messaging y tipos de alerta |
| 07 | [Integración con Gmail](07-integracion-gmail.md) | Detección de gastos y aprobación (fase futura) |
| 08 | [Seguridad y autenticación](08-seguridad-y-autenticacion.md) | Login del administrador, sesiones, secretos |
| 09 | [Entorno y despliegue](09-entorno-y-despliegue.md) | `.env`, desarrollo local y Dokploy |
| 10 | [Roadmap](10-roadmap.md) | Fases y checklist de avance |
| 11 | [Bitácora y decisiones](11-bitacora-y-decisiones.md) | Registro de avances y decisiones tomadas |

## Documentación de cada repositorio

- API: [financial-control-api/docs](../README.md)
- App: [financial-control-app/docs](https://github.com/paulalvarado/financial-control-app/blob/main/docs/README.md)

## Cómo mantener esta documentación

- Lo **transversal** (negocio, modelo de datos, integraciones, despliegue) vive aquí, en `docs/general/` de la API.
- Lo **específico de implementación** (estructura de carpetas, comandos, convenciones de código) vive en el `docs/` de cada repo.
- Cada avance o decisión relevante se anota en la [bitácora](11-bitacora-y-decisiones.md) y se marca en el [roadmap](10-roadmap.md).
