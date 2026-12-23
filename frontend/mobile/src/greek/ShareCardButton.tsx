import { useState, type RefObject } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { captureRef } from 'react-native-view-shot';
import * as Sharing from 'expo-sharing';
import { ActionButton } from '@/components/ActionButton';
import type { CardRef } from '@/share/cards';
import { colors, themed } from '@/theme/colors';

/** Convierte la tarjeta en una imagen de 1080 × 1920 y abre "Compartir" del teléfono. */
export function ShareCardButton({ card, label = 'Compartir imagen' }: { card: RefObject<CardRef | null>; label?: string }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function share() {
    if (!card.current) return;
    setBusy(true); setError('');
    try {
      const uri = await captureRef(card as never, { format: 'png', quality: 1, width: 1080, height: 1920, result: 'tmpfile' });
      if (!(await Sharing.isAvailableAsync())) { setError('Compartir no está disponible en este dispositivo.'); return; }
      await Sharing.shareAsync(uri, { mimeType: 'image/png', dialogTitle: 'Compartir', UTI: 'public.png' });
    } catch { setError('No se pudo crear la imagen. Intenta de nuevo.'); } finally { setBusy(false); }
  }
  return <View style={s.wrap}>{error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}<ActionButton loading={busy} onPress={() => void share()}>{label}</ActionButton></View>;
}
const s = themed(() => StyleSheet.create({ wrap: { gap: 8 }, error: { color: colors.red, fontSize: 13 } }));
