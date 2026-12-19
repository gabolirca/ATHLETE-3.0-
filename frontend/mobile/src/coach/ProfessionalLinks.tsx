import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Card } from '@/components/Card';
import { Eyebrow } from '@/components/Typography';
import { useProStatus } from '@/pro/useProStatus';
import { colors, themed } from '@/theme/colors';
import { IconTile, TILE } from '@/components/IconTile';
const TILES: Record<string, [string, string]> = { link: ['whistle', TILE.green], coach: ['account-group', TILE.teal], mine: ['chat-processing', TILE.green] };

export { useProStatus };

type Row = { key: string; icon: string; title: string; detail: string; to: string };

function Rows({ rows }: { rows: Row[] }) {
  const router = useRouter();
  return <>{rows.map((r) => <Pressable key={r.key} accessibilityRole="button" accessibilityLabel={r.title} onPress={() => router.push(r.to as never)} style={s.row}>
    <IconTile icon={TILES[r.key]?.[0] ?? 'dumbbell'} color={TILES[r.key]?.[1] ?? TILE.red}/>
    <View style={s.flex}><Text style={s.title}>{r.title}</Text><Text style={s.detail}>{r.detail}</Text></View>
    <Ionicons name="chevron-forward" size={18} color={colors.secondary}/>
  </Pressable>)}</>;
}

/** Ajustes → Entrenamiento: vincularse con un coach. (El trabajo del coach vive en el panel web.) */
export function TrainingSettingsCard() {
  const status = useProStatus();
  const rows: Row[] = [
    { key: 'link', icon: 'barbell-outline', title: 'Con mi coach', detail: status?.coach ? `Tu coach: ${status.coach.name}` : 'Vincúlate con el código de tu coach.', to: '/coach/link' },
  ];
  return <Card><Eyebrow>ENTRENAMIENTO</Eyebrow><Rows rows={rows}/></Card>;
}

/** Acceso en Entrenar a tu coach (si tienes). Nada si no hay. */
export function TrainProfessionalRows() {
  const status = useProStatus();
  const rows: Row[] = [
    ...(status?.coach ? [{ key: 'mine', icon: 'chatbubble-ellipses-outline', title: `Tu coach: ${status.coach.name}`, detail: 'Mensajes y programas asignados', to: '/coach/link' }] : []),
  ];
  return rows.length ? <Card><Rows rows={rows}/></Card> : null;
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 8 },
  flex: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 14, fontWeight: '700' },
  detail: { color: colors.secondary, fontSize: 11, lineHeight: 16 },
}));
