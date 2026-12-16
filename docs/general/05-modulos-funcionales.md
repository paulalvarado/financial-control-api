# 05 · Módulos funcionales

Reglas de negocio de cada módulo. Los campos están en [04 · Modelo de datos](04-modelo-de-datos.md).

## Dashboard (inicio)

Responde de un vistazo:

1. **Patrimonio disponible**: suma de saldos de cuentas con `include_in_total`.
2. **Este mes**: ingresos, gastos y diferencia; barra de progreso contra el mes anterior. Los ingresos se cuentan por su **mes contable** e incluyen los fondos iniciales (ver Movimientos); si hay gastos sin ingresos, la tarjeta invita a revisar los ingresos de fin del mes pasado.
3. **Próximos pagos (7–15 días)**: cuotas de deudas y gastos recurrentes, ordenados por fecha.
4. **Deuda total pendiente** (`i_owe`) y lo que me deben (`owed_to_me`).
5. **Presupuestos en riesgo**: categorías sobre el 80 %.
6. **Gastos detectados por aprobar** (fase 5): contador con acceso directo.
7. **Últimos movimientos** (5–10).

## Cuentas
- CRUD de cuentas; archivar en lugar de borrar si tienen movimientos.
- Detalle de cuenta: saldo actual y movimientos filtrados.
- Tarjetas de crédito: muestran saldo usado, límite y disponible.
- **Ajuste de saldo**: si el saldo real no coincide, se crea un movimiento de ajuste (categoría de sistema "Ajuste") en lugar de editar el saldo inicial.

## Efectivo (fase 6)
- El efectivo es una cuenta de tipo `cash`; su saldo se calcula como el de cualquier cuenta.
- **Contar efectivo** (arqueo): cantidad de billetes ($100, 50, 20, 10, 5, 2, 1) y monedas ($1, 50¢, 25¢, 10¢, 5¢, 1¢); muestra el total y la diferencia con la app; al guardar se crea un ajuste de saldo por la diferencia.
- **Retirar / Depositar**: transferencia entre el banco y el efectivo; la comisión opcional se registra como gasto en "Comisiones bancarias" sobre la cuenta que no es de efectivo.
- Dashboard: "En efectivo" bajo el patrimonio.

## Deseos (fase 6)
- Lista de cosas que se quieren comprar con precio, prioridad, categoría, tasa a cuotas, fecha objetivo y enlace.
- **Cuenta de ahorro**: una cuenta (no tarjeta de crédito) donde se junta el dinero de los deseos. Se elige en Deseos; muestra su saldo y lo apartado.
- **Aportes**: dinero apartado para el deseo. Con cuenta de ahorro se indica de qué cuenta sale y se crea la transferencia hacia ella (quitar el aporte la anula); sin cuenta de ahorro es virtual. Avance = ahorrado / precio.
- **Capacidad de ahorro**: promedio de ingresos − gastos de los últimos 3 meses completos con movimientos (o el mes en curso si aún no hay); se sugiere destinar el 50 %. El usuario puede escribir otro monto mensual.
- **Plan** para cada frecuencia (diaria, semanal, quincenal, mensual), con el monto mensual convertido al periodo:
  - Contado: periodos necesarios para juntar lo que falta y monto parejo por periodo.
  - Cuotas: menor número de cuotas cuya cuota cabe en el monto por periodo (lo ahorrado cuenta como prima); con tasa, amortización francesa.
  - Fecha objetivo: cuánto apartar por periodo para llegar a tiempo y si cabe en el presupuesto.
  - Más de 10 años = no alcanzable.
- **Recomendación** en la frecuencia del ingreso recurrente más grande: comprar ya (si ya está ahorrado), cuotas sin intereses (si la tasa es 0), ahorrar y comprar al contado (si hay intereses, mostrando cuánto se evita) o "no alcanza".
- **Lo compré**: al contado crea el gasto; a cuotas crea la deuda (precio − prima) y el gasto de la prima; "solo marcar" no registra nada.
- Dashboard: el deseo de mayor prioridad con su avance.

