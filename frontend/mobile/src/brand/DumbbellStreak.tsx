import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, View } from 'react-native';
import Svg, { Defs, G, LinearGradient, Rect, Stop } from 'react-native-svg';
import { colors } from '@/theme/colors';

/** Colores de la racha: naranja "energía", distinto del azul de la marca para que la racha se note. */
export const STREAK_WARM = '#FF7A1A';
export const STREAK_HOT = '#FFC23D';

type Props = { lit: boolean; size?: number };

/**
 * Ícono de la racha: una mancuerna propia de ATHLETE (no el logo).
 * - Sin racha: gris, quieta.
 * - Con racha: naranja; entra con un impulso y luego "levanta" suave, como una repetición de curl.
 * Respeta "Reducir movimiento": ahí solo cambia de color.
 */
export function DumbbellStreak({ lit, size = 56 }: Props) {
  const [reduce, setReduce] = useState<boolean | null>(null);
  const lift = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  const glow = useRef(new Animated.Value(lit ? 0.16 : 0)).current;

  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((r) => { if (alive) setReduce(r); }).catch(() => { if (alive) setReduce(true); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (reduce === null) return;
    if (!lit || reduce) { lift.setValue(0); pop.setValue(1); glow.setValue(lit ? 0.16 : 0); return; }
    pop.setValue(0.6); glow.setValue(0);
    const ignite = Animated.parallel([
      Animated.spring(pop, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }),
      Animated.timing(glow, { toValue: 0.18, duration: 420, useNativeDriver: true }),
    ]);
    const reps = Animated.loop(Animated.sequence([
      Animated.timing(lift, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.timing(lift, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
      Animated.delay(900),
    ]));
    const run = Animated.sequence([ignite, reps]);
    run.start();
    return () => run.stop();
  }, [lit, reduce, lift, pop, glow]);

  const rotate = lift.interpolate({ inputRange: [0, 1], outputRange: ['-24deg', '-6deg'] });
  const translateY = lift.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.06] });
  const off = colors.secondary;
  return <View testID={lit ? 'streak-dumbbell-lit' : 'streak-dumbbell-off'} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    {lit ? <Animated.View style={[st.glow, { width: size * 0.9, height: size * 0.9, borderRadius: size, opacity: glow }]}/> : null}
    <Animated.View style={{ transform: [{ translateY }, { rotate }, { scale: pop }] }}>
      <Svg width={size} height={size} viewBox="0 0 64 64">
        <Defs>
          <LinearGradient id="db" x1="0" y1="1" x2="1" y2="0"><Stop offset="0" stopColor={STREAK_WARM}/><Stop offset="1" stopColor={STREAK_HOT}/></LinearGradient>
        </Defs>
        <G fill={lit ? 'url(#db)' : off} opacity={lit ? 1 : 0.55}>
          {/* barra */}
          <Rect x="14" y="29" width="36" height="6" rx="3"/>
          {/* discos izquierdos: grande y chico */}
          <Rect x="9" y="17" width="8" height="30" rx="3.5"/>
          <Rect x="3" y="22" width="6" height="20" rx="3"/>
          {/* discos derechos */}
          <Rect x="47" y="17" width="8" height="30" rx="3.5"/>
          <Rect x="55" y="22" width="6" height="20" rx="3"/>
        </G>
        {lit ? <Rect x="11" y="20" width="2.4" height="12" rx="1.2" fill="white" opacity={0.55}/> : null}
      </Svg>
    </Animated.View>
  </View>;
}

const st = StyleSheet.create({ glow: { position: 'absolute', backgroundColor: STREAK_WARM } });
