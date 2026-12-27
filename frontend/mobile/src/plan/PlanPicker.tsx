import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Svg, { Circle, Defs, RadialGradient, Stop } from 'react-native-svg';
import { FIGURE_RATIO } from '@/greek/figure';
import { PLAN_CONTENT, TIERS } from '@/plan/planContent';
import type { PlanTier } from '@/plan/fullVersion';
import { colors, themed } from '@/theme/colors';
import { displayBold } from '@/theme/fonts';

/** Imágenes ya hechas (Hermes, Apolo y Poseidón con el color de su plan): salen al instante en cualquier teléfono. */
const FIGURES: Record<PlanTier, number> = {
  free: require('../../assets/greek/plan-gratis.png') as number,
  pro: require('../../assets/greek/plan-pro.png') as number,
  olimpico: require('../../assets/greek/plan-olimpico.png') as number,
};
const TALL = 176, SMALL = 146, GLOW = 200;

/** Los tres planes con su dios, siempre a la vista: el elegido crece y se ilumina. `mine` marca el plan que ya tienes. */
export function PlanPicker({ value, mine, tone, onChange }: { value: PlanTier; mine: PlanTier | null; tone: (t: PlanTier) => string; onChange: (t: PlanTier) => void }) {
  return <View style={s.row}>
    {TIERS.map((t) => {
      const on = t === value, h = on ? TALL : SMALL, name = PLAN_CONTENT[t].name;
      return <Pressable key={t} accessibilityRole="button" accessibilityLabel={`Ver plan ${name}${mine === t ? ', tu plan' : ''}`} accessibilityState={{ selected: on }} onPress={() => onChange(t)} style={[s.col, on && s.front]}>
        <View style={s.stage}>
          {on ? <View pointerEvents="none" style={s.glow}><Svg width={GLOW} height={GLOW}><Defs><RadialGradient id="g" cx="50%" cy="50%" r="50%"><Stop offset="0" stopColor={tone(t)} stopOpacity={0.4}/><Stop offset="1" stopColor={tone(t)} stopOpacity={0}/></RadialGradient></Defs><Circle cx={GLOW / 2} cy={GLOW / 2} r={GLOW / 2} fill="url(#g)"/></Svg></View> : null}
          <Image source={FIGURES[t]} accessibilityIgnoresInvertColors resizeMode="contain" style={{ width: h * FIGURE_RATIO, height: h, opacity: on ? 1 : 0.5 }}/>
        </View>
        <View style={[s.base, { backgroundColor: on ? tone(t) : colors.border }]}/>
        <Text style={[s.name, { color: on ? (t === 'free' ? colors.text : tone(t)) : colors.secondary }]}>{name}</Text>
        <Text style={s.mine}>{mine === t ? 'Tu plan' : ' '}</Text>
      </Pressable>;
    })}
  </View>;
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', gap: 6 },
  col: { flex: 1, alignItems: 'center' }, front: { zIndex: 1 },
  stage: { height: TALL + 4, alignItems: 'center', justifyContent: 'flex-end' },
  glow: { position: 'absolute', width: GLOW, height: GLOW, top: -8, alignSelf: 'center' },
  base: { alignSelf: 'stretch', height: 4, borderRadius: 2, marginHorizontal: 8, marginBottom: 7 },
  name: { fontSize: 21, lineHeight: 24, ...displayBold },
  mine: { color: colors.secondary, fontSize: 12, lineHeight: 16, fontWeight: '700' },
}));