## Movimientos (ingresos, gastos, transferencias)
- Alta rápida desde el botón flotante: monto (teclado numérico), tipo, categoría, cuenta, fecha (hoy por defecto), descripción opcional.
- Recordar la última cuenta usada y sugerir categoría según la descripción usada antes.
- Transferencia: mueve dinero entre cuentas propias, no cuenta como ingreso ni gasto en reportes.
- Lista con agrupación por día, búsqueda por texto y filtros (tipo, cuenta, categoría, rango de fechas).
- Editar y eliminar (borrado lógico, con opción de deshacer por unos segundos).
- **Fondos iniciales**: un ingreso de fin de mes (salario del 30, pago de un proyecto del 29, cobro de una deuda) puede contar para el mes siguiente sin cambiar su fecha (`budget_month`). Se elige con el interruptor "Cuenta para {mes}" del formulario o en la pantalla **Fondos iniciales** (en Más), que lista los ingresos del mes anterior. Con la asignación automática activada, los ingresos de los últimos N días del mes pasan solos; en un recurrente se decide con su fecha programada, aunque llegue antes. Totales mensuales, reportes, resumen mensual y capacidad de ahorro usan este mes; los saldos y los gastos, la fecha real.

## Categorías
- CRUD con icono y color; separadas en ingreso y gasto.
- No se puede borrar una categoría con movimientos: se archiva o se reasignan sus movimientos.

## Deudas
Soporta **deudas nuevas** y **deudas iniciadas hace tiempo**.

**Alta de deuda nueva**: monto, tasa, cuota, frecuencia, día de pago, plazo. El saldo inicial es el monto original.

**Alta de deuda existente** (asistente en pasos):
1. Datos originales: monto original, fecha en que se contrajo, plazo, tasa.
2. Situación actual: saldo pendiente hoy (dato del estado de cuenta) y cuotas ya pagadas.
3. Próximo pago: fecha y monto de la cuota.
La app no necesita el historial pasado; empieza a seguirla desde `tracking_start_date`.

**Pagos**:
- Registrar pago → crea un `debt_payment` y su movimiento de gasto en la cuenta elegida (categoría "Pago de deudas").
- Desglose opcional capital / interés / comisiones.
- Al llegar el saldo a 0 se marca `paid` con una animación de celebración.

**Detalle de deuda**:
- Saldo pendiente, porcentaje pagado, cuotas restantes, próxima fecha.
- **Proyección**: fecha estimada de término con la cuota actual y total de intereses estimado (amortización francesa cuando hay tasa).
- Simulación: "¿y si abono $X extra al mes?" → nueva fecha de término y ahorro de intereses.

**Me deben**: mismo módulo con `direction = owed_to_me`; los cobros generan ingresos.

## Recurrentes (fase 3)
- Ingresos y gastos fijos con frecuencia: semanal, cada 2 semanas, quincenal (15 y fin de mes), mensual o anual.
- Modo `remind`: avisa el día anterior/del vencimiento y ofrece registrarlo con un toque.
- Modo `auto`: el job diario crea el movimiento en su fecha y notifica.
- **Puede llegar antes** (ingresos): el salario del 15 que cae el 13. Desde N días antes el inicio pregunta **¿Ya te llegó?**; al confirmarlo se registra con la fecha real y la regla pasa a su siguiente fecha programada. Avisos al abrir la ventana, el mismo día y un día después si sigue sin confirmar. En automático, si no se confirma antes, se registra solo en su fecha.
- Al registrar una ocurrencia se puede cambiar monto y fecha ("Llegó el").

## Presupuestos (fase 3)
- Límite mensual por categoría de gasto.
- Barra de progreso por categoría con color según avance (verde → ámbar → rojo).
- Alertas push al cruzar cada umbral (por defecto 80 % y 100 %), una sola vez por mes y umbral.

## Reportes (fase 4)
- Gasto por categoría (dona) y evolución mensual de ingresos vs gastos (barras).
- Tendencia de deuda total en el tiempo.
- Exportar movimientos a CSV por rango de fechas.

## Ajustes
- Moneda base y formato.
- Notificaciones: activar en este dispositivo, tipos de alerta, hora del resumen, días de anticipación para vencimientos.
- Dispositivos registrados (ver y revocar).
- Gmail (fase 5): conectar/desconectar cuenta y gestionar reglas de remitentes.
- Tema claro/oscuro/sistema.
- Cerrar sesión (y "cerrar sesión en todos los dispositivos").
