import type { ReactNode } from 'react';
import { NutritionProCards } from '@/appointments/NutritionPro';
import { BrandHeader } from '@/brand/BrandHeader';
import { Screen } from '@/components/Screen';
import { Title } from '@/components/Typography';
import { LockedSection } from './Locked';
import { useFullVersion } from './fullVersion';

/** Nutrición es de la versión completa: en la gratis, la pestaña explica qué trae y lleva a la versión completa. El PDF que te subió tu nutriólogo es tuyo: se ve siempre. */
export function NutritionGate({ asTab = false, children }: { asTab?: boolean; children: ReactNode }) {
  const plan = useFullVersion();
  if (plan.full || plan.loading) return <>{children}</>;
  return <Screen>
    {asTab ? <BrandHeader/> : null}
    <Title>Nutrición</Title>
    {plan.signedIn ? <NutritionProCards/> : null}
    <LockedSection title="Tu nutrición, en la versión completa"
      detail="Plan que calcula la app con tus datos, cargar el plan de tu nutriólogo, comida por foto con IA y tus macros del día."/>
  </Screen>;
}
