import { useCallback, useEffect, useState } from 'react';
import { Alert, Linking, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { ActionButton } from '@/components/ActionButton';
import { AppInput } from '@/components/AppInput';
import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { Title } from '@/components/Typography';
import { useGym } from '@/gym/useGym';
import { whatsappUrl } from '@/gym/gymData';
import { apptApi, apptDay, apptTime, isUpcoming, type ApptPro, type MyAppointment, type Slot, type SlotDay } from '@/appointments/apptApi';
import { colors, themed } from '@/theme/colors';
import { SkeletonRows } from '@/components/Loading';

/** Citas: tus próximas consultas (cancelar hasta 24 h antes) y apartar un horario libre de tu nutriólogo. */
export default function AppointmentsScreen() {
  const router = useRouter();
  const gym = useGym();
  const [mine, setMine] = useState<MyAppointment[] | null>(null);
  const [pros, setPros] = useState<ApptPro[] | null>(null);
  const [pro, setPro] = useState<string | null>(null);
  const [days, setDays] = useState<SlotDay[] | null>(null);
  const [day, setDay] = useState<string | null>(null);
  const [slot, setSlot] = useState<Slot | null>(null);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const loadMine = useCallback(() => { apptApi.mine().then(setMine).catch(() => setMine([])); }, []);
  useFocusEffect(useCallback(() => {
    loadMine();
    apptApi.pros().then((p) => { setPros(p); setPro((cur) => cur ?? p[0]?.userId ?? null); }).catch(() => setPros([]));
  }, [loadMine]));
  useEffect(() => {
    if (!pro) return;
    setDays(null); setSlot(null);
    apptApi.slots(pro).then((d) => { setDays(d); setDay(d[0]?.date ?? null); }).catch(() => setDays([]));
  }, [pro]);

  async function book() {
    if (!pro || !slot) return;
    setBusy(true); setMsg(null);
    try {
      await apptApi.book(pro, slot.startsAt, note);
      setMsg({ ok: true, text: `Listo: ${apptDay(slot.startsAt)} a las ${apptTime(slot.startsAt)}.` });
      setSlot(null); setNote(''); loadMine();
      apptApi.slots(pro).then(setDays).catch(() => undefined);
    } catch (e) { setMsg({ ok: false, text: e instanceof Error ? e.message : 'No se pudo apartar.' }); }
    finally { setBusy(false); }
  }
  function cancel(a: MyAppointment) {
    Alert.alert('Cancelar cita', `${apptDay(a.startsAt)}, ${apptTime(a.startsAt)}. El horario queda libre para alguien más.`, [
      { text: 'No', style: 'cancel' },
      { text: 'Cancelar cita', style: 'destructive', onPress: () => { apptApi.cancel(a.id).then(() => { loadMine(); if (pro) apptApi.slots(pro).then(setDays).catch(() => undefined); }).catch((e: Error) => setMsg({ ok: false, text: e.message })); } },
    ]);
  }

  const upcoming = (mine ?? []).filter((a) => isUpcoming(a));
  const wa = gym.info.nutritionist?.whatsapp;
  const current = days?.find((d) => d.date === day);
  return <Screen>
    <Pressable accessibilityRole="button" accessibilityLabel="Regresar" onPress={() => router.back()} hitSlop={10}><Text style={s.back}>‹ Regresar</Text></Pressable>
    <Title>Citas</Title>

    {upcoming.length ? <View style={s.section}>
      <Text style={s.heading}>Tus próximas citas</Text>
      {upcoming.map((a) => <View key={a.id} style={s.appt}>
        <View style={s.apptIcon}><Ionicons name="calendar" size={20} color={colors.green}/></View>
        <View style={{ flex: 1, gap: 2 }}>
          <Text style={s.apptTitle}>{apptDay(a.startsAt)}</Text>
          <Text style={s.detail}>{apptTime(a.startsAt)} · {a.minutes} min con {a.professionalName}{a.branchName ? ` · ${a.branchName}` : ''}</Text>
          {a.canCancel ? <Pressable accessibilityRole="button" onPress={() => cancel(a)} hitSlop={8}><Text style={s.cancel}>Cancelar cita</Text></Pressable>
            : <Text style={s.detail}>Faltan menos de 24 h. Si no puedes ir, avisa directamente{wa ? '' : ' a tu nutriólogo'}.</Text>}
          {!a.canCancel && wa ? <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(whatsappUrl(wa, `Hola, tengo cita el ${apptDay(a.startsAt)} a las ${apptTime(a.startsAt)} y no podré asistir.`))}><Text style={s.wa}>Avisar por WhatsApp</Text></Pressable> : null}
        </View>
      </View>)}
    </View> : null}

    <View style={s.section}>
      <Text style={s.heading}>Agendar una consulta</Text>
      {pros === null ? <SkeletonRows rows={3}/> : pros.length === 0 ? <EmptyState icon="calendar-outline" title="Aún no hay horarios" detail="Tu nutriólogo todavía no publica su horario de consulta."/> : <>
        {pros.length > 1 ? <View style={s.chips}>{pros.map((p) => <Pressable key={p.userId} accessibilityRole="button" onPress={() => setPro(p.userId)} style={[s.chip, pro === p.userId && s.chipOn]}>
          <Text style={[s.chipText, pro === p.userId && s.chipTextOn]}>{p.name}</Text></Pressable>)}</View>
          : <Text style={s.detail}>Con {pros[0]!.name}{pros[0]!.branches?.length ? ` · ${pros[0]!.branches.join(', ')}` : ''}</Text>}
        {days === null ? <Text style={s.detail}>Buscando horarios…</Text> : days.length === 0 ? <Text style={s.detail}>No hay horarios libres en las próximas 3 semanas.</Text> : <>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={s.days}>{days.map((d) => {
            const dt = new Date(`${d.date}T12:00:00`);
            return <Pressable key={d.date} accessibilityRole="button" accessibilityLabel={`${apptDay(dt.toISOString())}, ${d.slots.length} horarios`} onPress={() => { setDay(d.date); setSlot(null); }} style={[s.day, day === d.date && s.dayOn]}>
              <Text style={[s.dayWeek, day === d.date && s.dayTextOn]}>{dt.toLocaleDateString('es-MX', { weekday: 'short' }).replace('.', '').toUpperCase()}</Text>
              <Text style={[s.dayNum, day === d.date && s.dayTextOn]}>{dt.getDate()}</Text>
              <Text style={[s.dayCount, day === d.date && s.dayTextOn]}>{d.slots.length}</Text>
            </Pressable>;
          })}</ScrollView>
          {current ? <View style={s.slots}>{current.slots.map((sl) => <Pressable key={sl.startsAt} accessibilityRole="button" accessibilityLabel={`${apptTime(sl.startsAt)}`} onPress={() => setSlot(sl)} style={[s.slot, slot?.startsAt === sl.startsAt && s.slotOn]}>
            <Text style={[s.slotText, slot?.startsAt === sl.startsAt && s.slotTextOn]}>{apptTime(sl.startsAt)}</Text></Pressable>)}</View> : null}
          {slot ? <>
            <AppInput label="Nota para tu nutriólogo (opcional)" defaultValue="" onChangeText={setNote} placeholder="Ej. Primera consulta, quiero bajar grasa"/>
            <ActionButton loading={busy} onPress={() => void book()}>{`Apartar ${apptTime(slot.startsAt)}`}</ActionButton>
            <Text style={s.detail}>Consulta de 30 min. Puedes cancelar desde aquí hasta 24 h antes.</Text>
          </> : null}
        </>}
      </>}
      {msg ? <Text accessibilityRole="alert" style={[s.msg, { color: msg.ok ? colors.green : colors.red }]}>{msg.text}</Text> : null}
    </View>
  </Screen>;
}

