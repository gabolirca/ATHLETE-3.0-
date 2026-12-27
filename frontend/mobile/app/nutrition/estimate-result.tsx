import { useMemo, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ACTIVITY_FACTORS, estimateNutritionPlan, exampleDay, validateNutritionPlanInput, type ActivityLevel, type BiologicalSex, type NutritionGoal } from '@athlete/domain';
import { ActionButton } from '@/components/ActionButton';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { Eyebrow, Title } from '@/components/Typography';
import { SourcesLink } from '@/legal/SourcesLink';
import { localDateOfDevice } from '@/lib/localDate';
import { formatAmount } from '@/nutrition/mealForm';
import { useNutrition } from '@/nutrition/mobileNutrition';
import { OlimpicoGate } from '@/plan/NutritionGate';
import { colors, themed } from '@/theme/colors';
import { display, displayBold } from '@/theme/fonts';

const GOAL_TEXT: Record<NutritionGoal, string> = { lose: 'Para bajar grasa', maintain: 'Para mantenerte', gain: 'Para ganar músculo' };
const CARE = [
  'Es un cálculo automático con fórmulas generales. No es un plan de un nutriólogo ni un consejo médico.',
  'Te recomendamos revisarlo con tu médico o nutriólogo antes de cambiar tu alimentación.',
  'No lo uses si estás embarazada o lactando, si tienes una enfermedad o un trastorno de la conducta alimentaria, o si tomas medicamentos que afecten tu alimentación.',
  'El ejemplo no toma en cuenta alergias, intolerancias ni lo que no comes. Cambia esos alimentos.',
];

/** Resultado del cálculo en su propia pantalla: cuánto es, cómo se vería un día y qué cuidados tener. */
export default function EstimateResultScreen() { return <OlimpicoGate title="Plan de comida"><EstimateResultContent/></OlimpicoGate>; }

