import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { godById } from '@athlete/domain';
import { display } from '@/theme/fonts';
import { GodThumb, GreekFigure } from './GreekFigure';
import { useGreek } from './useGreek';

/** Entrada a "Tu forma griega" en Progreso y Perfil. */
export function GreekCard() {
  const router = useRouter();
  const { data, figure } = useGreek();
  const ready = data?.prefs && figure ? { prefs: data.prefs, figure } : null;
  return <Pressable accessibilityRole="button" accessibilityLabel="Tu forma griega" onPress={() => router.push('/greek' as never)} style={({ pressed }) => [s.card, pressed && { opacity: 0.8 }]}>
    {ready ? <GreekFigure height={112} god={ready.figure.god} color={ready.prefs.color} body={{ sex: ready.prefs.sex, shape: ready.figure.shape }} label="Tu figura"/> : <GodThumb god="poseidon" height={112}/>}
    <View style={s.flex}><Text style={s.title} numberOfLines={2}>{ready ? ready.prefs.name || 'Tu figura' : 'Crea tu propio dios griego'}</Text>
      <Text style={s.copy}>{ready ? `${godById(ready.figure.god).name} · ${ready.figure.next ? `Lo que sigue: ${ready.figure.next.name.toLowerCase()}` : 'Meta lograda'}` : 'Una figura hecha con tus medidas.'}</Text></View>
    <Ionicons name="chevron-forward" size={20} color="#9AA3B2"/>
  </Pressable>;
}
const s = StyleSheet.create({
  card: { flexDirection: 'row', alignItems: 'center', gap: 12, borderRadius: 18, borderWidth: 1, borderColor: '#3A3115', backgroundColor: '#11151D', paddingVertical: 10, paddingHorizontal: 14 },
  flex: { flex: 1, gap: 3 }, title: { color: '#FFC23D', fontSize: 27, lineHeight: 28, ...display }, copy: { color: '#C9CFDA', fontSize: 13, lineHeight: 18 },
});
