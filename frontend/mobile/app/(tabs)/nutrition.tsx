import { NutritionScreen } from '../nutrition/index';
import { NutritionGate } from '@/plan/NutritionGate';

/** Pestaña Nutrición: la misma pantalla que /nutrition, con el logo arriba en lugar de «Regresar». */
export default function NutritionTab() { return <NutritionGate asTab><NutritionScreen asTab/></NutritionGate>; }
