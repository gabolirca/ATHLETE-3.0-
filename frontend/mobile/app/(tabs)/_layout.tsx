import { useRef } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';
import { Tabs } from 'expo-router';
import { colors } from '@/theme/colors';
import { AnimatedTabBar, type TabItem } from '@/nav/AnimatedTabBar';
import { openSideMenu } from '@/nav/sideMenuStore';

/**
 * Barra de 4 pestañas: Inicio · Entrenar · Nutrición · Progreso, con la pastilla animada.
 * Perfil, mensajes y ajustes viven en el menú lateral (avatar del encabezado o deslizar desde el borde izquierdo).
 * Nada de pestañas ocultas con `href: null`: regresaban a Inicio al abrirlas (bug 8-nov).
 */
const items: readonly TabItem[] = [
  { name: 'index', title: 'Inicio', icon: 'home-outline', active: 'home' },
  { name: 'train', title: 'Entrenar', icon: 'barbell-outline', active: 'barbell' },
  { name: 'nutrition', title: 'Nutrición', icon: 'nutrition-outline', active: 'nutrition' },
  { name: 'progress', title: 'Progreso', icon: 'stats-chart-outline', active: 'stats-chart' },
];

export default function TabLayout() {
  const edge = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dx > 14 && Math.abs(g.dx) > Math.abs(g.dy) * 1.5,
    onPanResponderRelease: (_, g) => { if (g.dx > 40 || g.vx > 0.4) openSideMenu(); },
  })).current;
  return (
    <View style={{ flex: 1, backgroundColor: colors.black }}>
      <Tabs screenOptions={{ headerShown: false }} tabBar={(props) => <AnimatedTabBar {...props} items={items}/>}>
        {items.map((item) => <Tabs.Screen key={item.name} name={item.name} options={{ title: item.title }}/>)}
      </Tabs>
      <View {...edge.panHandlers} style={s.edge}/>
    </View>
  );
}

const s = StyleSheet.create({ edge: { position: 'absolute', left: 0, top: 80, bottom: 100, width: 16 } });
