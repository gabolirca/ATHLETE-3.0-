import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { Title } from '@/components/Typography';
import { SOURCES, SOURCE_TOPICS } from '@/legal/sources';
import { colors, themed } from '@/theme/colors';

/** De dónde sale cada cálculo y recomendación de salud, con enlace al original. */
export default function SourcesScreen() {
  const router = useRouter();
  return <Screen>
    <Pressable accessibilityRole="button" accessibilityLabel="Regresar" hitSlop={12} onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}><Text style={s.back}>‹ Regresar</Text></Pressable>
    <Title>Fuentes</Title>
    <Text style={s.body}>De aquí salen los cálculos y recomendaciones de ATHLETE. Son estimaciones generales: no sustituyen a un médico ni a un nutriólogo.</Text>
    {SOURCE_TOPICS.map((t) => <Card key={t}>
      <Text style={s.title}>{SOURCES[t].title}</Text>
      <Text style={s.body}>{SOURCES[t].how}</Text>
      {SOURCES[t].items.map((x) => <Pressable key={x.url} accessibilityRole="link" accessibilityLabel={`Abrir fuente: ${x.title}`} onPress={() => void Linking.openURL(x.url).catch(() => undefined)} style={s.row}>
        <View style={s.flex}><Text style={s.name}>{x.title}</Text><Text style={s.detail}>{x.detail}</Text></View>
        <Ionicons name="open-outline" size={17} color={colors.accentText}/>
      </Pressable>)}
    </Card>)}
  </Screen>;
}

const s = themed(() => StyleSheet.create({
  back: { color: colors.accentText, fontSize: 15, fontWeight: '700' },
  title: { color: colors.text, fontSize: 17, fontWeight: '800' },
  body: { color: colors.secondary, fontSize: 14, lineHeight: 20 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 48, paddingTop: 10, borderTopWidth: 1, borderTopColor: colors.border },
  flex: { flex: 1, gap: 2 },
  name: { color: colors.accentText, fontSize: 14, fontWeight: '700' },
  detail: { color: colors.secondary, fontSize: 13, lineHeight: 18 },
}));
