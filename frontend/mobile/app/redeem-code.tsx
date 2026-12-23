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
import { cleanCode } from '@/plan/codes';
import { colors, themed } from '@/theme/colors';
import { displayBold } from '@/theme/fonts';

type Redeemed = { code: string; by: string | null };


/** Código de quien te invitó: solo lo registra (para la comisión del atleta). No desbloquea funciones: Apple 3.1.1. */
export default function RedeemCodeScreen() {
  const router = useRouter();
  const account = useOptionalAccount();
  const signedIn = account?.auth?.status === 'signed_in';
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
        VALIDATION_FAILED: 'Tu cuenta ya tiene un código guardado.',
        RATE_LIMITED: 'Demasiados intentos. Espera unos minutos e inténtalo de nuevo.',
      });
      setDone(r);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'No se pudo guardar. Intenta de nuevo.');
    } finally { setBusy(false); }
  }

  return <Screen>
    <Pressable accessibilityRole="button" accessibilityLabel="Regresar" onPress={() => router.back()} hitSlop={10}><Text style={s.back}>‹ Regresar</Text></Pressable>
    <View><Eyebrow>CÓDIGO DE ATLETA</Eyebrow><Title>¿Quién te invitó?</Title></View>
    {!signedIn ? <Card><Text style={s.copy}>Inicia sesión para guardar en tu cuenta quién te invitó.</Text>
      <ActionButton onPress={() => router.push('/account/login' as never)}>Iniciar sesión</ActionButton></Card>
    : done ? <Card accent={colors.green}>
      <View style={s.row}><Ionicons name="checkmark-circle" size={28} color={colors.green}/><Text style={s.big}>¡Listo!</Text></View>
      <Text style={s.copy}>Guardamos que te invitó <Text style={s.strong}>{done.by ?? done.code}</Text>. ¡Gracias por apoyar a tu atleta!</Text>
      <ActionButton onPress={() => router.back()}>Listo</ActionButton>
    </Card>
    : <Card>
      <Text style={s.copy}>Si un atleta o tu coach te compartió su código, escríbelo aquí para que sepamos que vienes de su parte. Solo se guarda uno por cuenta.</Text>
      <TextInput accessibilityLabel="Código" value={code} onChangeText={(v) => { setCode(cleanCode(v)); setError(''); }} placeholder="Ej. GABO10"
        placeholderTextColor={colors.secondary} autoCapitalize="characters" autoCorrect={false} maxLength={24} style={s.input} returnKeyType="done" onSubmitEditing={() => void redeem()}/>
      {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
      <ActionButton loading={busy} disabled={!code} onPress={() => void redeem()}>Guardar</ActionButton>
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