function EstimateResultContent() {
  const router = useRouter();
  const nutrition = useNutrition();
  const p = useLocalSearchParams<{ sex?: string; age?: string; height?: string; weight?: string; activity?: string; goal?: string }>();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const back = () => (router.canGoBack() ? router.back() : router.replace('/nutrition/estimate' as never));

  const plan = useMemo(() => {
    const body = { ageYears: Number(p.age), heightCm: Number(p.height), weightKg: Number(p.weight) };
    if (validateNutritionPlanInput(body).length || (p.sex !== 'male' && p.sex !== 'female') || !p.activity || !(p.activity in ACTIVITY_FACTORS) || !p.goal || !(p.goal in GOAL_TEXT)) return null;
    return estimateNutritionPlan({ ...body, sex: p.sex as BiologicalSex, activity: p.activity as ActivityLevel, goal: p.goal as NutritionGoal });
  }, [p.sex, p.age, p.height, p.weight, p.activity, p.goal]);
  const day = useMemo(() => (plan ? exampleDay({ kcal: plan.energyKcal, proteinG: plan.proteinG, carbsG: plan.carbsG, fatG: plan.fatG }) : null), [plan]);

  if (!plan) return <Screen><Title>Tu dieta estimada</Title>
    <EmptyState icon="calculator-outline" title="Faltan tus datos" detail="Vuelve a llenar el formulario para calcularla."/>
    <ActionButton onPress={back}>Llenar mis datos</ActionButton></Screen>;

  async function useAsTarget() {
    if (!nutrition || !plan || saving) return;
    setSaving(true); setError('');
    try {
      await nutrition.setTarget({ effectiveFrom: localDateOfDevice(new Date()), energyKcal: plan.energyKcal, proteinG: plan.proteinG, carbsG: plan.carbsG, fatG: plan.fatG, source: 'estimated' });
      router.dismissTo('/nutrition');
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo guardar la meta.'); }
    finally { setSaving(false); }
  }

  return <Screen>
    <Pressable accessibilityRole="button" accessibilityLabel="Regresar" hitSlop={12} onPress={back}><Text style={s.back}>‹ Regresar</Text></Pressable>
    <View><Eyebrow>ES UNA ESTIMACIÓN</Eyebrow><Title>Tu dieta estimada</Title></View>

    <Card accent={colors.blue}>
      <Text style={s.goal}>{GOAL_TEXT[p.goal as NutritionGoal]}, más o menos:</Text>
      <View style={s.kcalRow}><Text style={s.kcal}>{formatAmount(plan.energyKcal)}</Text><Text style={s.unit}>kcal al día</Text></View>
      <View style={s.row}>
        <Macro label="Proteína" value={plan.proteinG} color={colors.blue}/><Macro label="Carbohidratos" value={plan.carbsG} color={colors.amber}/><Macro label="Grasa" value={plan.fatG} color={colors.purple}/>
      </View>
      <Text style={s.body}>Tu cuerpo gasta cerca de {formatAmount(plan.tdeeKcal)} kcal al día con tu actividad{p.goal === 'maintain' ? '.' : p.goal === 'lose' ? '; por eso la meta queda abajo de eso.' : '; por eso la meta queda arriba de eso.'}</Text>
      {plan.flooredToMinimum ? <Text style={s.warn}>La subimos al mínimo recomendado sin supervisión. Para comer menos que esto, hazlo con un nutriólogo.</Text> : null}
      <SourcesLink/>
    </Card>

    {day ? <Card>
      <Eyebrow>EJEMPLO</Eyebrow>
      <Text style={s.h2}>Así podría verse un día</Text>
      <Text style={s.body}>Es para darte una idea de las cantidades, no un menú que debas seguir.</Text>
      {day.meals.map((m) => <View key={m.label} style={s.meal}>
        <Text style={s.mealName}>{m.label}</Text>
        {m.foods.map((f) => <View key={f} style={s.food}><Text style={s.dot}>•</Text><Text style={s.foodText}>{f}</Text></View>)}
      </View>)}
      <Text style={s.small}>Suma cerca de {formatAmount(day.totals.kcal)} kcal: {Math.round(day.totals.proteinG)} g de proteína, {Math.round(day.totals.carbsG)} g de carbohidratos y {Math.round(day.totals.fatG)} g de grasa. Las cantidades son aproximadas, con raciones del Sistema Mexicano de Alimentos Equivalentes.</Text>
    </Card> : <Card><Text style={s.h2}>Un día de ejemplo</Text><Text style={s.body}>Con una meta así, lo mejor es que un nutriólogo te arme el menú. Por eso no te mostramos un ejemplo.</Text></Card>}

    <Card accent={colors.amber}>
      <View style={s.careHead}><Ionicons name="medkit-outline" size={22} color={colors.amber}/><Text style={s.h2}>Antes de usarla</Text></View>
      {CARE.map((t) => <View key={t} style={s.food}><Text style={s.dot}>•</Text><Text style={s.foodText}>{t}</Text></View>)}
    </Card>

    {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    <ActionButton onPress={() => void useAsTarget()} loading={saving}>Usar como mi meta</ActionButton>
    <Text style={s.foot}>Se guardan las calorías y los macros para comparar lo que registres. El día de ejemplo no se guarda.</Text>
    <ActionButton secondary onPress={back}>Cambiar mis datos</ActionButton>
  </Screen>;
}

function Macro({ label, value, color }: { label: string; value: number; color: string }) {
  return <View style={[s.macro, { borderTopColor: color }]}><Text style={s.macroValue}>{value} g</Text><Text style={s.macroLabel}>{label}</Text></View>;
}

const s = themed(() => StyleSheet.create({
  back: { color: colors.accentText, fontSize: 15, fontWeight: '700' },
  goal: { color: colors.text, fontSize: 16, fontWeight: '700' },
  kcalRow: { flexDirection: 'row', alignItems: 'baseline', gap: 8 },
  kcal: { color: colors.text, fontSize: 60, lineHeight: 64, ...display },
  unit: { color: colors.secondary, fontSize: 18, fontWeight: '700' },
  row: { flexDirection: 'row', gap: 8 },
  macro: { flex: 1, backgroundColor: colors.surfaceRaised, borderRadius: 12, borderTopWidth: 3, padding: 10, gap: 2 },
  macroValue: { color: colors.text, fontSize: 24, lineHeight: 27, ...displayBold, textTransform: 'none' },
  macroLabel: { color: colors.secondary, fontSize: 12 },
  h2: { color: colors.text, fontSize: 22, lineHeight: 26, ...displayBold },
  body: { color: colors.secondary, fontSize: 14, lineHeight: 20 },
  small: { color: colors.secondary, fontSize: 12, lineHeight: 17 },
  meal: { gap: 4, paddingTop: 12, borderTopWidth: 1, borderTopColor: colors.border },
  mealName: { color: colors.text, fontSize: 16, fontWeight: '800' },
  food: { flexDirection: 'row', gap: 8 }, dot: { color: colors.secondary, fontSize: 15, lineHeight: 21 },
  foodText: { flex: 1, color: colors.text, fontSize: 15, lineHeight: 21 },
  careHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  warn: { color: colors.amber, fontSize: 13, lineHeight: 18 },
  error: { color: colors.red, fontSize: 13 },
  foot: { color: colors.secondary, fontSize: 12, lineHeight: 17, textAlign: 'center' },
}));
