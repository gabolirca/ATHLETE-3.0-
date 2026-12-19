import { useCallback, useEffect, useState } from 'react';
import { AppState, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { PeerAvatar } from '@/profile/PeerAvatar';
import { usePeerAvatars } from '@/profile/cloudAvatar';
import { colors, themed } from '@/theme/colors';
import { chatApi, chatTime, myUserId, ROLE_LABEL, subscribeChat, type ChatThread } from './chatApi';

/**
 * Tarjeta en Inicio con tu coach y tu nutriólogo: su foto, el último mensaje y un puntito rojo (como Instagram)
 * cuando te escribieron y no lo has leído. Si aún no tienes a nadie, invita a vincularte (siempre a la vista).
 */
export function ChatCard() {
  const router = useRouter();
  const [threads, setThreads] = useState<ChatThread[] | null>(null);
  const load = useCallback(() => { chatApi.threads().then((t) => setThreads(t.filter((x) => !x.ended))).catch(() => undefined); }, []);
  useFocusEffect(load);
  useEffect(() => {
    const app = AppState.addEventListener('change', (st) => { if (st === 'active') load(); });
    let off = () => undefined as void;
    let alive = true;
    void myUserId().then((uid) => { if (uid && alive) off = subscribeChat('home', `recipient_id=eq.${uid}`, uid, () => load()); });
    return () => { alive = false; app.remove(); off(); };
  }, [load]);
  const photos = usePeerAvatars((threads ?? []).map((t) => t.peerId));
  if (threads === null) return null; // sin cuenta o sin red: no se muestra
  if (!threads.length) return <Pressable accessibilityRole="button" accessibilityLabel="Mensajes: vincúlate con tu coach o nutriólogo"
    onPress={() => router.push('/coach/link' as never)} style={({ pressed }) => [s.card, s.empty, pressed && { opacity: 0.8 }]}>
    <View style={s.bubble}><Ionicons name="chatbubbles" size={22} color={colors.blue}/></View>
    <View style={s.body}>
      <Text style={s.title}>Mensajes</Text>
      <Text style={s.preview}>Vincúlate con tu coach o nutriólogo y escríbele aquí.</Text>
    </View>
    <Ionicons name="chevron-forward" size={18} color={colors.muted}/>
  </Pressable>;
  const unread = threads.reduce((n, t) => n + t.unread, 0);

  return <View style={[s.card, unread ? s.cardUnread : null]}>
    <View style={s.head}>
      <View style={s.titleRow}><Ionicons name="chatbubbles" size={16} color={colors.blue}/><Text style={s.title}>Mensajes</Text></View>
      {unread ? <Text style={s.new}>{unread === 1 ? '1 nuevo' : `${unread > 9 ? '9+' : unread} nuevos`}</Text> : null}
    </View>
    {threads.slice(0, 3).map((t) => <Pressable key={t.linkId} accessibilityRole="button"
      accessibilityLabel={`${ROLE_LABEL[t.peerRole](t.scope)} ${t.peerName}${t.unread ? `, ${t.unread} sin leer` : ''}`}
      onPress={() => router.push({ pathname: '/chat/[linkId]', params: { linkId: t.linkId, name: t.peerName, role: t.peerRole, scope: t.scope, ended: '0', peerId: t.peerId } } as never)}
      style={({ pressed }) => [s.row, pressed && { opacity: 0.7 }]}>
      <View>
        <PeerAvatar name={t.peerName} url={photos[t.peerId]} size={46}/>
        {t.unread ? <View style={s.dot} accessibilityLabel="Sin leer"/> : null}
      </View>
      <View style={s.body}>
        <View style={s.top}>
          <Text style={[s.name, t.unread ? s.bold : null]} numberOfLines={1}>{t.peerName.split(' ').slice(0, 2).join(' ')}</Text>
          {t.lastAt ? <Text style={[s.time, t.unread ? { color: colors.blue } : null]}>{chatTime(t.lastAt)}</Text> : null}
        </View>
        <Text style={[s.preview, t.unread ? s.previewUnread : null]} numberOfLines={1}>
          {t.lastBody ? `${t.lastMine ? 'Tú: ' : ''}${t.lastBody}` : `Escríbele a ${ROLE_LABEL[t.peerRole](t.scope).toLowerCase()}`}
        </Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted}/>
    </Pressable>)}
  </View>;
}

const s = themed(() => StyleSheet.create({
  card: { borderRadius: 20, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 14, gap: 10 },
  cardUnread: { borderColor: colors.blue },
  empty: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  bubble: { width: 46, height: 46, borderRadius: 23, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft },
  head: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 7 }, title: { color: colors.text, fontSize: 16, fontWeight: '800' },
  new: { color: 'white', backgroundColor: colors.blue, fontSize: 11, fontWeight: '800', paddingHorizontal: 8, paddingVertical: 3, borderRadius: 10, overflow: 'hidden' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dot: { position: 'absolute', top: 0, right: 0, width: 14, height: 14, borderRadius: 7, backgroundColor: colors.blue, borderWidth: 2, borderColor: colors.surface },
  body: { flex: 1, gap: 2 },
  top: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
  name: { color: colors.text, fontSize: 15, fontWeight: '600', flexShrink: 1 }, bold: { fontWeight: '900' },
  time: { color: colors.muted, fontSize: 11 },
  preview: { color: colors.secondary, fontSize: 13 }, previewUnread: { color: colors.text, fontWeight: '700' },
}));
