import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, Text, View, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import Svg, { Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { colors, themed } from '@/theme/colors';

/** Respeta "Reducir movimiento" del teléfono: sin animación, solo la figura quieta. */
function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(false);
  useEffect(() => {
    let alive = true;
    void AccessibilityInfo.isReduceMotionEnabled().then((v) => { if (alive) setReduced(v); }).catch(() => undefined);
    const sub = AccessibilityInfo.addEventListener('reduceMotionChanged', setReduced);
    return () => { alive = false; sub.remove(); };
  }, []);
  return reduced;
}

// ---------- Esqueleto: la forma de la pantalla en gris, con un brillo que pasa ----------
const shimmerClock = new Animated.Value(0);
let shimmerUsers = 0;
let shimmerLoop: Animated.CompositeAnimation | null = null;
/** Un solo reloj para todos los esqueletos: el brillo pasa parejo por toda la pantalla. */
function useShimmer(reduced: boolean) {
  useEffect(() => {
    if (reduced) return;
    shimmerUsers += 1;
    if (!shimmerLoop) {
      shimmerLoop = Animated.loop(Animated.timing(shimmerClock, { toValue: 1, duration: 1300, easing: Easing.inOut(Easing.quad), useNativeDriver: true }));
      shimmerLoop.start();
    }
    return () => { shimmerUsers -= 1; if (shimmerUsers === 0) { shimmerLoop?.stop(); shimmerLoop = null; shimmerClock.setValue(0); } };
  }, [reduced]);
  return shimmerClock;
}

export function Skeleton({ width = '100%', height = 14, radius = 8, style }: { width?: DimensionValue; height?: number; radius?: number; style?: StyleProp<ViewStyle> }) {
  const reduced = useReducedMotion();
  const t = useShimmer(reduced);
  const [w, setW] = useState(0);
  const translateX = t.interpolate({ inputRange: [0, 1], outputRange: [-w, w] });
  return <View onLayout={(e) => setW(e.nativeEvent.layout.width)} style={[{ width, height, borderRadius: radius, backgroundColor: colors.surfaceRaised, overflow: 'hidden' }, style]}>
    {!reduced && w ? <Animated.View style={[s.shine, { width: w * 0.6, transform: [{ translateX }] }]}/> : null}
  </View>;
}

/** Tarjeta de esqueleto: título y unas líneas. */
export function SkeletonCard({ lines = 2, tall = false }: { lines?: number; tall?: boolean }) {
  return <View style={s.card}>
    <Skeleton width="45%" height={16}/>
    {tall ? <Skeleton height={96} radius={12}/> : null}
    {Array.from({ length: lines }, (_, i) => <Skeleton key={i} width={i === lines - 1 ? '70%' : '100%'} height={12}/>)}
  </View>;
}

/** Pantalla cargando: encabezado y tarjetas en gris (en lugar del circulito girando). */
export function ScreenSkeleton({ cards = 3, label = 'Cargando' }: { cards?: number; label?: string }) {
  return <View accessibilityRole="progressbar" accessibilityLabel={label} style={s.screen}>
    <Skeleton width="35%" height={12}/>
    <Skeleton width="65%" height={28} radius={10}/>
    {Array.from({ length: cards }, (_, i) => <SkeletonCard key={i} lines={i === 0 ? 3 : 2} tall={i === 0}/>)}
  </View>;
}

/** Filas de lista (chat, socios, ejercicios). */
export function SkeletonRows({ rows = 6, avatar = true }: { rows?: number; avatar?: boolean }) {
  return <View accessibilityRole="progressbar" accessibilityLabel="Cargando" style={{ gap: 14 }}>
    {Array.from({ length: rows }, (_, i) => <View key={i} style={s.row}>
      {avatar ? <Skeleton width={40} height={40} radius={20}/> : null}
      <View style={{ flex: 1, gap: 8 }}><Skeleton width={i % 2 ? '55%' : '70%'} height={13}/><Skeleton width="40%" height={11}/></View>
    </View>)}
  </View>;
}

