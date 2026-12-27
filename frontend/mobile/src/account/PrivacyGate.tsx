import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { Ionicons } from '@expo/vector-icons';
import * as SecureStore from 'expo-secure-store';
import { Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { ActionButton } from '@/components/ActionButton';
import { Screen } from '@/components/Screen';
import { Title } from '@/components/Typography';
import { useOptionalAccount } from '@/account/AccountProvider';
import { PRIVACY_URL } from '@/account/deleteAccount';
import { call } from '@/account/rpc';
import { PushRegistrar } from '@/push/PushRegistrar';
import { colors, themed } from '@/theme/colors';

/** Versión del aviso publicado. Si cambia el texto del aviso, se sube y la app vuelve a pedir la aceptación. */
export const PRIVACY_VERSION = 'athlete-v2-2026-12-26';
const cacheKey = (userId: string) => `athlete3.privacy.${userId.replace(/[^a-zA-Z0-9]/g, '')}.${PRIVACY_VERSION.replace(/[^a-zA-Z0-9]/g, '')}`;

type State = 'checking' | 'needed' | 'ok';

/**
 * Pide aceptar el aviso de privacidad una vez por cuenta y versión (LFPDPPP: los datos de salud son sensibles y
 * requieren consentimiento expreso, aquí con la sesión de la cuenta). La aceptación queda en el servidor con fecha;
 * en el teléfono se recuerda para no preguntar cada vez ni bloquear sin internet.
 * Sin cuenta (todo en el teléfono) no se pide: no hay datos en el servidor.
 */
export function PrivacyGate({ children }: { children: ReactNode }) {
  const account = useOptionalAccount();
  const userId = account?.auth?.status === 'signed_in' ? account.auth.user.id : null;
  const [state, setState] = useState<State>('checking');

  useEffect(() => {
    if (!userId) { setState('ok'); return; }
    let active = true;
    setState('checking');
    void (async () => {
      const cached = await SecureStore.getItemAsync(cacheKey(userId)).catch(() => null);
      if (cached) { if (active) setState('ok'); return; }
      try {
        const r = await call<{ accepted: boolean }>('privacy_status', { p_version: PRIVACY_VERSION });
        if (r.accepted) await SecureStore.setItemAsync(cacheKey(userId), '1').catch(() => undefined);
        if (active) setState(r.accepted ? 'ok' : 'needed');
      } catch {
        // Sin red: no bloquear el entrenamiento (la app funciona sin internet). No se guarda en caché, así que se
        // vuelve a revisar al abrir la app; y el servidor rechaza la ficha de salud sin consentimiento.
        if (active) setState('ok');
      }
    })();
    return () => { active = false; };
  }, [userId]);

  const accept = useCallback(async () => {
    await call('accept_privacy', { p_version: PRIVACY_VERSION, p_health_data: true });
    if (userId) await SecureStore.setItemAsync(cacheKey(userId), '1').catch(() => undefined);
    setState('ok');
  }, [userId]);

  if (state === 'needed') return <PrivacyConsent onAccept={accept} onSignOut={() => void account?.signOut()}/>;
  return <>{state === 'ok' && userId ? <PushRegistrar/> : null}{children}</>;
}

function Check({ on, onToggle, label }: { on: boolean; onToggle: () => void; label: string }) {
  return <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: on }} accessibilityLabel={label} onPress={onToggle} style={s.check}>
    <Ionicons name={on ? 'checkbox' : 'square-outline'} size={24} color={on ? colors.blue : colors.secondary}/>
    <Text style={s.checkText}>{label}</Text>
  </Pressable>;
}

export function PrivacyConsent({ onAccept, onSignOut }: { onAccept: () => Promise<void>; onSignOut: () => void }) {
  const [aviso, setAviso] = useState(false);
  const [salud, setSalud] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  return <Screen>
    <Title>Tu privacidad</Title>
    <Text style={s.body}>Antes de seguir, lee cómo cuidamos tus datos. Lo más importante:</Text>
    <View style={s.list}>
      {[
        ['barbell-outline', 'Guardamos tus entrenamientos, rutinas y progreso para mostrártelos en tus teléfonos.'],
        ['heart-outline', 'Tu peso, medidas, ficha de salud y alimentación son datos de salud: solo los ves tú y el coach o nutriólogo que vincules.'],
        ['camera-outline', 'Las fotos de comida se analizan y se descartan: no las guardamos.'],
        ['close-circle-outline', 'No vendemos tus datos ni los usamos para publicidad.'],
        ['trash-outline', 'Puedes borrar tu cuenta desde Ajustes cuando quieras. Tus mensajes de chat se conservan bloqueados 6 meses.'],
      ].map(([icon, text]) => <View key={text} style={s.item}><Ionicons name={icon as never} size={20} color={colors.accentText}/><Text style={s.itemText}>{text}</Text></View>)}
    </View>
    <Pressable accessibilityRole="link" onPress={() => void Linking.openURL(PRIVACY_URL).catch(() => undefined)}><Text style={s.link}>Leer el aviso de privacidad completo</Text></Pressable>
    <Check on={aviso} onToggle={() => setAviso(!aviso)} label="Leí y acepto el aviso de privacidad"/>
    <Check on={salud} onToggle={() => setSalud(!salud)} label="Autorizo que se guarden mis datos de salud (peso, medidas, ficha de salud y alimentación) para las funciones de la app"/>
    {error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null}
    <ActionButton disabled={!aviso || !salud} loading={busy} onPress={() => { setBusy(true); setError(''); onAccept().catch(() => { setError('No se pudo guardar tu aceptación. Revisa tu conexión e intenta de nuevo.'); setBusy(false); }); }}>Aceptar y continuar</ActionButton>
    <Pressable accessibilityRole="button" onPress={onSignOut}><Text style={s.secondary}>No acepto, salir de mi cuenta</Text></Pressable>
  </Screen>;
}

const s = themed(() => StyleSheet.create({
  body: { color: colors.text, fontSize: 15, lineHeight: 22 },
  list: { gap: 12, padding: 14, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  item: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' }, itemText: { color: colors.text, fontSize: 14, lineHeight: 20, flex: 1 },
  link: { color: colors.accentText, fontSize: 14, fontWeight: '700' },
  check: { flexDirection: 'row', gap: 10, alignItems: 'flex-start', paddingVertical: 4 },
  checkText: { color: colors.text, fontSize: 14, lineHeight: 20, flex: 1 },
  error: { color: colors.red, fontSize: 13, lineHeight: 18 },
  secondary: { color: colors.secondary, fontSize: 14, fontWeight: '700', textAlign: 'center', paddingVertical: 8 },
}));
