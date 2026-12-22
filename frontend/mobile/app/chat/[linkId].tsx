import { useCallback, useEffect, useRef, useState } from 'react';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Alert, FlatList, ImageBackground, KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, Text, TextInput, View, type TextInputInstance } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { REPORT_REASONS, ROLE_LABEL, chatApi, type ReportReason, chatTime, myUserId, subscribeChat, type ChatMessage, type ChatRole, type ChatThread } from '@/chat/chatApi';
import { refreshUnreadChats } from '@/chat/useUnreadChats';
import { colors, themeMode, themed } from '@/theme/colors';
import { useGym } from '@/gym/useGym';
import { branchImage } from '@/gym/branchPhotos';
import { PeerAvatar } from '@/profile/PeerAvatar';
import { usePeerAvatars } from '@/profile/cloudAvatar';
import { SkeletonRows } from '@/components/Loading';

/**
 * Conversación en tiempo real: lo nuevo aparece solo (Supabase Realtime) y, por si la conexión en vivo se cae,
 * se vuelve a consultar cada 20 s. Lo que mandas aparece al momento y se confirma al guardarse.
 */
export default function ChatScreen() {
  const router = useRouter();
  const p = useLocalSearchParams<{ linkId: string; name?: string; role?: ChatRole; scope?: ChatThread['scope']; ended?: string; peerId?: string }>();
  const linkId = p.linkId;
  const [messages, setMessages] = useState<ChatMessage[] | null>(null);
  const [draft, setDraft] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [older, setOlder] = useState<'idle' | 'loading' | 'done'>('idle');
  const input = useRef<TextInputInstance>(null);
  const [blocked, setBlocked] = useState(false);
  const ended = p.ended === '1' || blocked;
  const [sheet, setSheet] = useState<null | { step: 'menu' } | { step: 'reason'; messageId?: string } | { step: 'done'; text: string }>(null);
  const peerName = p.name ?? 'esta persona';
  const gym = useGym();
  const photos = usePeerAvatars(p.peerId ? [p.peerId] : []);
  const wallpaper = branchImage(gym.info.branches.find((b) => b.slug === gym.info.me?.branchSlug) ?? gym.info.branches[0]);

  const merge = useCallback((incoming: ChatMessage[]) => {
    setMessages((cur) => {
      const byId = new Map((cur ?? []).filter((m) => !m.pending).map((m) => [m.id, m]));
      incoming.forEach((m) => byId.set(m.id, m));
      const pending = (cur ?? []).filter((m) => m.pending);
      return [...pending, ...[...byId.values()].sort((a, b) => b.createdAt.localeCompare(a.createdAt))];
    });
  }, []);

  const loadLatest = useCallback(async () => {
    try {
      merge(await chatApi.page(linkId));
      setError(null);
      if (await chatApi.markRead(linkId).catch(() => 0)) refreshUnreadChats();
    } catch (e) { setError((e as Error).message); }
  }, [linkId, merge]);

  useEffect(() => {
    void loadLatest();
    let off = () => undefined as void; let alive = true;
    void myUserId().then((uid) => {
      if (!uid || !alive) return;
      off = subscribeChat(`c-${linkId}`, `link_id=eq.${linkId}`, uid, (m) => {
        merge([m]);
        if (!m.mine) void chatApi.markRead(linkId).then(refreshUnreadChats).catch(() => undefined);
      });
    });
    const poll = setInterval(() => { void loadLatest(); }, 20_000);
    return () => { alive = false; off(); clearInterval(poll); };
  }, [linkId, loadLatest, merge]);

  async function send() {
    const body = draft.trim();
    if (!body || ended) return;
    const temp: ChatMessage = { id: `tmp-${Date.now()}`, body, createdAt: new Date().toISOString(), mine: true, readAt: null, pending: true };
    setMessages((cur) => [temp, ...(cur ?? [])]);
    setDraft(''); input.current?.clear(); setError(null);
    try {
      const saved = await chatApi.send(linkId, body);
      setMessages((cur) => (cur ?? []).filter((m) => m.id !== temp.id));
      merge([saved]);
    } catch (e) {
      setMessages((cur) => (cur ?? []).filter((m) => m.id !== temp.id));
      setDraft(body); setError((e as Error).message);
    }
  }

  async function loadOlder() {
    const last = messages?.filter((m) => !m.pending).at(-1);
    if (!last || older !== 'idle') return;
    setOlder('loading');
    try { const page = await chatApi.page(linkId, last.createdAt); merge(page); setOlder(page.length < 50 ? 'done' : 'idle'); } catch { setOlder('idle'); }
  }

  async function report(reason: ReportReason, messageId?: string) {
    try { await chatApi.report(linkId, reason, undefined, messageId); setSheet({ step: 'done', text: 'Gracias. El equipo de tu gimnasio revisará el reporte en menos de 24 horas.' }); }
    catch (e) { setSheet(null); setError((e as Error).message); }
  }
  function confirmBlock() {
    setSheet(null);
    Alert.alert(`¿Bloquear a ${peerName}?`, 'Ya no podrán escribirse por aquí y se avisará al gimnasio. La conversación quedará solo para leer.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Bloquear', style: 'destructive', onPress: async () => {
        try { await chatApi.block(linkId); setBlocked(true); setSheet({ step: 'done', text: `Bloqueaste a ${peerName}. El gimnasio ya fue avisado.` }); }
        catch (e) { setError((e as Error).message); }
      } },
    ]);
  }

  const role = p.role ?? 'coach';
  return <SafeAreaView style={s.safe} edges={['top', 'bottom']}>
    <View style={s.header}>
      <Pressable accessibilityRole="button" accessibilityLabel="Regresar" hitSlop={12} onPress={() => (router.canGoBack() ? router.back() : router.replace('/chat' as never))}>
        <Ionicons name="chevron-back" size={26} color={colors.text}/>
      </Pressable>
      <PeerAvatar name={p.name ?? '?'} url={p.peerId ? photos[p.peerId] : null} size={40} color={p.role === 'nutritionist' ? colors.amber : p.role === 'client' ? colors.blue : colors.green}/>
      <View style={s.flex}><Text style={s.name} numberOfLines={1}>{p.name ?? 'Conversación'}</Text><Text style={s.role}>{ROLE_LABEL[role](p.scope ?? 'training')}</Text></View>
      <Pressable accessibilityRole="button" accessibilityLabel="Opciones: reportar o bloquear" hitSlop={12} onPress={() => setSheet({ step: 'menu' })}>
        <Ionicons name="ellipsis-horizontal-circle-outline" size={26} color={colors.text}/>
      </Pressable>
    </View>
    <Modal visible={sheet !== null} transparent animationType="fade" onRequestClose={() => setSheet(null)}>
      <Pressable style={s.backdrop} accessibilityLabel="Cerrar" onPress={() => setSheet(null)}/>
      <View style={s.sheet}>
        {sheet?.step === 'menu' ? <>
          <Text style={s.sheetTitle}>{peerName}</Text>
          <Pressable accessibilityRole="button" style={s.sheetRow} onPress={() => setSheet({ step: 'reason' })}>
            <Ionicons name="flag-outline" size={20} color={colors.amber}/><Text style={s.sheetText}>Reportar conversación</Text>
          </Pressable>
          {!ended ? <Pressable accessibilityRole="button" style={s.sheetRow} onPress={confirmBlock}>
            <Ionicons name="ban-outline" size={20} color={colors.red}/><Text style={[s.sheetText, { color: colors.red }]}>Bloquear a {peerName}</Text>
          </Pressable> : null}
        </> : null}
        {sheet?.step === 'reason' ? <>
          <Text style={s.sheetTitle}>{sheet.messageId ? '¿Por qué reportas este mensaje?' : '¿Por qué reportas esta conversación?'}</Text>
          {REPORT_REASONS.map((r) => <Pressable key={r.id} accessibilityRole="button" style={s.sheetRow} onPress={() => void report(r.id, sheet.messageId)}>
            <Text style={s.sheetText}>{r.label}</Text>
          </Pressable>)}
        </> : null}
        {sheet?.step === 'done' ? <>
          <Ionicons name="checkmark-circle" size={36} color={colors.green} style={{ alignSelf: 'center' }}/>
          <Text style={[s.sheetText, { textAlign: 'center' }]}>{sheet.text}</Text>
        </> : null}
        <Pressable accessibilityRole="button" style={s.sheetCancel} onPress={() => setSheet(null)}><Text style={s.sheetCancelText}>{sheet?.step === 'done' ? 'Listo' : 'Cancelar'}</Text></Pressable>
      </View>
    </Modal>
    {/* Android (edge-to-edge) ya no se reacomoda solo con el teclado: 'padding' en ambos sube la barra de escribir. */}
    <KeyboardAvoidingView style={s.flex} behavior="padding" >
      <ImageBackground source={wallpaper ?? undefined} resizeMode="cover" blurRadius={Platform.OS === 'ios' ? 6 : 3} style={s.flex}>
      <View style={[StyleSheet.absoluteFill, themeMode === 'light' ? s.veilLight : s.veilDark]}/>
      {messages === null ? <View style={{ padding: 16 }}><SkeletonRows rows={7}/></View> : <FlatList
        inverted data={messages} keyExtractor={(m) => m.id} contentContainerStyle={s.list}
        onEndReached={() => void loadOlder()} onEndReachedThreshold={0.3}
        ListEmptyComponent={<Text style={s.empty}>Escribe el primer mensaje 👋</Text>}
        renderItem={({ item }) => <Pressable onLongPress={item.mine || item.pending ? undefined : () => setSheet({ step: 'reason', messageId: item.id })}
          accessibilityHint={item.mine ? undefined : 'Mantén presionado para reportar el mensaje'} style={[s.bubbleRow, item.mine ? s.rowMine : s.rowTheirs]}>
          <View style={[s.bubble, item.mine ? s.mine : s.theirs, item.pending && s.pending]}>
            <Text style={[s.body, item.mine && s.bodyMine]}>{item.body}</Text>
            <Text style={[s.time, item.mine && s.timeMine]}>{item.pending ? 'Enviando…' : chatTime(item.createdAt)}{item.mine && item.readAt ? ' · Visto' : ''}</Text>
          </View>
        </Pressable>}/>}
      </ImageBackground>
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      {ended ? <Text style={s.endedText}>Este vínculo terminó: puedes leer la conversación, pero ya no enviar mensajes.</Text> : <View style={s.composer}>
        <TextInput ref={input} style={s.input} placeholder="Escribe un mensaje" placeholderTextColor={colors.muted} multiline maxLength={1000}
          defaultValue={draft} onChangeText={setDraft} accessibilityLabel="Mensaje"/>
        <Pressable accessibilityRole="button" accessibilityLabel="Enviar" onPress={() => void send()} disabled={!draft.trim()} style={[s.send, !draft.trim() && s.sendOff]}>
          <Ionicons name="send" size={20} color="white"/>
        </Pressable>
      </View>}
    </KeyboardAvoidingView>
  </SafeAreaView>;
}

