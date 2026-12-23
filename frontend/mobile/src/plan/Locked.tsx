import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { StyleSheet, Text, View } from 'react-native';
import { ActionButton } from '@/components/ActionButton';
import { colors, themed } from '@/theme/colors';
import { displayBold } from '@/theme/fonts';
import { useFullVersion } from './fullVersion';

/** Tarjeta para una sección que no trae la versión gratis. */
export function LockedSection({ title, detail }: { title: string; detail: string }) {
  const router = useRouter();
  const { trialUsed } = useFullVersion();
  return <View style={s.card}>
    <View style={s.icon}><Ionicons name="lock-closed" size={22} color={colors.blue}/></View>
    <Text style={s.title}>{title}</Text>
    <Text style={s.detail}>{detail}</Text>
    <ActionButton onPress={() => router.push('/plan' as never)}>{trialUsed ? 'Ver versión completa' : 'Probar 7 días gratis'}</ActionButton>
  </View>;
}

const s = themed(() => StyleSheet.create({
  card: { gap: 10, padding: 18, borderRadius: 20, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'flex-start' },
  icon: { width: 44, height: 44, borderRadius: 14, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  title: { color: colors.text, fontSize: 22, ...displayBold },
  detail: { color: colors.secondary, fontSize: 14, lineHeight: 20 },
}));