const s = themed(() => StyleSheet.create({
  back: { color: colors.accentText, fontSize: 15, fontWeight: '700' },
  section: { gap: 12 },
  heading: { color: colors.text, fontSize: 17, fontWeight: '800' },
  detail: { color: colors.secondary, fontSize: 13, lineHeight: 18 },
  appt: { flexDirection: 'row', gap: 12, padding: 14, borderRadius: 18, borderWidth: 1, borderColor: colors.green, backgroundColor: colors.surface },
  apptIcon: { width: 44, height: 44, borderRadius: 13, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.greenSoft },
  apptTitle: { color: colors.text, fontSize: 15, fontWeight: '800', textTransform: 'capitalize' },
  cancel: { color: colors.red, fontSize: 13, fontWeight: '700', marginTop: 4 },
  wa: { color: colors.green, fontSize: 13, fontWeight: '700', marginTop: 4 },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  chip: { borderRadius: 999, borderWidth: 1, borderColor: colors.border, paddingHorizontal: 14, paddingVertical: 8 }, chipOn: { backgroundColor: colors.blue, borderColor: colors.blue },
  chipText: { color: colors.text, fontWeight: '700' }, chipTextOn: { color: 'white' },
  days: { gap: 8, paddingVertical: 2 },
  day: { width: 62, alignItems: 'center', gap: 2, paddingVertical: 10, borderRadius: 16, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  dayOn: { backgroundColor: colors.blue, borderColor: colors.blue },
  dayWeek: { color: colors.secondary, fontSize: 11, fontWeight: '800' }, dayNum: { color: colors.text, fontSize: 22, fontWeight: '900' },
  dayCount: { color: colors.muted, fontSize: 10 }, dayTextOn: { color: 'white' },
  slots: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  slot: { minWidth: 92, alignItems: 'center', paddingVertical: 12, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface },
  slotOn: { backgroundColor: colors.blue, borderColor: colors.blue },
  slotText: { color: colors.text, fontSize: 15, fontWeight: '700' }, slotTextOn: { color: 'white' },
  msg: { fontSize: 13, fontWeight: '700' },
}));
