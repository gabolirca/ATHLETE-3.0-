import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, View } from 'react-native';
import Svg, { Circle, Defs, G, LinearGradient, Polygon, Rect, Stop } from 'react-native-svg';
import { colors } from '@/theme/colors';

/** Colores de la racha: naranja "energía", distinto del azul de la marca para que la racha se note. */
export const STREAK_WARM = '#FF7A1A';
export const STREAK_HOT = '#FFC23D';

/** Metas de la racha: el anillo se llena hacia la siguiente. */
const MILESTONES = [3, 7, 14, 30, 60, 100, 180, 365];
export function nextMilestone(days: number): { target: number; prev: number; progress: number } {
  const target = MILESTONES.find((m) => m > days) ?? Math.ceil((days + 1) / 100) * 100;
  const prev = [...MILESTONES].reverse().find((m) => m <= days) ?? 0;
  return { target, prev, progress: Math.min(1, Math.max(0, (days - prev) / (target - prev))) };
}

function useReduceMotion(): boolean | null {
  const [reduce, setReduce] = useState<boolean | null>(null);
  useEffect(() => {
    let alive = true;
    AccessibilityInfo.isReduceMotionEnabled().then((r) => { if (alive) setReduce(r); }).catch(() => { if (alive) setReduce(true); });
    return () => { alive = false; };
  }, []);
  return reduce;
}

/** La mancuerna hexagonal (viewBox 64×64), de lado. `uid` evita choques de ids de degradado entre varias en pantalla. */
export function HexDumbbell({ lit, uid }: { lit: boolean; uid: string }) {
  const off = colors.secondary;
  return <>
    <Defs>
      <LinearGradient id={`hp${uid}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FFB13D"/><Stop offset="1" stopColor="#FF5E00"/></LinearGradient>
      <LinearGradient id={`hb${uid}`} x1="0" y1="0" x2="0" y2="1"><Stop offset="0" stopColor="#FFE3B0"/><Stop offset="1" stopColor="#C9671A"/></LinearGradient>
    </Defs>
    <G opacity={lit ? 1 : 0.55}>
      <Rect x="18" y="29.5" width="28" height="5" rx="2.5" fill={lit ? `url(#hb${uid})` : off}/>
      <G fill={lit ? `url(#hp${uid})` : off}>
        <Polygon points="6,32 9.5,20 17.5,20 21,32 17.5,44 9.5,44"/>
        <Polygon points="43,32 46.5,20 54.5,20 58,32 54.5,44 46.5,44"/>
      </G>
      {lit ? <G fill="white" opacity={0.35}>
        <Polygon points="9.5,20 17.5,20 15.5,26 11.5,26"/>
        <Polygon points="46.5,20 54.5,20 52.5,26 48.5,26"/>
      </G> : null}
    </G>
  </>;
}

type Props = { lit: boolean; size?: number };

/**
 * A · La mancuerna hexagonal, para el chip de Inicio y lugares chicos.
 * Con racha: naranja; entra con un impulso y luego "levanta" suave, como una repetición. Sin racha: gris y quieta.
 */
export function DumbbellStreak({ lit, size = 56 }: Props) {
  const reduce = useReduceMotion();
  const lift = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduce === null) return;
    if (!lit || reduce) { lift.setValue(0); pop.setValue(1); return; }
    pop.setValue(0.6);
    const run = Animated.sequence([
      Animated.spring(pop, { toValue: 1, friction: 4, tension: 120, useNativeDriver: true }),
      Animated.loop(Animated.sequence([
        Animated.timing(lift, { toValue: 1, duration: 700, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.timing(lift, { toValue: 0, duration: 900, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        Animated.delay(900),
      ])),
    ]);
    run.start();
    return () => run.stop();
  }, [lit, reduce, lift, pop]);
  const rotate = lift.interpolate({ inputRange: [0, 1], outputRange: ['-28deg', '-10deg'] });
  const translateY = lift.interpolate({ inputRange: [0, 1], outputRange: [0, -size * 0.06] });
  return <View testID={lit ? 'streak-dumbbell-lit' : 'streak-dumbbell-off'} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Animated.View style={{ transform: [{ translateY }, { rotate }, { scale: pop }] }}>
      <Svg width={size} height={size} viewBox="0 0 64 64"><HexDumbbell lit={lit} uid={`a${size}`}/></Svg>
    </Animated.View>
  </View>;
}

const AnimatedCircle = Animated.createAnimatedComponent(Circle);

/**
 * C · Insignia de racha: la mancuerna dentro de un anillo que se llena hacia la siguiente meta (3, 7, 14, 30… días).
 * Al aparecer, el anillo se llena desde cero y la mancuerna entra con un impulso. Para la tarjeta de racha y la celebración.
 */
export function StreakBadge({ days, size = 64 }: { days: number; size?: number }) {
  const reduce = useReduceMotion();
  const lit = days > 0;
  const { progress } = nextMilestone(days);
  const r = 27; const c = 2 * Math.PI * r;
  const fill = useRef(new Animated.Value(0)).current;
  const pop = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (reduce === null) return;
    if (reduce) { fill.setValue(progress); pop.setValue(1); return; }
    fill.setValue(0); pop.setValue(lit ? 0.5 : 1);
    const run = Animated.parallel([
      Animated.timing(fill, { toValue: progress, duration: 1100, delay: 150, easing: Easing.out(Easing.cubic), useNativeDriver: false }),
      Animated.spring(pop, { toValue: 1, friction: 4, tension: 110, useNativeDriver: true }),
    ]);
    run.start();
    return () => run.stop();
  }, [progress, lit, reduce, fill, pop]);
  const dashOffset = fill.interpolate({ inputRange: [0, 1], outputRange: [c, 0] });
  const inner = size * 0.62;
  return <View testID={lit ? 'streak-badge-lit' : 'streak-badge-off'} style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}
    accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
    <Svg width={size} height={size} viewBox="0 0 64 64" style={{ position: 'absolute' }}>
      <Defs><LinearGradient id={`rg${size}`} x1="0" y1="1" x2="1" y2="0"><Stop offset="0" stopColor="#FF6A00"/><Stop offset="1" stopColor={STREAK_HOT}/></LinearGradient></Defs>
      {lit ? <Circle cx="32" cy="32" r={r} fill={STREAK_WARM} opacity={0.12}/> : null}
      <Circle cx="32" cy="32" r={r} fill="none" stroke={colors.surfaceRaised} strokeWidth={4}/>
      {lit ? <AnimatedCircle cx="32" cy="32" r={r} fill="none" stroke={`url(#rg${size})`} strokeWidth={4} strokeLinecap="round"
        strokeDasharray={`${c} ${c}`} strokeDashoffset={dashOffset} transform="rotate(-90 32 32)"/> : null}
    </Svg>
    <Animated.View style={{ transform: [{ rotate: '-28deg' }, { scale: pop }] }}>
      <Svg width={inner} height={inner} viewBox="0 0 64 64"><HexDumbbell lit={lit} uid={`c${size}`}/></Svg>
    </Animated.View>
  </View>;
}