// ---------- Anillo: una línea fina que da la vuelta (botones y esperas cortas) ----------
const AnimatedSvg = Animated.createAnimatedComponent(Svg);
export function Ring({ size = 20, color = colors.blue, stroke = 2.5 }: { size?: number; color?: string; stroke?: number }) {
  const reduced = useReducedMotion();
  const spin = useRef(new Animated.Value(0)).current;
  useEffect(() => {
    if (reduced) return;
    const loop = Animated.loop(Animated.timing(spin, { toValue: 1, duration: 850, easing: Easing.linear, useNativeDriver: true }));
    loop.start(); return () => loop.stop();
  }, [spin, reduced]);
  const r = (size - stroke) / 2; const c = 2 * Math.PI * r;
  const rotate = spin.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '360deg'] });
  return <AnimatedSvg accessibilityRole="progressbar" accessibilityLabel="Cargando" width={size} height={size} style={{ transform: [{ rotate }] }}>
    <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeOpacity={0.18} strokeWidth={stroke} fill="none"/>
    <Circle cx={size / 2} cy={size / 2} r={r} stroke={color} strokeWidth={stroke} fill="none" strokeLinecap="round" strokeDasharray={`${c * 0.28} ${c}`}/>
  </AnimatedSvg>;
}

// ---------- La A de ATHLETE dibujándose (análisis de comida con IA y esperas largas) ----------
// Trazos a mano sobre el logo (viewBox 640×370): la A (pierna, punta redonda, pierna) y la curva que la cruza.
const A_PATH = 'M 22 344 L 292 44 Q 322 10 362 12 Q 396 14 414 46 L 550 292';
const SWOOSH = 'M 62 338 Q 300 168 618 96';
const A_LEN = 840; const SW_LEN = 640;
const AnimatedPath = Animated.createAnimatedComponent(Path);

export function AthleteDrawLoader({ size = 120, messages }: { size?: number; messages?: string[] }) {
  const reduced = useReducedMotion();
  const t = useRef(new Animated.Value(reduced ? 1 : 0)).current;
  const [i, setI] = useState(0);
  useEffect(() => {
    if (reduced) { t.setValue(1); return; }
    // Se dibuja la A, luego la curva, se sostiene un momento y vuelve a empezar.
    const loop = Animated.loop(Animated.sequence([
      Animated.timing(t, { toValue: 1, duration: 1500, easing: Easing.inOut(Easing.cubic), useNativeDriver: false }),
      Animated.delay(450),
      Animated.timing(t, { toValue: 2, duration: 600, easing: Easing.in(Easing.quad), useNativeDriver: false }),
    ]));
    loop.start(); return () => loop.stop();
  }, [t, reduced]);
  useEffect(() => {
    if (!messages || messages.length < 2) return;
    const id = setInterval(() => setI((n) => (n + 1) % messages.length), 2200);
    return () => clearInterval(id);
  }, [messages]);
  const aOffset = t.interpolate({ inputRange: [0, 0.7, 1, 2], outputRange: [A_LEN, 0, 0, -A_LEN] });
  const swOffset = t.interpolate({ inputRange: [0, 0.45, 1, 2], outputRange: [SW_LEN, SW_LEN, 0, -SW_LEN] });
  const h = size * (370 / 640);
  return <View style={s.draw} accessibilityRole="progressbar" accessibilityLabel={messages?.[i] ?? 'Cargando'}>
    <Svg width={size} height={h} viewBox="0 0 640 370">
      <Defs>
        <LinearGradient id="aGrad" x1="0" y1="1" x2="1" y2="0"><Stop offset="0" stopColor="#1769FF"/><Stop offset="1" stopColor="#21D4FD"/></LinearGradient>
      </Defs>
      <Path d={A_PATH} stroke={colors.surfaceRaised} strokeWidth={34} strokeLinecap="round" strokeLinejoin="round" fill="none"/>
      <Path d={SWOOSH} stroke={colors.surfaceRaised} strokeWidth={22} strokeLinecap="round" fill="none"/>
      <AnimatedPath d={A_PATH} stroke="url(#aGrad)" strokeWidth={34} strokeLinecap="round" strokeLinejoin="round" fill="none" strokeDasharray={`${A_LEN} ${A_LEN}`} strokeDashoffset={aOffset}/>
      <AnimatedPath d={SWOOSH} stroke="url(#aGrad)" strokeWidth={22} strokeLinecap="round" fill="none" strokeDasharray={`${SW_LEN} ${SW_LEN}`} strokeDashoffset={swOffset}/>
    </Svg>
    {messages?.length ? <Text style={s.drawText}>{messages[i]}</Text> : null}
  </View>;
}

const s = themed(() => StyleSheet.create({
  shine: { position: 'absolute', top: 0, bottom: 0, backgroundColor: colors.border, opacity: 0.55 },
  card: { gap: 10, padding: 16, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  screen: { gap: 14, paddingTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  draw: { alignItems: 'center', justifyContent: 'center', gap: 14, paddingVertical: 18 },
  drawText: { color: colors.secondary, fontSize: 15, fontWeight: '600', textAlign: 'center' },
}));
