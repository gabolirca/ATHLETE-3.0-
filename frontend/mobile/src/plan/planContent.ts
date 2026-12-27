import type { Ionicons } from '@expo/vector-icons';
import type { GodId } from '@athlete/domain';
import type { FigureColor } from '@/greek/figure';
import { FREE_LIMITS, PRO_MEALS_PER_DAY, type PlanTier } from './fullVersion';

type Icon = React.ComponentProps<typeof Ionicons>['name'];
type PlanContent = { name: string; god: GodId; color: FigureColor; line: string; items: ReadonlyArray<{ icon: Icon; text: string }> };

/** Qué dice cada plan en "Tu plan". Los límites salen de fullVersion.ts. */
export const PLAN_CONTENT: Record<PlanTier, PlanContent> = {
  free: { name: 'Gratis', god: 'hermes', color: 'marble', line: 'Empieza a entrenar hoy', items: [
    { icon: 'barbell-outline', text: `${FREE_LIMITS.routines} rutinas propias con ejercicios básicos` },
    { icon: 'flame-outline', text: 'Racha, niveles y récords' },
    { icon: 'body-outline', text: 'Tu forma griega y duelo' },
    { icon: 'time-outline', text: `Historial de ${FREE_LIMITS.historyDays} días` },
  ] },
  pro: { name: 'Pro', god: 'apolo', color: 'blue', line: 'Entrena sin límites', items: [
    { icon: 'barbell-outline', text: 'Todos los ejercicios y rutinas sin límite' },
    { icon: 'flash-outline', text: 'Todos los programas híbridos' },
    { icon: 'stats-chart-outline', text: 'Tu historial completo' },
    { icon: 'restaurant-outline', text: `Registro de ${PRO_MEALS_PER_DAY} comidas al día` },
  ] },
  olimpico: { name: 'Olímpico', god: 'poseidon', color: 'gold', line: 'Entrenamiento y nutrición completos', items: [
    { icon: 'checkmark-done-outline', text: 'Todo lo de Pro' },
    { icon: 'camera-outline', text: 'Foto de tu comida con IA' },
    { icon: 'nutrition-outline', text: 'Plan de comida hecho con tus datos' },
    { icon: 'document-text-outline', text: 'Carga el plan de tu nutriólogo' },
    { icon: 'infinite-outline', text: 'Registro de comidas sin límite' },
  ] },
};
export const TIERS = ['free', 'pro', 'olimpico'] as const;

/** Tabla para comparar: gratis, Pro, Olímpico. true/false = lo trae o no. */
export const COMPARE: ReadonlyArray<{ label: string; values: readonly [string | boolean, string | boolean, string | boolean] }> = [
  { label: 'Rutinas propias', values: [String(FREE_LIMITS.routines), 'Sin límite', 'Sin límite'] },
  { label: 'Ejercicios', values: ['Básicos', 'Todos', 'Todos'] },
  { label: 'Programas híbridos', values: ['1', 'Todos', 'Todos'] },
  { label: 'Historial', values: [`${FREE_LIMITS.historyDays} días`, 'Completo', 'Completo'] },
  { label: 'Comidas al día', values: [false, String(PRO_MEALS_PER_DAY), 'Sin límite'] },
  { label: 'Plan de comida', values: [false, false, true] },
  { label: 'Foto de comida con IA', values: [false, false, true] },
];

/** Ahorro de pagar el año contra 12 meses, en %. Menos de 5 % no se presume. */
export function yearlySaving(month?: number, year?: number): number | null {
  if (!month || !year) return null;
  const pct = Math.round((1 - year / (month * 12)) * 100);
  return pct >= 5 ? pct : null;
}
