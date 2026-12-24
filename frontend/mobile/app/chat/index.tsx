import { useCallback, useEffect, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { ActionButton } from '@/components/ActionButton';
import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { Eyebrow, Title } from '@/components/Typography';
import { usePullRefresh } from '@/brand/BrandRefresh';
import { ROLE_LABEL, chatApi, chatTime, myUserId, subscribeChat, type ChatThread } from '@/chat/chatApi';
import { colors, themed } from '@/theme/colors';
import { PeerAvatar } from '@/profile/PeerAvatar';
import { usePeerAvatars } from '@/profile/cloudAvatar';

const ROLE_COLOR = { coach: () => colors.green, nutritionist: () => colors.amber, client: () => colors.blue } as const;

/** Mensajes: una conversación con tu coach y otra con tu nutriólogo (o, si eres profesional, una por atleta/paciente). */
export default function ChatListScreen() {
  const router = useRouter();
  const [threads, setThreads] = useState<ChatThread[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const load = useCallback(() => chatApi.threads().then((t) => { setThreads(t); setError(null); }).catch((e: Error) => setError(e.message)), []);
  useFocusEffect(useCallback(() => { void load(); }, [load]));
  useEffect(() => {
    let off = () => undefined as void; let alive = true;
    void myUserId().then((uid) => { if (uid && alive) off = subscribeChat('list', `recipient_id=eq.${uid}`, uid, () => { void load(); }); });
    return () => { alive = false; off(); };
  }, [load]);
  const pull = usePullRefresh(load);
  const photos = usePeerAvatars((threads ?? []).map((t) => t.peerId));

  return <Screen refreshing={pull.refreshing} onRefresh={pull.onRefresh}>
    <Pressable accessibilityRole="button" accessibilityLabel="Regresar" hitSlop={12} onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}><Text style={s.back}>‹ Regresar</Text></Pressable>
    <View><Eyebrow>TU EQUIPO</Eyebrow><Title>Mensajes</Title></View>
    {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    {threads && threads.length === 0 ? <EmptyState icon="chatbubbles-outline" title="Aún no tienes conversaciones"
      detail="¿Tu coach o nutriólogo te dio un código? Escríbelo y aquí podrán platicar. No necesitas ser socio de un gimnasio."/> : null}
    {threads ? <ActionButton secondary={threads.length > 0} onPress={() => router.push('/nutrition/pro' as never)}>Tengo un código</ActionButton> : null}
    <View style={s.list}>{threads?.map((t) => {
      const color = ROLE_COLOR[t.peerRole]();
      return <Pressable key={t.linkId} accessibilityRole="button" accessibilityLabel={`Abrir conversación con ${t.peerName}${t.unread ? `, ${t.unread} sin leer` : ''}`}
        onPress={() => router.push({ pathname: '/chat/[linkId]', params: { linkId: t.linkId, name: t.peerName, role: t.peerRole, scope: t.scope, ended: t.ended ? '1' : '0', peerId: t.peerId } } as never)}
        style={({ pressed }) => [s.row, pressed && s.pressed]}>
        <PeerAvatar name={t.peerName} url={photos[t.peerId]} color={color} size={52}/>
        <View style={s.flex}>
          <View style={s.top}><Text style={s.name} numberOfLines={1}>{t.peerName}</Text>{t.lastAt ? <Text style={[s.time, t.unread ? { color: colors.blue } : null]}>{chatTime(t.lastAt)}</Text> : null}</View>
          <Text style={[s.role, { color }]}>{ROLE_LABEL[t.peerRole](t.scope)}{t.ended ? ' · terminado' : ''}</Text>
          <View style={s.top}>
            <Text style={[s.preview, t.unread ? s.previewUnread : null]} numberOfLines={1}>{t.lastBody ? `${t.lastMine ? 'Tú: ' : ''}${t.lastBody}` : 'Escribe el primer mensaje'}</Text>
            {t.unread ? <View style={s.badge}><Text style={s.badgeText}>{t.unread > 9 ? '9+' : t.unread}</Text></View> : null}
          </View>
        </View>
      </Pressable>;
    })}</View>
    {threads && threads.length > 0 ? <View style={s.hint}><Ionicons name="flash-outline" size={14} color={colors.secondary}/><Text style={s.hintText}>Los mensajes llegan al instante mientras tienes la app abierta.</Text></View> : null}
  </Screen>;
}

const s = themed(() => StyleSheet.create({
  back: { color: colors.accentText, fontSize: 15, fontWeight: '700' },
  error: { color: colors.red, fontSize: 12 },
  list: { gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14, borderRadius: 18, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  pressed: { opacity: 0.8 },
  avatar: { width: 50, height: 50, borderRadius: 25, borderWidth: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised },
  initials: { fontSize: 17, fontWeight: '800' },
  flex: { flex: 1, gap: 2 },
  top: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  name: { color: colors.text, fontSize: 16, fontWeight: '800', flexShrink: 1 },
  time: { color: colors.secondary, fontSize: 11, fontWeight: '600' },
  role: { fontSize: 11, fontWeight: '800', letterSpacing: 0.3 },
  preview: { color: colors.secondary, fontSize: 13, flex: 1 },
  previewUnread: { color: colors.text, fontWeight: '700' },
  badge: { minWidth: 20, height: 20, borderRadius: 10, paddingHorizontal: 5, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: 'white', fontSize: 11, fontWeight: '800' },
  hint: { flexDirection: 'row', alignItems: 'center', gap: 6, justifyContent: 'center' },
  hintText: { color: colors.secondary, fontSize: 11 },
}));
