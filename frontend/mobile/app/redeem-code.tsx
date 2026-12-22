import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { ActionButton } from '@/components/ActionButton';
import { Card } from '@/components/Card';
import { Screen } from '@/components/Screen';
import { Eyebrow, Title } from '@/components/Typography';
import { call } from '@/account/rpc';
import { useOptionalAccount } from '@/account/AccountProvider';
import { useFullVersion } from '@/plan/fullVersion';
import { cleanCode } from '@/plan/codes';
import { colors, themed } from '@/theme/colors';
import { displayBold } from '@/theme/fonts';

type Redeemed = { code: string; discountPercent: number | null; trialDays: number | null; by: string | null };


/** Canjear el código de un atleta o de una promoción: días de prueba de la versión completa y/o descuento. */
export default function RedeemCodeScreen() {
  const router = useRouter();
  const account = useOptionalAccount();
  const signedIn = account?.auth?.status === 'signed_in';
  const plan = useFullVersion();
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState<Redeemed | null>(null);

  async function redeem() {
    if (code.length < 4) { setError('Escribe el código completo.'); return; }
    setBusy(true); setError('');
    try {
      const r = await call<Redeemed>('redeem_referral_code', { p_code: code }, {
        NOT_FOUND: 'Ese código no existe o ya venció. Revisa que esté bien escrito.',
        VALIDATION_FAILED: 'Tu cuenta ya usó un código. Solo se puede canjear uno por cuenta.',
        RATE_LIMITED: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.',
      });
      setDone(r);
      void plan.refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo canjear. Intenta de nuevo.');
    } finally { setBusy(false); }
  }

  return <Screen>
    <Pressable accessibilityRole="button" accessibilityLabel="Regresar" onPress={() => router.back()} hitSlop={10}><Text style={s.back}>‹ Regresar</Text></Pressable>
    <View><Eyebrow>CÓDIGO DE ATLETA</Eyebrow><Title>Canjear código</Title></View>
    {!signedIn ? <Card><Text style={s.copy}>Inicia sesión para canjear un código: se guarda en tu cuenta.</Text>
      <ActionButton onPress={() => router.push('/account/login' as never)}>Iniciar sesión</ActionButton></Card>
    : done ? <Card accent={colors.green}>
      <View style={s.row}><Ionicons name="checkmark-circle" size={28} color={colors.green}/><Text style={s.big}>¡Listo!</Text></View>
      <Text style={s.copy}>Canjeaste <Text style={s.strong}>{done.code}</Text>{done.by ? `, de ${done.by}` : ''}.</Text>
      {done.trialDays ? <Text style={s.copy}>Tienes <Text style={s.strong}>{done.trialDays} días</Text> de la versión completa.</Text> : null}
      {done.discountPercent ? <Text style={s.copy}>Tu descuento de <Text style={s.strong}>{done.discountPercent}%</Text> se aplicará cuando contrates el plan.</Text> : null}
      <ActionButton onPress={() => router.replace('/plan' as never)}>Ver mi plan</ActionButton>
    </Card>
    : <Card>
      <Text style={s.copy}>Si un atleta o tu coach te compartió un código, escríbelo aquí. Solo se puede usar un código por cuenta.</Text>
      <TextInput accessibilityLabel="Código" value={code} onChangeText={(v) => { setCode(cleanCode(v)); setError(''); }} placeholder="Ej. GABO10"
        placeholderTextColor={colors.secondary} autoCapitalize="characters" autoCorrect={false} maxLength={24} style={s.input} returnKeyType="done" onSubmitEditing={() => void redeem()}/>
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      <ActionButton loading={busy} disabled={!code} onPress={() => void redeem()}>Canjear</ActionButton>
    </Card>}
  </Screen>;
}

const s = themed(() => StyleSheet.create({
  back: { color: colors.accentText, fontSize: 14, fontWeight: '700' },
  copy: { color: colors.secondary, fontSize: 14, lineHeight: 21 },
  strong: { color: colors.text, fontWeight: '800' },
  input: { minHeight: 58, borderRadius: 15, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surface, paddingHorizontal: 16, color: colors.text,
    fontSize: 22, letterSpacing: 3, ...displayBold, textAlign: 'center' },
  error: { color: colors.red, fontSize: 13 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  big: { color: colors.text, fontSize: 26, ...displayBold },
}));
