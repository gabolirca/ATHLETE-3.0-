import { useState } from 'react';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { ActionButton } from '@/components/ActionButton';
import { AppInput } from '@/components/AppInput';
import { Screen } from '@/components/Screen';
import { Title } from '@/components/Typography';
import { useOptionalAccount } from '@/account/AccountProvider';
import { DeleteAccountError, deleteAccount, requestAccountDeletion, DELETE_ACCOUNT_URL, PRIVACY_URL } from '@/account/deleteAccount';
import { colors, themed } from '@/theme/colors';

const WORD = 'BORRAR';
const GONE = [
  'Tus entrenamientos, series, récords y racha',
  'Tus rutinas y programas (también el híbrido y la natación)',
  'Tus comidas, metas y plan de alimentación',
  'Tus medidas, peso y ficha de salud',
];

/** Eliminar mi cuenta: explica qué se borra, pide escribir BORRAR y borra en el servidor y en el teléfono. */
export default function DeleteAccountScreen() {
  const router = useRouter();
  const account = useOptionalAccount();
  const email = account?.auth?.status === 'signed_in' ? account.auth.user.email : null;
  const [typed, setTyped] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [mustRequest, setMustRequest] = useState(false);
  const [requested, setRequested] = useState(false);

  async function confirm() {
    setBusy(true); setError('');
    try { await deleteAccount(); router.replace('/erase'); }
    catch (e) {
      setError(e instanceof Error ? e.message : 'No se pudo borrar la cuenta.'); setBusy(false);
      if (e instanceof DeleteAccountError && e.code === 'FORBIDDEN') setMustRequest(true);
    }
  }

  async function request() {
    setBusy(true); setError('');
    try { await requestAccountDeletion(); setRequested(true); }
    catch (e) { setError(e instanceof Error ? e.message : 'No se pudo enviar la solicitud.'); }
    finally { setBusy(false); }
  }

  return <Screen>
    <Pressable accessibilityRole="button" accessibilityLabel="Regresar" hitSlop={12} onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}><Text style={s.back}>‹ Regresar</Text></Pressable>
    <Title>Eliminar mi cuenta</Title>
    <Text style={s.body}>Se borra para siempre la cuenta {email ? <Text style={s.bold}>{email}</Text> : 'con la que entraste'} y todo lo que guardaste en ATHLETE:</Text>
    <View style={s.list}>{GONE.map((t) => <View key={t} style={s.item}><Ionicons name="close-circle" size={18} color={colors.red}/><Text style={s.itemText}>{t}</Text></View>)}</View>
    <Text style={s.hint}>Tus mensajes de chat dejan de verse y se conservan bloqueados 6 meses por si hay un reporte; después se eliminan solos.</Text>
    <Text style={s.hint}>Si tienes una suscripción, cancélala en Apple o Google: borrar la cuenta no la cancela. Si después quieres volver, puedes crear una cuenta nueva desde cero.</Text>
    <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(PRIVACY_URL)}><Text style={s.link}>Leer el aviso de privacidad</Text></Pressable>
    <AppInput label={`Escribe ${WORD} para confirmar`} value={typed} onChangeText={setTyped} autoCapitalize="characters" autoCorrect={false} maxLength={10}/>
    {requested ? <Text accessibilityRole="alert" style={s.ok}>✓ Recibimos tu solicitud. Borramos la cuenta y todos sus datos en máximo 30 días y te avisamos a {email ?? 'tu correo'}.</Text>
      : error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    {mustRequest && !requested ? <>
      <ActionButton onPress={() => void request()} loading={busy}>Solicitar el borrado de mi cuenta</ActionButton>
      <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(DELETE_ACCOUNT_URL)}><Text style={s.link}>Ver cómo borramos tu cuenta</Text></Pressable>
    </> : !requested ? <ActionButton onPress={() => void confirm()} loading={busy} disabled={typed.trim().toUpperCase() !== WORD || !email}>Eliminar mi cuenta para siempre</ActionButton> : null}
    {!email ? <Text style={s.hint}>Entra a tu cuenta para poder borrarla.</Text> : null}
  </Screen>;
}

const s = themed(() => StyleSheet.create({
  back: { color: colors.accentText, fontSize: 15, fontWeight: '700' },
  body: { color: colors.text, fontSize: 15, lineHeight: 22 }, bold: { fontWeight: '800' },
  list: { gap: 8, padding: 14, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  item: { flexDirection: 'row', gap: 10, alignItems: 'center' }, itemText: { color: colors.text, fontSize: 14, flex: 1 },
  hint: { color: colors.secondary, fontSize: 13, lineHeight: 19 },
  link: { color: colors.accentText, fontSize: 14, fontWeight: '700' },
  error: { color: colors.red, fontSize: 13, lineHeight: 18 },
  ok: { color: colors.green, fontSize: 13, lineHeight: 18, fontWeight: '700' },
}));
