import { useRef } from 'react';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { Title } from '@/components/Typography';
import { GodCard } from '@/greek/cards';
import { duelCard } from '@/greek/greek';
import { ShareCardButton } from '@/greek/ShareCardButton';
import { useGreek } from '@/greek/useGreek';
import type { CardRef } from '@/share/cards';
import { colors, themed } from '@/theme/colors';

/** Tu figura lista para una historia (9:16). */
export default function ShareFigureScreen() {
  const router = useRouter();
  const ref = useRef<CardRef>(null);
  const { data, figure } = useGreek();
  return <Screen>
    <Pressable accessibilityRole="button" accessibilityLabel="Regresar" onPress={() => router.back()} hitSlop={10}><Text style={s.back}>‹ Regresar</Text></Pressable>
    <Title>Compartir</Title>
    {!data ? null : !data.prefs || !figure ? <EmptyState title="Primero crea tu figura" detail="Agrega tus medidas y vuelve aquí." action="Crear mi figura" onAction={() => router.replace('/greek' as never)}/> : <>
      <View style={s.preview}><GodCard ref={ref} card={duelCard(data.prefs, figure, data)}/></View>
      <ShareCardButton card={ref}/>
      <Text style={s.note}>La imagen no lleva tus medidas ni tu peso.</Text>
    </>}
  </Screen>;
}
const s = themed(() => StyleSheet.create({ back: { color: colors.accentText, fontSize: 14, fontWeight: '700' }, preview: { alignItems: 'center' }, note: { color: colors.secondary, fontSize: 13, textAlign: 'center' } }));
