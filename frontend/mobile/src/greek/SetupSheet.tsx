import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { FORM_RANGES, measuresError, type FormSex } from '@athlete/domain';
import { ActionButton } from '@/components/ActionButton';
import { AppInput } from '@/components/AppInput';
import { Choices, Sheet, sheetStyles as st } from '@/components/Sheet';
import { colors, themed } from '@/theme/colors';
import { MEASURE_FIELDS, type MeasureKey } from './greek';

export type Draft = { sex: FormSex; measures: Partial<Record<MeasureKey, number | null>> };
const text = (v: number | null | undefined) => (v === null || v === undefined ? '' : String(Math.round(v * 10) / 10));
const num = (v: string) => { const t = v.trim().replace(',', '.'); return t === '' ? null : Number(t); };

/** Tus medidas para dibujar la figura. La primera vez confirma que eres mayor de 18. */
export function SetupSheet({ visible, first, sex: initialSex, measures, onClose, onSave }: {
  visible: boolean; first: boolean; sex: FormSex | null; measures: Partial<Record<MeasureKey, number | null>>; onClose: () => void; onSave: (d: Draft) => Promise<void>;
}) {
  const [sex, setSex] = useState<FormSex | null>(initialSex);
  const [adult, setAdult] = useState(!first);
  const [values, setValues] = useState<Partial<Record<MeasureKey, string>>>({});
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (!visible) return;
    setSex(initialSex); setAdult(!first); setError('');
    setValues(Object.fromEntries(MEASURE_FIELDS.map((f) => [f.key, text(measures[f.key])])));
    // Solo al abrir: después manda lo que la persona escribe.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [visible]);

  async function save() {
    if (!sex) { setError('Elige qué cuerpo dibujar.'); return; }
    if (!adult) { setError('Esta función es para mayores de 18 años.'); return; }
    const parsed = Object.fromEntries(MEASURE_FIELDS.map((f) => [f.key, num(values[f.key] ?? '')])) as Draft['measures'];
    const bad = measuresError(parsed);
    if (bad) {
      const f = MEASURE_FIELDS.find((x) => x.key === bad)!; const [lo, hi] = FORM_RANGES[bad];
      setError(parsed[bad] === null ? `Falta ${f.label.toLowerCase()}.` : `${f.label}: escribe un valor entre ${lo} y ${hi} cm.`); return;
    }
    setBusy(true); setError('');
    try { await onSave({ sex, measures: parsed }); } catch { setError('No se pudo guardar. Intenta de nuevo.'); } finally { setBusy(false); }
  }

  return <Sheet visible={visible} title="Tus medidas" onClose={onClose}>
    <Text style={s.copy}>Usa una cinta métrica sin apretar. Solo tú ves estos números.</Text>
    <Text style={st.label}>CUERPO DEL DIBUJO</Text>
    <Choices<FormSex> label="Cuerpo" options={[{ value: 'm', label: 'Hombre' }, { value: 'f', label: 'Mujer' }]} value={sex} onChange={(v) => { setSex(v); setError(''); }}/>
    {MEASURE_FIELDS.map((f) => <View key={f.key} style={s.field}>
      <AppInput label={`${f.label} (cm)${f.optional ? ' · opcional' : ''}`} value={values[f.key] ?? ''} onChangeText={(v) => { setValues((x) => ({ ...x, [f.key]: v })); setError(''); }} keyboardType="decimal-pad" maxLength={6}/>
      <Text style={s.how}>{f.how}</Text>
    </View>)}
    {first ? <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: adult }} accessibilityLabel="Tengo 18 años o más" onPress={() => { setAdult(!adult); setError(''); }} style={s.check}>
      <Ionicons name={adult ? 'checkbox' : 'square-outline'} size={24} color={adult ? colors.blue : colors.secondary}/><Text style={s.checkText}>Tengo 18 años o más</Text>
    </Pressable> : null}
    {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    <ActionButton loading={busy} onPress={() => void save()}>{first ? 'Crear mi figura' : 'Guardar'}</ActionButton>
  </Sheet>;
}

const s = themed(() => StyleSheet.create({
  copy: { color: colors.secondary, fontSize: 14, lineHeight: 20 }, field: { gap: 5 }, how: { color: colors.secondary, fontSize: 12, lineHeight: 17 },
  check: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 44 }, checkText: { color: colors.text, fontSize: 14, fontWeight: '600' },
  error: { color: colors.red, fontSize: 13 },
}));
