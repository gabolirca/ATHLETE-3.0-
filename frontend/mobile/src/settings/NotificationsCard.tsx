import { useEffect, useState } from 'react';
import { Linking, Pressable, StyleSheet, Switch, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { IconTile, TILE } from '@/components/IconTile';
import { Ring } from '@/components/Loading';
import { getNewsEnabled, pushPermission, sendTestPush, setNewsEnabled } from '@/push/push';
import { colors, themed } from '@/theme/colors';
import { displayBold } from '@/theme/fonts';

/** Ajustes → Notificaciones (con cuenta): probarlas y apagar los avisos de ATHLETE. */
export function NotificationsCard() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ ok: boolean; text: string } | null>(null);
  const [denied, setDenied] = useState(false);
  const [news, setNews] = useState<boolean | null>(null); // null = aún no se sabe (sin red): no se muestra encendido a ciegas

  useEffect(() => {
    let alive = true;
    void getNewsEnabled().then((v) => { if (alive) setNews(v); }).catch(() => undefined);
    void pushPermission().then((p) => { if (alive) setDenied(p === 'denied'); }).catch(() => undefined);
    return () => { alive = false; };
  }, []);

  async function test() {
    if (busy) return;
    setBusy(true); setResult(null);
    const r = await sendTestPush();
    setBusy(false); setResult(r);
    void pushPermission().then((p) => setDenied(p === 'denied')).catch(() => undefined);
  }

  async function toggleNews(on: boolean) {
    const before = news;
    setNews(on); setResult(null);
    try { await setNewsEnabled(on); }
    catch { setNews(before); setResult({ ok: false, text: 'No se pudo guardar. Revisa tu conexión e intenta de nuevo.' }); }
  }

  return <View style={s.section}><Text style={s.heading}>NOTIFICACIONES</Text><View style={s.card}>
    <Pressable accessibilityRole="button" accessibilityLabel="Probar notificaciones" disabled={busy} onPress={() => void test()} style={s.row}>
      <IconTile icon="bell-ring-outline" color={TILE.amber}/>
      <View style={s.flex}><Text style={s.rowTitle}>Probar notificaciones</Text><Text style={s.rowDetail}>Te mandamos una para que veas y oigas cómo llegan</Text></View>
      {busy ? <Ring size={18} color={colors.accentText}/> : <Ionicons name="chevron-forward" size={18} color={colors.secondary}/>}
    </Pressable>
    {result ? <Text accessibilityRole={result.ok ? undefined : 'alert'} style={[s.result, { color: result.ok ? colors.green : colors.red }]}>{result.ok ? '✓ ' : ''}{result.text}</Text> : null}
    {denied ? <Pressable accessibilityRole="button" onPress={() => void Linking.openSettings().catch(() => undefined)}><Text style={s.link}>Abrir los ajustes del teléfono</Text></Pressable> : null}
    <View style={s.row}>
      <IconTile icon="bullhorn-outline" color={TILE.blue}/>
      <View style={s.flex}><Text style={s.rowTitle}>Avisos y novedades</Text><Text style={s.rowDetail}>Avisos de ATHLETE y tu cumpleaños. El fin de descanso, chat y citas siguen llegando.</Text></View>
      <Switch accessibilityLabel="Avisos y novedades" disabled={news === null} value={news ?? false} onValueChange={(v) => void toggleNews(v)} trackColor={{ true: colors.blue, false: colors.graphite }}/>
    </View>
  </View></View>;
}

const s = themed(() => StyleSheet.create({
  section: { gap: 8 },
  heading: { color: colors.secondary, fontSize: 13, fontWeight: '700', letterSpacing: 1 },
  card: { backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, borderRadius: 18, paddingHorizontal: 16, paddingVertical: 8, gap: 4 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 56, paddingVertical: 6 },
  flex: { flex: 1, gap: 2 },
  rowTitle: { color: colors.text, fontSize: 18, lineHeight: 21, ...displayBold },
  rowDetail: { color: colors.secondary, fontSize: 12, lineHeight: 17 },
  result: { fontSize: 13, fontWeight: '700', paddingBottom: 6 },
  link: { color: colors.accentText, fontSize: 13, fontWeight: '700', paddingBottom: 8 },
}));
