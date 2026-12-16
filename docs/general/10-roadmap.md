# 10 · Roadmap

Marcar cada tarea al completarla y registrar el avance en la [bitácora](11-bitacora-y-decisiones.md).

## Fase 0 — Documentación
- [x] Visión, alcance y stack
- [x] Arquitectura y modelo de datos
- [x] Módulos, notificaciones, Gmail, seguridad y despliegue
- [x] Documentación inicial de cada repositorio

## Fase 1 — Base técnica (MVP)
**Diseño**
- [x] Elegir dirección visual → **Opción B · Noche** (2026-11-20)

**API**
- [x] Scaffolding: Hono + TypeScript + Dockerfile multi-etapa + `docker-compose.yml`
- [x] Drizzle + SQLite (WAL) + primera migración (`0000_inicial`: 6 tablas) + seed de categorías
- [x] Configuración validada con Zod (falla al arrancar si falta una variable)
- [x] Autenticación del administrador (login, logout, logout-all, me, rate limit, anti-CSRF)
- [x] Manejo uniforme de errores, logs y `/health`
- [x] Pruebas de integración (12) y build de producción verificado

**App**
- [x] Scaffolding: Vite + React + TypeScript + Tailwind (componentes propios en lugar de shadcn/ui)
- [x] PWA (manifest, iconos, SW con `injectManifest`, aviso de actualización)
- [x] Layout móvil: barra inferior flotante, botón flotante, tema oscuro (diseño B)
- [x] Transiciones de página con Motion y sistema de animaciones base
- [x] Login y rutas protegidas
- [x] Pruebas de utilidades (10) y build de producción verificado

**Despliegue temprano**
- [x] Repos privados en GitHub (`paulalvarado/financial-control-api` y `-app`)
- [x] API y app desplegadas en Dokploy con dominio y HTTPS (`finanzas-app` / `finanzas-api.paulperez.dev`), auto-deploy por push verificado

## Fase 2 — Núcleo financiero (MVP)
- [x] Cuentas (CRUD, saldo calculado, ajuste de saldo)
- [x] Categorías (CRUD, archivar)
- [x] Movimientos: ingresos, gastos, transferencias; alta rápida; lista con filtros
- [x] Dashboard (patrimonio, mes actual, últimos movimientos)
- [x] Deudas: alta nueva y existente, pagos, saldo, proyección y simulación
- [x] Caché offline de consultas (TanStack Query persistido)

## Fase 3 — Alertas y planificación
- [x] Firebase: proyecto `financial-control-fc26`, registro de dispositivos y envío de prueba (falta VAPID y cuenta de servicio: manual, ver docs/12)
- [x] Jobs: vencimientos de deudas, recurrentes, resumen mensual
- [x] Recurrentes (modos `remind` y `auto`)
- [x] Presupuestos con alertas por umbral
- [x] Centro de notificaciones en la app y preferencias por tipo

## Fase 4 — Reportes y respaldos
- [x] Gráficas por categoría y evolución mensual
- [x] Exportación CSV
- [x] Respaldo diario de SQLite con retención

## Fase 5 — Integración con Gmail
- [ ] Proyecto de Google Cloud, OAuth `gmail.readonly` en estado *In production* (manual, ver docs/12)
- [x] Conectar/desconectar cuenta, token cifrado
- [x] Reglas de extracción por remitente + probador de reglas
- [x] Job de sincronización y deduplicación
- [x] Pantalla "Por aprobar" con gestos y aprobación en lote
- [x] Push con acciones Sí / No

## Fase 6 — Efectivo y deseos
- [x] Efectivo: conteo por billetes y monedas (arqueo) con ajuste de saldo
- [x] Efectivo: retiro y depósito con comisión opcional (transferencia + gasto en "Comisiones bancarias")
- [x] Efectivo en la mano en el dashboard
- [x] Deseos: lista, prioridad, fecha objetivo, aportes (apartados virtuales)
- [x] Deseos: capacidad de ahorro desde el historial y plan diario, semanal, quincenal y mensual (contado o cuotas)
- [x] Deseos: recomendación (comprar ya, cuotas sin intereses, ahorrar) y registro de la compra (gasto o deuda)
- [x] Quincenal = días 15 y fin de mes en recurrentes, deudas y deseos ("cada 2 semanas" queda aparte)
- [x] Salario que llega antes: se confirma desde N días antes con la fecha real ("¿Ya te llegó tu salario?" en el inicio)
- [x] Deseos: cuenta de ahorro; cada aporte se transfiere a ella y la compra al contado se propone desde ahí
- [x] Fondos iniciales: ingresos de fin de mes que cuentan para el mes siguiente (por ingreso, pantalla de gestión y asignación automática de los últimos N días)
