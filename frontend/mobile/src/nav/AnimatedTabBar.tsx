import { useEffect, useRef, useState, type ComponentProps } from 'react';
import type { Tabs } from 'expo-router';
import { Animated, Pressable, StyleSheet, Text, View, type LayoutChangeEvent } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors, themed } from '@/theme/colors';

/** Las props que Expo Router le pasa a `tabBar` (sin depender directo de @react-navigation). */
export type BottomTabBarProps = Parameters<NonNullable<ComponentProps<typeof Tabs>['tabBar']>>[0];

export type TabItem = { name: string; title: string; icon: keyof typeof Ionicons.glyphMap; active: keyof typeof Ionicons.glyphMap };

/** Barra de abajo con una "pastilla" que se desliza a la pestaña activa (como un switch) y un rebote del ícono. */
export function AnimatedTabBar({ state, emitter, navigateToTab, items, accent = colors.blue }: BottomTabBarProps & { items: readonly TabItem[]; accent?: string }) {
  const insets = useSafeAreaInsets();
  const [width, setWidth] = useState(0);
  const slot = width / Math.max(items.length, 1);
  const pos = useRef(new Animated.Value(state.index)).current;
  useEffect(() => {
    Animated.spring(pos, { toValue: state.index, useNativeDriver: true, speed: 18, bounciness: 7 }).start();
  }, [state.index, pos]);

  return <View style={[s.bar, { paddingBottom: Math.max(insets.bottom, 10) }]}>
    <View style={s.row} onLayout={(e: LayoutChangeEvent) => setWidth(e.nativeEvent.layout.width)}>
      {width > 0 ? <Animated.View pointerEvents="none" style={[s.pill, { width: slot - 12, backgroundColor: `${accent}22`, borderColor: `${accent}55`,
        transform: [{ translateX: Animated.add(Animated.multiply(pos, slot), 6) }] }]}/> : null}
      {state.routes.map((route, i) => {
        const item = items.find((t) => t.name === route.name);
        if (!item) return null;
        const focused = state.index === i;
        const onPress = () => {
          const ev = emitter.emit({ type: 'tabPress', target: route.key, canPreventDefault: true });
          if (!focused && !ev.defaultPrevented) navigateToTab(route.key);
        };
        return <TabButton key={route.key} item={item} focused={focused} accent={accent} onPress={onPress}/>;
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
