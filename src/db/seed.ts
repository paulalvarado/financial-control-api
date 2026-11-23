/**
 * Datos iniciales: categorías por defecto y ajustes. Se ejecuta con npm run db:seed.
 */
import { AJUSTES_POR_DEFECTO } from '../modules/settings/settings.service.js';
import type { Db } from './client.js';
import { categories, type NewCategory, settings } from './schema/index.js';

/** Los iconos son nombres de lucide-react; la app los resuelve. */
const CATEGORIAS: NewCategory[] = [
  // Gastos
  { kind: 'expense', name: 'Comida', icon: 'utensils', color: '#FB923C' },
  { kind: 'expense', name: 'Supermercado', icon: 'shopping-cart', color: '#F97316' },
  { kind: 'expense', name: 'Transporte', icon: 'car', color: '#38BDF8' },
  { kind: 'expense', name: 'Vivienda', icon: 'house', color: '#A78BFA' },
  { kind: 'expense', name: 'Servicios', icon: 'zap', color: '#FACC15' },
  { kind: 'expense', name: 'Salud', icon: 'heart-pulse', color: '#F87171' },
  { kind: 'expense', name: 'Educación', icon: 'graduation-cap', color: '#60A5FA' },
  { kind: 'expense', name: 'Entretenimiento', icon: 'clapperboard', color: '#F472B6' },
  { kind: 'expense', name: 'Suscripciones', icon: 'repeat', color: '#C084FC' },
  { kind: 'expense', name: 'Ropa', icon: 'shirt', color: '#2DD4BF' },
  { kind: 'expense', name: 'Regalos', icon: 'gift', color: '#FB7185' },
  { kind: 'expense', name: 'Comisiones bancarias', icon: 'landmark', color: '#A8A29E' },
  { kind: 'expense', name: 'Pago de deudas', icon: 'credit-card', color: '#94A3B8', isSystem: true },
  { kind: 'expense', name: 'Otros gastos', icon: 'circle-ellipsis', color: '#9AA3B5' },
  // Ingresos
  { kind: 'income', name: 'Salario', icon: 'briefcase', color: '#A3E635' },
  { kind: 'income', name: 'Freelance', icon: 'laptop', color: '#84CC16' },
  { kind: 'income', name: 'Ventas', icon: 'store', color: '#4ADE80' },
  { kind: 'income', name: 'Reembolsos', icon: 'undo-2', color: '#34D399' },
  { kind: 'income', name: 'Cobro de deudas', icon: 'hand-coins', color: '#94A3B8', isSystem: true },
  { kind: 'income', name: 'Otros ingresos', icon: 'circle-ellipsis', color: '#9AA3B5' },
  // Sistema: los ajustes de saldo pueden ser ingreso o gasto
  { kind: 'income', name: 'Ajuste de saldo', icon: 'scale', color: '#64748B', isSystem: true },
  { kind: 'expense', name: 'Ajuste de saldo', icon: 'scale', color: '#64748B', isSystem: true },
];

/** Idempotente: se puede correr las veces que haga falta. */
export function sembrar(db: Db) {
  db.transaction((tx) => {
    tx.insert(categories).values(CATEGORIAS).onConflictDoNothing().run();
    tx.insert(settings)
      .values(Object.entries(AJUSTES_POR_DEFECTO).map(([key, value]) => ({ key, value })))
      .onConflictDoNothing()
      .run();
  });
}
