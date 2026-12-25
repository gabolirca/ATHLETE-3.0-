import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text } from 'react-native';
import { colors, themed } from '@/theme/colors';

/** Enlace a las fuentes, junto a cada cálculo o recomendación de salud. */
export function SourcesLink() {
  const router = useRouter();
  return <Pressable accessibilityRole="link" accessibilityLabel="Ver las fuentes de este cálculo" hitSlop={10} onPress={() => router.push('/sources' as never)}><Text style={s.link}>Ver fuentes</Text></Pressable>;
}
const s = themed(() => StyleSheet.create({ link: { color: colors.accentText, fontSize: 13, fontWeight: '700' } }));
