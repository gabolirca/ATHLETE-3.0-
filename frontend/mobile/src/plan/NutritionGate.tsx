import type { ReactNode } from 'react';
import { NutritionProCards } from '@/appointments/NutritionPro';
import { BrandHeader } from '@/brand/BrandHeader';
import { Screen } from '@/components/Screen';
import { Title } from '@/components/Typography';
import { LockedSection } from './Locked';
import { useFullVersion } from './fullVersion';

/** Nutrición viene en Pro y Olímpico: en el plan gratuito, la pestaña explica qué trae cada uno. El PDF que te subió tu nutriólogo es tuyo: se ve siempre. */
export function NutritionGate({ asTab = false, children }: { asTab?: boolean; children: ReactNode }) {
  const plan = useFullVersion();
  if (plan.full || plan.loading) return <>{children}</>;
  return <Screen>
    {asTab ? <BrandHeader/> : null}
    <Title>Nutrición</Title>
    {plan.signedIn ? <NutritionProCards/> : null}
    <LockedSection title="Lleva tu nutrición con Pro u Olímpico"
      detail="Pro: registra hasta 3 comidas al día y ve tus macros. Olímpico: sin límite, con plan de comida y foto con IA."/>
  </Screen>;
}

/** Pantallas que solo trae Olímpico (foto con IA, plan calculado y cargar tu plan), aunque se llegue por otro camino. */
export function OlimpicoGate({ title, children }: { title: string; children: ReactNode }) {
  const plan = useFullVersion();
  if (plan.olimpico) return <>{children}</>;
  return <Screen><Title>{title}</Title><LockedSection title={`${title}, en Olímpico`} detail="Olímpico trae plan de comida, registro sin límite y foto de comida con IA."/></Screen>;
}
