import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useOptionalAccount } from '@/account/AccountProvider';
import { colors, themed } from '@/theme/colors';
import { healthApi } from './healthApi';

const key = (uid: string) => `athlete3.health.done.${uid.replace(/[^a-zA-Z0-9]/g, '')}`;
/** Recordar en el teléfono que ya llenó su ficha (o que la guardó), para no preguntarle al servidor cada vez. */
export const markHealthDone = (uid: string) => SecureStore.setItemAsync(key(uid), '1').catch(() => undefined);

/**
 * En Inicio, una sola vez: "¿Tienes alguna lesión?". Desaparece al llenar la ficha o con "Ahora no"
 * (vuelve a salir en la siguiente apertura de la app, hasta que la llene).
 */
export function HealthPromptCard() {
  const router = useRouter();
  const account = useOptionalAccount();
  const uid = account?.auth?.status === 'signed_in' ? account.auth.user.id : null;
  const [show, setShow] = useState(false);
  const [later, setLater] = useState(false);

  const check = useCallback(() => {
    if (!uid) { setShow(false); return; }
    void (async () => {
      if (await SecureStore.getItemAsync(key(uid)).catch(() => null)) { setShow(false); return; }
      const h = await healthApi.mine().catch(() => undefined);
      if (h) { await markHealthDone(uid); setShow(false); } else setShow(h === null);
    })();
  }, [uid]);
  useFocusEffect(check);

  if (!show || later) return null;
  return <View style={s.card}>
    <Ionicons name="medkit-outline" size={22} color={colors.amber}/>
    <View style={s.flex}>
      <Text style={s.title}>¿Tienes alguna lesión o dolor?</Text>
      <Text style={s.detail}>Llena tu ficha en 1 minuto para entrenar seguro.</Text>
      <View style={s.row}>
        <Pressable accessibilityRole="button" onPress={() => router.push('/health' as never)} style={s.primary}><Text style={s.primaryText}>Llenar mi ficha</Text></Pressable>
        <Pressable accessibilityRole="button" onPress={() => setLater(true)} style={s.ghost}><Text style={s.ghostText}>Ahora no</Text></Pressable>
      </View>
    </View>
  </View>;
}

const s = themed(() => StyleSheet.create({
  card: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: colors.amber, backgroundColor: colors.amberSoft },
  flex: { flex: 1, gap: 4 },
  title: { color: colors.text, fontSize: 16, fontWeight: '800' },
  detail: { color: colors.secondary, fontSize: 13, lineHeight: 18 },
  row: { flexDirection: 'row', gap: 10, marginTop: 6 },
  primary: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 12, backgroundColor: colors.amber },
  primaryText: { color: 'white', fontSize: 13, fontWeight: '800' },
  ghost: { paddingHorizontal: 12, paddingVertical: 9 },
  ghostText: { color: colors.secondary, fontSize: 13, fontWeight: '700' },
}));
