import { useEffect, useRef, useState, type ComponentProps } from 'react';
import type { Tabs } from 'expo-router';
import { Animated, PanResponder, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, themed } from '@/theme/colors';

/** Las props que Expo Router le pasa a `tabBar` (sin depender directo de @react-navigation). */
export type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

export type TabItem = { name: string; title: string; icon: keyof typeof Ionicons.glyphMap; active: keyof typeof Ionicons.glyphMap };

/**
 * Barra de abajo "líquida": la pastilla se desliza a la pestaña activa y se estira con la velocidad (como una gota).
 * También puedes arrastrar el dedo sobre la barra: la pastilla te sigue y al soltar se queda en la pestaña más cercana.
 */
export function AnimatedTabBar({ state, emitter, navigateToTab, items, accent = colors.blue }: BottomTabBarProps & { items: readonly TabItem[]; accent?: string }) {
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const count = Math.max(items.length, 1);
  const slot = width / count;
  const pos = useRef(new Animated.Value(state.index)).current;
  const stretch = useRef(new Animated.Value(1)).current;
  const live = useRef({ index: state.index, slot, start: state.index, dragging: false });
  live.current.index = state.index; live.current.slot = slot;

  const go = (i: number) => {
    const route = state.routes[i];
    if (!route || i === state.index) return;
    const ev = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
    if (!ev.defaultPrevented) navigateToTab(route.key);
  };

  useEffect(() => {
    if (live.current.dragging) return;
    Animated.parallel([
      Animated.spring(pos, { toValue: state.index, useNativeDriver: true, speed: 14, bounciness: 9 }),
      Animated.sequence([
        Animated.timing(stretch, { toValue: 1.35, duration: 120, useNativeDriver: true }),
        Animated.spring(stretch, { toValue: 1, useNativeDriver: true, speed: 10, bounciness: 14 }),
      ]),
    ]).start();
  }, [state.index, pos, stretch]);

  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_e, g) => Math.abs(g.dx) > 8 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderGrant: () => { live.current.dragging = true; live.current.start = live.current.index; },
    onPanResponderMove: (_e, g) => {
      const sl = live.current.slot || 1;
      pos.setValue(Math.min(Math.max(live.current.start + g.dx / sl, 0), count - 1));
      stretch.setValue(1 + Math.min(Math.abs(g.vx) * 0.35, 0.45));
    },
    onPanResponderRelease: (_e, g) => {
      const sl = live.current.slot || 1;
      let target = Math.round(live.current.start + g.dx / sl);
      if (Math.abs(g.vx) > 0.6 && target === live.current.start) target += g.vx > 0 ? 1 : -1;
      target = Math.min(Math.max(target, 0), count - 1);
      live.current.dragging = false;
      Animated.parallel([
        Animated.spring(pos, { toValue: target, useNativeDriver: true, speed: 14, bounciness: 9 }),
        Animated.spring(stretch, { toValue: 1, useNativeDriver: true, speed: 10, bounciness: 14 }),
      ]).start();
      go(target);
    },
    onPanResponderTerminate: () => {
      live.current.dragging = false;
      Animated.spring(pos, { toValue: live.current.index, useNativeDriver: true }).start();
      Animated.spring(stretch, { toValue: 1, useNativeDriver: true }).start();
    },
  })).current;

  return <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
    <View style={s.row} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)} {...pan.panHandlers}>
      {width > 0 ? <Animated.View pointerEvents="none" style={[s.pill, { width: slot - 12, backgroundColor: `${accent}22`, borderColor: `${accent}55`,
        transform: [{ translateX: Animated.add(Animated.multiply(pos, slot), 6) }, { scaleX: stretch }] }]}/> : null}
      {state.routes.map((route, i) => {
        const item = items.find((t) => t.name === route.name);
        if (!item) return null;
        return <TabButton key={route.key} item={item} focused={state.index === i} accent={accent} onPress={() => go(i)}/>;
      })}
    </View>
  </View>;
}

function TabButton({ item, focused, accent, onPress }: { item: TabItem; focused: boolean; accent: string; onPress: () => void }) {
  const scale = useRef(new Animated.Value(1)).current;
  useEffect(() => {
    if (!focused) return;
    Animated.sequence([
      Animated.timing(scale, { toValue: 1.18, duration: 110, useNativeDriver: true }),
      Animated.spring(scale, { toValue: 1, useNativeDriver: true, bounciness: 12 }),
    ]).start();
  }, [focused, scale]);
  return <Pressable accessibilityRole="tab" accessibilityLabel={item.title} accessibilityState={{ selected: focused }} onPress={onPress} style={s.tab}>
    <Animated.View style={{ transform: [{ scale }] }}>
      <Ionicons name={focused ? item.active : item.icon} size={22} color={focused ? accent : colors.secondary}/>
    </Animated.View>
    <Text style={[s.label, { color: focused ? colors.text : colors.secondary }]}>{item.title}</Text>
  </Pressable>;
}

const s = themed(() => StyleSheet.create({
  bar: { backgroundColor: colors.black, borderTopWidth: 1, borderTopColor: colors.border, paddingTop: 8 },
  row: { flexDirection: 'row', position: 'relative' },
  pill: { position: 'absolute', top: 0, bottom: 0, left: 0, borderRadius: 16, borderWidth: 1 },
  tab: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 3, paddingVertical: 7 },
  label: { fontSize: 11, fontWeight: '700' },
}));