const s = themed(() => StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.black },
  flex: { flex: 1 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: colors.border },
  name: { color: colors.text, fontSize: 17, fontWeight: '800' },
  role: { color: colors.secondary, fontSize: 12, fontWeight: '600' },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  veilDark: { backgroundColor: 'rgba(10,10,10,0.84)' },
  veilLight: { backgroundColor: 'rgba(244,244,244,0.9)' },
  list: { paddingHorizontal: 14, paddingVertical: 12, gap: 6, flexGrow: 1 },
  empty: { color: colors.secondary, textAlign: 'center', marginTop: 40, transform: [{ scaleY: -1 }] },
  bubbleRow: { flexDirection: 'row' }, rowMine: { justifyContent: 'flex-end' }, rowTheirs: { justifyContent: 'flex-start' },
  bubble: { maxWidth: '80%', borderRadius: 18, paddingHorizontal: 13, paddingVertical: 8, gap: 2 },
  mine: { backgroundColor: colors.blue, borderBottomRightRadius: 5 },
  theirs: { backgroundColor: colors.surfaceRaised, borderBottomLeftRadius: 5, borderWidth: 1, borderColor: colors.border },
  pending: { opacity: 0.6 },
  body: { color: colors.text, fontSize: 15, lineHeight: 20 }, bodyMine: { color: 'white' },
  time: { color: colors.secondary, fontSize: 10, alignSelf: 'flex-end' }, timeMine: { color: 'rgba(255,255,255,0.8)' },
  error: { color: colors.red, fontSize: 12, paddingHorizontal: 14 },
  endedText: { color: colors.secondary, fontSize: 12, textAlign: 'center', padding: 14 },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: 8, paddingHorizontal: 12, paddingVertical: 8, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border, backgroundColor: colors.black },
  input: { flex: 1, minHeight: 44, maxHeight: 120, borderRadius: 22, paddingHorizontal: 16, paddingTop: 11, paddingBottom: 11, backgroundColor: colors.surfaceRaised, color: colors.text, fontSize: 15, borderWidth: 1, borderColor: colors.border },
  send: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.blue, alignItems: 'center', justifyContent: 'center' },
  sendOff: { opacity: 0.4 },
  backdrop: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { position: 'absolute', left: 12, right: 12, bottom: 28, borderRadius: 20, padding: 16, gap: 4, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  sheetTitle: { color: colors.secondary, fontSize: 13, fontWeight: '700', textAlign: 'center', paddingBottom: 8 },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 12, paddingVertical: 13, paddingHorizontal: 6, borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: colors.border },
  sheetText: { color: colors.text, fontSize: 16, fontWeight: '600' },
  sheetCancel: { marginTop: 8, paddingVertical: 12, borderRadius: 14, backgroundColor: colors.surfaceRaised, alignItems: 'center' },
  sheetCancelText: { color: colors.text, fontSize: 16, fontWeight: '700' },
}));
