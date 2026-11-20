/**
 * Pruebas de las librerías puras: fechas contables y matemática de deudas.
 */
import { describe, expect, it } from 'vitest';
import { diasEntre, esFechaValida, rangoMes, sumarMeses, ultimosMeses } from '../src/lib/dates.js';
import { fechaDeCuota, proyectarPago } from '../src/lib/debt-math.js';

describe('fechas', () => {
  it('valida fechas reales', () => {
    expect(esFechaValida('2026-02-28')).toBe(true);
    expect(esFechaValida('2026-02-30')).toBe(false);
    expect(esFechaValida('2026-2-1')).toBe(false);
  });

  it('suma meses respetando el fin de mes', () => {
    expect(sumarMeses('2026-01-31', 1)).toBe('2026-02-28');
    expect(sumarMeses('2028-01-31', 1)).toBe('2028-02-29');
    expect(sumarMeses('2026-11-15', 2, 31)).toBe('2027-01-31');
    expect(sumarMeses('2026-03-10', -3)).toBe('2025-12-10');
  });

  it('calcula rangos y diferencias', () => {
    expect(rangoMes('2026-02')).toEqual({ desde: '2026-02-01', hasta: '2026-02-28' });
    expect(diasEntre('2026-11-20', '2026-11-22')).toBe(2);
    expect(ultimosMeses(3, '2026-01')).toEqual(['2025-11', '2025-12', '2026-01']);
  });
});

describe('calendario de cuotas', () => {
  const mensual = { originalStartDate: '2025-05-10', frequency: 'monthly' as const, dueDay: 22 };

  it('la primera cuota mensual es el primer día de pago posterior al inicio', () => {
    expect(fechaDeCuota(mensual, 1)).toBe('2025-05-22');
    expect(fechaDeCuota(mensual, 19)).toBe('2026-11-22');
    expect(fechaDeCuota({ ...mensual, dueDay: 5 }, 1)).toBe('2025-06-05');
  });

  it('ajusta el día de pago a meses cortos', () => {
    expect(fechaDeCuota({ originalStartDate: '2026-01-01', frequency: 'monthly', dueDay: 31 }, 2)).toBe('2026-02-28');
  });

  it('calcula cuotas semanales y quincenales; el pago único no tiene calendario', () => {
    expect(fechaDeCuota({ originalStartDate: '2026-11-01', frequency: 'weekly', dueDay: null }, 2)).toBe('2026-11-15');
    expect(fechaDeCuota({ originalStartDate: '2026-11-01', frequency: 'biweekly', dueDay: null }, 1)).toBe(
      '2026-11-15',
    );
    expect(fechaDeCuota({ originalStartDate: '2026-11-01', frequency: 'single', dueDay: null }, 1)).toBeNull();
  });
});

describe('proyección de pago', () => {
  it('sin interés: cuotas = saldo / cuota redondeado hacia arriba', () => {
    const p = proyectarPago({
      saldoCentavos: 100_000,
      cuotaCentavos: 30_000,
      tasaAnualBp: null,
      frecuencia: 'monthly',
    });
    expect(p).toEqual({ cuotasRestantes: 4, interesTotalCentavos: 0, pagable: true });
  });

  it('con interés: más cuotas e interés acumulado; el abono extra lo reduce', () => {
    const base = { saldoCentavos: 555_000, cuotaCentavos: 18_500, tasaAnualBp: 1250, frecuencia: 'monthly' as const };
    const normal = proyectarPago(base);
    const conExtra = proyectarPago({ ...base, extraCentavos: 5_000 });
    expect(normal.cuotasRestantes).toBeGreaterThan(30);
    expect(normal.interesTotalCentavos).toBeGreaterThan(0);
    expect(conExtra.cuotasRestantes).toBeLessThan(normal.cuotasRestantes ?? 0);
    expect(conExtra.interesTotalCentavos).toBeLessThan(normal.interesTotalCentavos);
  });

  it('detecta cuando la cuota no cubre el interés', () => {
    const p = proyectarPago({
      saldoCentavos: 1_000_000,
      cuotaCentavos: 1_000,
      tasaAnualBp: 3600,
      frecuencia: 'monthly',
    });
    expect(p.pagable).toBe(false);
  });
});
