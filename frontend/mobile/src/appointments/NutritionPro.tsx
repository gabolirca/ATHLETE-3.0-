import { useCallback, useState } from 'react';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { getActiveGymId } from '@/gym/activeGym';
import { colors, themed } from '@/theme/colors';
import { apptApi, apptDay, apptTime, isUpcoming, planPdfUrl, type MyAppointment, type PlanFile } from './apptApi';

/**
 * Nutrición → arriba: tu plan en PDF (el que te subió tu nutriólogo) y tu próxima consulta (o agendar una).
 * Sin cuenta o sin red no se muestra nada. Agendar solo se ofrece a socios de un gym: sin gym, la base respondería con
 * los nutriólogos de Mundo Fit.
 */
export function NutritionProCards() {
  const router = useRouter();
  const [files, setFiles] = useState<PlanFile[] | null>(null);
  const [appts, setAppts] = useState<MyAppointment[] | null>(null);
  const [canBook, setCanBook] = useState(false);
  const [all, setAll] = useState(false);
  const [error, setError] = useState('');
  useFocusEffect(useCallback(() => {
    apptApi.planFiles().then(setFiles).catch(() => setFiles(null));
    apptApi.mine().then(setAppts).catch(() => setAppts(null));
    if (!getActiveGymId()) setCanBook(false);
    else apptApi.pros().then((p) => setCanBook(p.some((x) => x.role === 'nutritionist'))).catch(() => setCanBook(false));
  }, []));
  const open = (f: PlanFile) => { setError(''); planPdfUrl(f.path).then((u) => Linking.openURL(u)).catch((e: Error) => setError(e.message)); };
  const next = (appts ?? []).find((a) => isUpcoming(a));
  const latest = files?.[0];
  if (!latest && !next && !canBook) return null;
  return <View style={s.wrap}>
    {latest ? <View style={s.card}>
      <Pressable accessibilityRole="button" accessibilityLabel={`Abrir ${latest.title}`} onPress={() => open(latest)} style={s.row}>
        <View style={s.pdf}><Text style={s.pdfText}>PDF</Text></View>
        <View style={s.body}>
          <Text style={s.title}>{latest.title}</Text>
          <Text style={s.detail}>{latest.professionalName ? `De ${latest.professionalName} · ` : ''}desde el {new Date(`${latest.effectiveFrom}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long' })}</Text>
        </View>
        <Ionicons name="open-outline" size={20} color={colors.blue}/>
      </Pressable>
      {files && files.length > 1 ? <Pressable onPress={() => setAll(!all)} hitSlop={8}><Text style={s.link}>{all ? 'Ocultar anteriores' : `Ver anteriores (${files.length - 1})`}</Text></Pressable> : null}
      {all ? files!.slice(1).map((f) => <Pressable key={f.id} accessibilityRole="button" onPress={() => open(f)} style={s.prev}>
        <Text style={s.detail}>{f.title} · {new Date(`${f.effectiveFrom}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'short', year: 'numeric' })}</Text>
        <Ionicons name="open-outline" size={16} color={colors.secondary}/>
      </Pressable>) : null}
      {error ? <Text style={s.error}>{error}</Text> : null}
    </View> : null}
    {next || canBook ? <Pressable accessibilityRole="button" onPress={() => router.push('/appointments' as never)} style={[s.card, s.row]}>
      <View style={[s.pdf, s.cal]}><Ionicons name="calendar" size={20} color={colors.green}/></View>
      <View style={s.body}>
        {next ? <>
          <Text style={s.title}>Tu consulta: {apptDay(next.startsAt)}</Text>
          <Text style={s.detail}>{apptTime(next.startsAt)} con {next.professionalName}{next.branchName ? ` · ${next.branchName}` : ''}</Text>
        </> : <>
          <Text style={s.title}>Agenda tu consulta</Text>
          <Text style={s.detail}>Elige día y hora con tu nutriólogo</Text>
        </>}
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.muted}/>
    </Pressable> : null}
  </View>;
}

const s = themed(() => StyleSheet.create({
  wrap: { gap: 10 },
  card: { borderRadius: 18, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, padding: 14, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  pdf: { width: 44, height: 50, borderRadius: 10, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.accentSoft },
  pdfText: { color: colors.accentText, fontSize: 12, fontWeight: '900' },
  cal: { height: 44, backgroundColor: colors.greenSoft },
  body: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 15, fontWeight: '800' },
  detail: { color: colors.secondary, fontSize: 12 },
  link: { color: colors.accentText, fontSize: 13, fontWeight: '700' },
  prev: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 6, borderTopWidth: 1, borderTopColor: colors.border },
  error: { color: colors.red, fontSize: 12 },
}));
