import { useCallback, useRef, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { Pressable, Share, StyleSheet, Text, TextInput, View } from 'react-native';
import { useOptionalAccount } from '@/account/AccountProvider';
import { ActionButton } from '@/components/ActionButton';
import { Card } from '@/components/Card';
import { EmptyState } from '@/components/EmptyState';
import { Screen } from '@/components/Screen';
import { Title } from '@/components/Typography';
import { DuelCardView } from '@/greek/cards';
import { cleanDuelCode, duelApi, type Duel } from '@/greek/duelApi';
import { duelCard } from '@/greek/greek';
import { ShareCardButton } from '@/greek/ShareCardButton';
import { useGreek } from '@/greek/useGreek';
import type { CardRef } from '@/share/cards';
import { colors, themed } from '@/theme/colors';
import { display, displayBold } from '@/theme/fonts';

const POLL_MS = 5000;

/** Duelo con alguien de tu gym: uno enseña un código, el otro lo acepta y cada quien comparte la imagen. Sin chat. */
export default function DuelScreen() {
  const router = useRouter();
  const signedIn = useOptionalAccount()?.auth?.status === 'signed_in';
  const { data, figure } = useGreek();
  const ref = useRef<CardRef>(null);
  const [duel, setDuel] = useState<Duel | null>(null);
  const [code, setCode] = useState('');
  const [busy, setBusy] = useState<'create' | 'accept' | 'close' | null>(null);
  const [error, setError] = useState('');
  const waiting = duel !== null && !duel.rival;

  // Retoma el duelo abierto y, mientras se espera, revisa si ya lo aceptaron. Solo con esta pantalla a la vista.
  useFocusEffect(useCallback(() => {
    if (!signedIn) return;
    let alive = true;
    const check = () => duelApi.mine().then((d) => { if (alive && (d || waiting)) setDuel((now) => (now && !now.mine ? now : d)); }).catch(() => undefined);
    void check();
    const timer = waiting ? setInterval(() => void check(), POLL_MS) : null;
    return () => { alive = false; if (timer) clearInterval(timer); };
  }, [signedIn, waiting]));

  async function run(kind: 'create' | 'accept' | 'close', action: () => Promise<Duel | null>) {
    setBusy(kind); setError('');
    try { setDuel(await action()); setCode(''); } catch (cause) { setError(cause instanceof Error ? cause.message : 'No se pudo completar. Intenta de nuevo.'); } finally { setBusy(null); }
  }

  const back = <Pressable accessibilityRole="button" accessibilityLabel="Regresar" onPress={() => router.back()} hitSlop={10}><Text style={s.back}>‹ Regresar</Text></Pressable>;
  if (!signedIn) return <Screen>{back}<Title>Duelo</Title><Card><Text style={s.copy}>Inicia sesión para retar a alguien de tu gym.</Text><ActionButton onPress={() => router.push('/account/login' as never)}>Iniciar sesión</ActionButton></Card></Screen>;
  if (!data) return <Screen>{back}<Title>Duelo</Title></Screen>;
  if (!data.prefs || !figure) return <Screen>{back}<Title>Duelo</Title><EmptyState title="Primero crea tu figura" detail="Con ella vas a competir." action="Crear mi figura" onAction={() => router.replace('/greek' as never)}/></Screen>;
  const mine = duelCard(data.prefs, figure, data);
  const errorText = error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null;
  const close = (label: string) => <ActionButton secondary loading={busy === 'close'} onPress={() => void run('close', async () => { await duelApi.close(duel!.code); return null; })}>{label}</ActionButton>;

  if (duel?.rival) return <Screen>{back}<Title>Duelo</Title>
    <View style={s.preview}><DuelCardView ref={ref} me={duel.me} rival={duel.rival}/></View>
    <ShareCardButton card={ref}/>{errorText}
    {close('Terminar duelo')}
    <Text style={s.note}>Se borra solo a las 24 horas de crear el código.</Text>
  </Screen>;
  if (duel) return <Screen>{back}<Title>Duelo</Title>
    <Card><Text style={s.copy}>Tu rival abre Duelo en su app y escribe este código:</Text>
      <Text style={s.code} selectable accessibilityLabel={`Código ${duel.code.split('').join(' ')}`}>{duel.code}</Text>
      <Text style={s.copy}>Esperando a tu rival. Vence en 24 horas.</Text>
      <ActionButton onPress={() => void Share.share({ message: `Te reto en ATHLETE. Entra a Tu forma griega, abre Duelo y escribe el código ${duel.code}` }).catch(() => undefined)}>Enviar código</ActionButton></Card>
    {errorText}{close('Cancelar')}
  </Screen>;
  return <Screen>{back}<Title>Duelo</Title>
    <Text style={s.copy}>Reta a alguien de tu gym y compartan la imagen. Verá tu nombre, tu figura, tu nivel y tu racha. No verá tus medidas ni tu peso.</Text>
    <ActionButton loading={busy === 'create'} onPress={() => void run('create', () => duelApi.create(mine))}>Crear código</ActionButton>
    <Card><Text style={s.label}>¿Te pasaron un código?</Text>
      <TextInput accessibilityLabel="Código del duelo" value={code} onChangeText={(v) => { setCode(cleanDuelCode(v)); setError(''); }} placeholder="Ej. K7P4QX" placeholderTextColor={colors.secondary} autoCapitalize="characters" autoCorrect={false} style={s.input}/>
      <ActionButton secondary loading={busy === 'accept'} disabled={code.length < 6} onPress={() => void run('accept', () => duelApi.accept(code, mine))}>Aceptar duelo</ActionButton></Card>
    {errorText}
  </Screen>;
}

const s = themed(() => StyleSheet.create({
  back: { color: colors.accentText, fontSize: 14, fontWeight: '700' }, copy: { color: colors.secondary, fontSize: 14, lineHeight: 21 }, label: { color: colors.text, fontSize: 15, fontWeight: '700' },
  code: { color: colors.amber, fontSize: 56, lineHeight: 62, letterSpacing: 6, textAlign: 'center', ...display }, preview: { alignItems: 'center' }, note: { color: colors.secondary, fontSize: 12, textAlign: 'center' },
  input: { minHeight: 58, borderRadius: 15, borderWidth: 1, borderColor: colors.border, backgroundColor: colors.surfaceRaised, paddingHorizontal: 16, color: colors.text, fontSize: 24, letterSpacing: 5, textAlign: 'center', ...displayBold },
  error: { color: colors.red, fontSize: 13 },
}));
