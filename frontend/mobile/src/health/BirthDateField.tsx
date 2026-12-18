import { useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { colors, themed } from '@/theme/colors';

/**
 * Fecha de nacimiento con el calendario nativo (rueda en iPhone, calendario en Android). Mantiene el contrato de texto
 * "dd/mm/aaaa" del formulario. Si el binario aún no trae el módulo nativo (app instalada antes de agregarlo), cae al
 * campo de texto para no romper.
 */
type PickerModule = typeof import('@react-native-community/datetimepicker');
let picker: PickerModule | null = null;
try { picker = require('@react-native-community/datetimepicker') as PickerModule; } catch { picker = null; }
export const nativeDatePickerAvailable = () => picker !== null;

const pad = (n: number) => String(n).padStart(2, '0');
export const toBirthText = (d: Date) => `${pad(d.getDate())}/${pad(d.getMonth() + 1)}/${d.getFullYear()}`;
export function fromBirthText(t: string): Date | null {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(t.trim());
  if (!m) return null;
  const d = new Date(+m[3]!, +m[2]! - 1, +m[1]!, 12);
  return d.getMonth() === +m[2]! - 1 ? d : null;
}
const longDate = (d: Date) => d.toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' });

export function BirthDateField({ value, onChange, now = new Date() }: { value: string; onChange: (t: string) => void; now?: Date }) {
  const current = fromBirthText(value);
  const fallback = new Date(now.getFullYear() - 25, 0, 1, 12);
  const [draft, setDraft] = useState<Date>(current ?? fallback);
  const [open, setOpen] = useState(false);
  const min = new Date(now.getFullYear() - 100, 0, 1);

  function choose() {
    if (!picker) return;
    if (Platform.OS === 'android') {
      picker.DateTimePickerAndroid.open({
        value: current ?? fallback, mode: 'date', maximumDate: now, minimumDate: min,
        onChange: (e, d) => { if (e.type === 'set' && d) onChange(toBirthText(d)); },
      });
      return;
    }
    setDraft(current ?? fallback); setOpen(true);
  }

  const Picker = picker?.default;
  return <View style={s.wrap}>
    <Text style={s.label}>Fecha de nacimiento</Text>
    <Pressable accessibilityRole="button" accessibilityLabel={current ? `Fecha de nacimiento: ${longDate(current)}. Cambiar` : 'Elegir fecha de nacimiento'} onPress={choose} style={s.field}>
      <MaterialCommunityIcons name="calendar-month-outline" size={20} color={colors.accentText}/>
      <Text style={[s.value, !current && s.placeholder]}>{current ? longDate(current) : 'Elegir fecha'}</Text>
      {current ? <Pressable accessibilityRole="button" accessibilityLabel="Quitar fecha de nacimiento" hitSlop={10} onPress={() => onChange('')}>
        <MaterialCommunityIcons name="close-circle" size={18} color={colors.muted}/>
      </Pressable> : null}
    </Pressable>
    {Picker && Platform.OS === 'ios' ? <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
      <Pressable style={s.backdrop} onPress={() => setOpen(false)} accessibilityLabel="Cerrar"/>
      <View style={s.sheet}>
        <View style={s.sheetBar}>
          <Pressable accessibilityRole="button" onPress={() => setOpen(false)}><Text style={s.cancel}>Cancelar</Text></Pressable>
          <Text style={s.sheetTitle}>Fecha de nacimiento</Text>
          <Pressable accessibilityRole="button" onPress={() => { onChange(toBirthText(draft)); setOpen(false); }}><Text style={s.done}>Listo</Text></Pressable>
        </View>
        <Picker value={draft} mode="date" display="spinner" locale="es-MX" maximumDate={now} minimumDate={min}
          themeVariant="dark" textColor={colors.text} onChange={(_e, d) => { if (d) setDraft(d); }}/>
      </View>
    </Modal> : null}
  </View>;
}

const s = themed(() => StyleSheet.create({
  wrap: { gap: 7 },
  label: { color: colors.secondary, fontSize: 11, fontWeight: '700' },
  field: { minHeight: 46, flexDirection: 'row', alignItems: 'center', gap: 10, borderRadius: 12, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceRaised, paddingHorizontal: 13 },
  value: { flex: 1, color: colors.text, fontSize: 14 },
  placeholder: { color: colors.muted },
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)' },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingBottom: 30 },
  sheetBar: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 18, paddingVertical: 14, borderBottomWidth: 1, borderBottomColor: colors.border },
  sheetTitle: { color: colors.text, fontSize: 15, fontWeight: '800' },
  cancel: { color: colors.secondary, fontSize: 15, fontWeight: '600' },
  done: { color: colors.accentText, fontSize: 15, fontWeight: '800' },
}));
