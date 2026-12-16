# 01 · Visión y alcance

## Objetivo

Tener una herramienta personal, rápida y agradable de usar que ayude a **cuidar las finanzas**: saber cuánto entra, cuánto sale, cuánto se debe y qué viene por pagar, con avisos oportunos para no olvidar pagos ni pasarse del presupuesto.

## Usuario

- **Un único usuario: el administrador** (el dueño de las finanzas).
- No hay registro, ni gestión de otros usuarios, ni roles.
- Las credenciales del administrador se definen en el `.env` de la API (ver [08 · Seguridad](08-seguridad-y-autenticacion.md)).

## Principios del producto

1. **Registrar un gasto debe tomar segundos.** Acción rápida siempre visible (botón flotante), formularios cortos y valores por defecto inteligentes (fecha de hoy, última cuenta usada, categoría sugerida).
2. **Claridad antes que cantidad.** El dashboard responde tres preguntas: *¿cuánto tengo?*, *¿cuánto he gastado este mes?*, *¿qué tengo que pagar pronto?*
3. **Amigable y vivo.** Transiciones entre páginas y microinteracciones en botones, tarjetas y listas con Motion, sin sacrificar rendimiento.
4. **Móvil primero.** Se usa principalmente desde el teléfono como PWA instalada; también funciona en escritorio.
5. **Ligero y veloz.** Tanto en desarrollo como en producción.

## Alcance (MVP y fases siguientes)

| Módulo | Descripción | Fase |
|--------|-------------|------|
| Autenticación | Login del administrador con credenciales del `.env` | MVP (fases 1–2) |
| Cuentas | Efectivo, bancos, tarjetas, billeteras digitales; saldo por cuenta | MVP (fases 1–2) |
| Categorías | De ingreso y de gasto, con icono y color | MVP (fases 1–2) |
| Movimientos | Ingresos, gastos y transferencias entre cuentas | MVP (fases 1–2) |
| Dashboard | Saldo total, gasto del mes, próximos pagos | MVP (fases 1–2) |
| Deudas | Deudas nuevas o iniciadas hace tiempo, pagos, saldo pendiente, proyección | MVP (fases 1–2) |
| PWA | Instalable, funciona con conexión inestable para consultas | MVP (fases 1–2) |
| Notificaciones push | Firebase Cloud Messaging: vencimientos, presupuestos, resúmenes | Fase 3 |
| Presupuestos | Límite mensual por categoría con alertas por umbral | Fase 3 |
| Recurrentes | Ingresos/gastos fijos (salario, suscripciones, servicios) | Fase 3 |
| Reportes | Gráficas por categoría/mes, exportación CSV | Fase 4 |
| Integración Gmail | Detectar gastos en correos (bancos, tiendas, apps) y pedir aprobación | Fase 5 |

## Fuera de alcance

- Múltiples usuarios, familias o cuentas compartidas.
- Conexión directa a APIs bancarias (open banking).
- Inversiones, criptomonedas o cotizaciones en tiempo real.
- Apps nativas (Android/iOS): se cubre con la PWA.

## Integración con Gmail (planificada)

Se conectará a la cuenta de Gmail del administrador **solo en modo lectura** para detectar correos de gastos hechos con otras herramientas (notificaciones de bancos, tarjetas, PayPal, tiendas, apps de transporte o comida, suscripciones). El sistema **no registra el gasto automáticamente**: crea un *gasto detectado* y envía una notificación preguntando si ese gasto realmente se hizo. El administrador lo **aprueba** (se convierte en movimiento) o lo **rechaza**. Detalle en [07 · Integración con Gmail](07-integracion-gmail.md).
