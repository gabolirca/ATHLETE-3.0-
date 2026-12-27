import { useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'expo-router';
import { Image, Linking, Platform, Pressable, StyleSheet, Text, TextInput, type TextInputInstance, View } from 'react-native';
import Svg, { Defs, Path, RadialGradient, Rect, Stop } from 'react-native-svg';
import { Ionicons } from '@expo/vector-icons';
import { ActionButton } from '@/components/ActionButton';
import { Ring } from '@/components/Loading';
import { AppInput } from '@/components/AppInput';
import { Screen } from '@/components/Screen';
import { useAccount } from '@/account/AccountProvider';
import { PRIVACY_URL, TERMS_URL } from '@/account/deleteAccount';
import { appleEnabled, googleEnabled } from '@/account/socialSignIn';
import { BRAND, BRAND_COLOR, MARK_RATIO } from '@/brand/assets';
import { setPendingPassword } from '@/account/pendingPassword';
import { display, displayBold } from '@/theme/fonts';
import { colors, themeMode, themed } from '@/theme/colors';

type Step = 'password' | 'email' | 'code';
const CODE_LENGTH = 6;
const RESEND_SECONDS = 45;

/**
 * Entrar a ATHLETE (misma estructura que Mundo Fit). Arriba la marca; luego Apple (solo iOS) y Google con el mismo peso (Apple lo exige), y abajo
 * correo + contraseña. La primera vez (o si olvidó la contraseña) entra con un código de 6 dígitos al correo y,
 * al verificarlo, crea su contraseña.
 *
 * Los campos de texto son NO controlados (defaultValue + onChangeText): en iOS 27, devolver `value` al campo nativo
 * en cada tecla hacía que el teclado recalculara su estado (se perdía lo escrito o se quedaban activas las mayúsculas).
 */
export default function LoginScreen({ embedded = false, onSkip }: { embedded?: boolean; onSkip?: () => void } = {}) {
  const router = useRouter();
  // Como pantalla inicial (WelcomeGate) no hay a dónde regresar: al entrar, la app cambia sola a sus pantallas.
  const done = () => { if (!embedded) router.back(); };
  const account = useAccount();
  const [step, setStep] = useState<Step>('password');
  const [forgot, setForgot] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [social, setSocial] = useState<'apple' | 'google' | null>(null);
  const [apple, setApple] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const google = googleEnabled();

  useEffect(() => {
    let alive = true;
    void appleEnabled().then((on) => { if (alive) setApple(on); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    if (step !== 'code' || resendIn <= 0) return;
    const t = setTimeout(() => setResendIn((n) => n - 1), 1000);
    return () => clearTimeout(t);
  }, [step, resendIn]);

  function go(next: Step, isForgot = forgot) { setStep(next); setForgot(isForgot); setError(null); setCode(''); }

  async function withProvider(provider: 'apple' | 'google') {
    if (busy || social) return;
    setSocial(provider); setError(null);
    const r = await account.signInWithProvider(provider);
    setSocial(null);
    if (r.ok) done();
    else if (r.message) setError(r.message);
  }

  async function signIn() {
    if (busy) return;
    setBusy(true); setError(null);
    const message = await account.signInWithPassword(email, password);
    setBusy(false);
    if (message) setError(message);
    else done();
  }

  async function sendCode() {
    if (busy) return;
    setBusy(true); setError(null);
    const message = await account.requestCode(email);
    setBusy(false);
    if (message) { setError(message); return; }
    setCode(''); setResendIn(RESEND_SECONDS); setStep('code');
  }

  async function verify() {
    if (busy) return;
    setBusy(true); setError(null);
    const r = await account.verifyCode(email, code);
    setBusy(false);
    if (!r.ok) { setError(r.message); return; }
    if (r.needsPassword || forgot) {
      const mode = forgot ? 'reset' : 'create';
      if (embedded) setPendingPassword(mode);
      else router.replace({ pathname: '/account/password', params: { mode } } as never);
    } else done();
  }

  const showSocial = apple || google;
  const errorText = error ? <Text accessibilityRole="alert" style={s.error}>{error}</Text> : null;

  return <Screen>
    {step === 'password' ? <>
      {embedded ? null : <BackButton onPress={() => (router.canGoBack() ? router.back() : router.replace('/'))}/>}
      <BrandHeader compact={!embedded}/>

      {showSocial ? <View style={s.social}>
        {apple ? <AppleButton disabled={social !== null} onPress={() => void withProvider('apple')}/> : null}
        {google ? <GoogleButton loading={social === 'google'} disabled={social !== null} onPress={() => void withProvider('google')}/> : null}
        <View style={s.orRow}><View style={s.orLine}/><Text style={s.orText}>o con tu correo</Text><View style={s.orLine}/></View>
      </View> : null}

      <View style={s.form}>
        <AppInput key="email" label="Correo" accessibilityLabel="Correo electrónico" defaultValue={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} spellCheck={false} autoComplete="email" placeholder="tu@correo.com" style={s.input}/>
        <View>
          <AppInput key="password" label="Contraseña" defaultValue={password} onChangeText={setPassword} secureTextEntry={!showPassword} autoCapitalize="none" autoCorrect={false} spellCheck={false} autoComplete="current-password" textContentType="password" placeholder="Tu contraseña" onSubmitEditing={() => void signIn()} style={[s.input, s.inputWithIcon]}/>
          <Pressable accessibilityRole="button" accessibilityLabel={showPassword ? 'Ocultar contraseña' : 'Mostrar contraseña'} onPress={() => setShowPassword((v) => !v)} hitSlop={6} style={s.eye}>
            <Ionicons name={showPassword ? 'eye-off-outline' : 'eye-outline'} size={20} color={colors.muted}/>
          </Pressable>
        </View>
        <Pressable accessibilityRole="button" onPress={() => go('email', true)} style={s.forgot}><Text style={s.link}>Olvidé mi contraseña</Text></Pressable>
        {errorText}
        <ActionButton onPress={() => void signIn()} loading={busy} disabled={email.trim() === '' || password === ''}>Entrar</ActionButton>
      </View>

      <View style={s.firstRow}>
        <Text style={s.muted}>¿Primera vez?</Text>
        <Pressable accessibilityRole="button" onPress={() => go('email', false)} hitSlop={8}><Text style={s.linkStrong}>Crea tu cuenta</Text></Pressable>
      </View>
      {onSkip ? <Pressable accessibilityRole="button" onPress={onSkip} hitSlop={8} style={s.skip}>
        <Text style={s.skipText}>Continuar sin cuenta</Text>
        <Text style={s.skipNote}>Tus entrenamientos se quedan solo en este teléfono</Text>
      </Pressable> : null}

      <Footer/>
    </> : null}

    {step === 'email' ? <>
      <BackButton onPress={() => go('password', false)}/>
      <StepHeader icon="mail-outline" title={forgot ? 'Recupera tu acceso' : 'Crea tu cuenta'}
        text={forgot ? 'Te mandamos un código para que entres y pongas una contraseña nueva.' : 'Te mandamos un código de 6 dígitos. Lo pones aquí, creas tu contraseña y listo: las siguientes veces entras con ella.'}/>
      <View style={s.form}>
        <AppInput key="email-code" label="Correo" accessibilityLabel="Correo electrónico" defaultValue={email} onChangeText={setEmail} keyboardType="email-address" autoCapitalize="none" autoCorrect={false} spellCheck={false} autoComplete="email" placeholder="tu@correo.com" style={s.input} onSubmitEditing={() => void sendCode()}/>
        {errorText}
        <ActionButton onPress={() => void sendCode()} loading={busy} disabled={email.trim() === ''}>Enviarme un código</ActionButton>
      </View>
      <Footer/>
    </> : null}

    {step === 'code' ? <>
      <BackButton onPress={() => go('email')}/>
      <StepHeader icon="mail-open-outline" title="Revisa tu correo"
        text={<>Te mandamos un código de 6 dígitos a <Text style={s.strong}>{email.trim().toLowerCase()}</Text>. Si no lo ves, busca en spam.</>}/>
      <View style={s.form}>
        <CodeBoxes value={code} onChange={setCode} onSubmit={() => void verify()}/>
        {errorText}
        <ActionButton onPress={() => void verify()} loading={busy} disabled={code.length < CODE_LENGTH}>Verificar</ActionButton>
        {resendIn > 0
          ? <Text style={[s.muted, s.center]}>Reenviar código en 0:{String(resendIn).padStart(2, '0')}</Text>
          : <Pressable accessibilityRole="button" onPress={() => void sendCode()} style={s.center}><Text style={[s.linkStrong, s.center]}>Reenviar código</Text></Pressable>}
      </View>
      {forgot ? null : <View style={s.tip}>
        <Ionicons name="lock-closed-outline" size={20} color={colors.amber}/>
        <Text style={[s.muted, s.flex]}>Solo la primera vez. Después de verificar creas tu contraseña y entras con ella, sin códigos.</Text>
      </View>}
      <Footer/>
    </> : null}
  </Screen>;
}

/** La "A" con un brillo azul detrás, el nombre y la frase. Como pantalla inicial va más grande. */
function BrandHeader({ compact }: { compact: boolean }) {
  const w = compact ? 120 : 176;
  return <View style={[s.brand, compact && s.brandCompact]}>
    <View pointerEvents="none" style={s.glow}>
      <Svg width={360} height={360}>
        <Defs>
          <RadialGradient id="athleteGlow" cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={BRAND_COLOR} stopOpacity={themeMode === 'light' ? 0.18 : 0.3}/>
            <Stop offset="1" stopColor={BRAND_COLOR} stopOpacity={0}/>
          </RadialGradient>
        </Defs>
        <Rect x={0} y={0} width={360} height={360} fill="url(#athleteGlow)"/>
      </Svg>
    </View>
    <Image source={BRAND.mark} style={{ width: w, height: w / MARK_RATIO }} resizeMode="contain" accessibilityLabel="Logo de ATHLETE"/>
    <Text accessibilityRole="header" style={s.brandName}>ATHLETE</Text>
    <Text style={s.tagline}>Entrena. Registra. Progresa.</Text>
  </View>;
}

function StepHeader({ icon, title, text }: { icon: keyof typeof Ionicons.glyphMap; title: string; text: ReactNode }) {
  return <View style={s.stepHeader}>
    <View style={s.stepIcon}><Ionicons name={icon} size={28} color={colors.accentText}/></View>
    <Text accessibilityRole="header" style={s.stepTitle}>{title}</Text>
    <Text style={s.body}>{text}</Text>
  </View>;
}

function BackButton({ onPress }: { onPress: () => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel="Regresar" onPress={onPress} hitSlop={8} style={s.back}>
    <Ionicons name="chevron-back" size={26} color={colors.text}/>
  </Pressable>;
}

/** 6 casillas sobre un solo campo invisible: así iOS ofrece el código del correo/SMS y Android lo pega completo. */
function CodeBoxes({ value, onChange, onSubmit }: { value: string; onChange: (v: string) => void; onSubmit: () => void }) {
  const ref = useRef<TextInputInstance>(null);
  const [focused, setFocused] = useState(true);
  const digits = value.split('');
  return <Pressable accessible={false} onPress={() => ref.current?.focus()} style={s.codeRow}>
    {Array.from({ length: CODE_LENGTH }, (_, i) => {
      const active = focused && i === Math.min(value.length, CODE_LENGTH - 1);
      return <View key={i} style={[s.codeBox, active && s.codeBoxActive]}>
        {digits[i] ? <Text style={s.codeDigit}>{digits[i]}</Text> : active ? <View style={s.caret}/> : null}
      </View>;
    })}
    <TextInput
      ref={ref}
      accessibilityLabel="Código"
      value={value}
      onChangeText={(t) => onChange(t.replace(/\D/g, '').slice(0, CODE_LENGTH))}
      onSubmitEditing={onSubmit}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      keyboardType="number-pad"
      textContentType="oneTimeCode"
      autoComplete="one-time-code"
      autoFocus
      maxLength={CODE_LENGTH}
      caretHidden
      style={s.hiddenInput}
    />
  </Pressable>;
}

/** Botón de Google según su guía de marca: fondo blanco, la "G" de colores y "Continuar con Google". */
function GoogleButton({ onPress, disabled, loading }: { onPress: () => void; disabled: boolean; loading: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityLabel="Continuar con Google" disabled={disabled} onPress={onPress} style={({ pressed }) => [s.google, (pressed || (disabled && !loading)) && s.pressed]}>
    {loading ? <Ring size={20} color="#1F1F1F"/> : <><GoogleG/><Text style={s.googleText}>Continuar con Google</Text></>}
  </Pressable>;
}

function GoogleG() {
  return <Svg width={20} height={20} viewBox="0 0 48 48">
    <Path fill="#EA4335" d="M24 9.5c3.5 0 6.6 1.2 9.1 3.6l6.8-6.8C35.8 2.4 30.3 0 24 0 14.6 0 6.6 5.4 2.7 13.3l7.9 6.1C12.5 13.6 17.8 9.5 24 9.5z"/>
    <Path fill="#4285F4" d="M46.1 24.5c0-1.6-.1-3.1-.4-4.5H24v9h12.4c-.5 2.9-2.2 5.3-4.6 6.9l7.4 5.7c4.3-4 6.9-9.9 6.9-17.1z"/>
    <Path fill="#FBBC05" d="M10.5 28.6c-.5-1.4-.8-3-.8-4.6s.3-3.2.8-4.6l-7.9-6.1C1 16.6 0 20.2 0 24s1 7.4 2.7 10.7l7.8-6.1z"/>
    <Path fill="#34A853" d="M24 48c6.5 0 11.9-2.1 15.9-5.8l-7.4-5.7c-2.1 1.4-4.8 2.3-8.5 2.3-6.2 0-11.5-4.2-13.4-9.9l-7.9 6.1C6.6 42.6 14.6 48 24 48z"/>
  </Svg>;
}

/** Botón oficial de Apple (lo exigen sus guías); se carga solo en iOS con Sign in with Apple activo. */
function AppleButton({ onPress, disabled }: { onPress: () => void; disabled: boolean }) {
  if (Platform.OS !== 'ios') return null;
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const Apple = require('expo-apple-authentication') as typeof import('expo-apple-authentication');
  return <View pointerEvents={disabled ? 'none' : 'auto'} style={disabled ? s.pressed : undefined}>
    <Apple.AppleAuthenticationButton
      buttonType={Apple.AppleAuthenticationButtonType.CONTINUE}
      buttonStyle={themeMode === 'light' ? Apple.AppleAuthenticationButtonStyle.BLACK : Apple.AppleAuthenticationButtonStyle.WHITE}
      cornerRadius={14}
      style={s.apple}
      onPress={onPress}
    />
  </View>;
}

function Footer() {
  return <View style={s.footer}>
    <Text style={s.legal}>Al continuar aceptas los{' '}
      <Text accessibilityRole="link" onPress={() => void Linking.openURL(TERMS_URL).catch(() => undefined)} style={s.legalLink}>Términos de uso</Text>{' '}y el{' '}
      <Text accessibilityRole="link" onPress={() => void Linking.openURL(PRIVACY_URL).catch(() => undefined)} style={s.legalLink}>Aviso de privacidad</Text>
    </Text>
    <Image source={require('../../assets/brand/by-lirca.png')} resizeMode="contain" accessibilityLabel="Hecho por LIRCA"
      style={[s.lirca, themeMode === 'light' ? { tintColor: colors.secondary } : null]}/>
  </View>;
}

const s = themed(() => StyleSheet.create({
  brand: { alignItems: 'center', gap: 10, paddingTop: 44, paddingBottom: 20 },
  brandCompact: { paddingTop: 0, paddingBottom: 0 },
  skip: { alignItems: 'center', gap: 2, paddingVertical: 12 },
  skipText: { color: colors.text, fontSize: 14, fontWeight: '700' },
  skipNote: { color: colors.muted, fontSize: 12 },
  glow: { position: 'absolute', top: -110, alignSelf: 'center' },
  brandName: { ...display, color: colors.text, fontSize: 42, lineHeight: 44, letterSpacing: 1, marginTop: 4 },
  tagline: { ...displayBold, color: colors.secondary, fontSize: 17, letterSpacing: 1.5, textAlign: 'center' },
  social: { gap: 10, marginTop: 36 },
  apple: { width: '100%', height: 46 },
  google: { height: 46, borderRadius: 14, backgroundColor: '#FFFFFF', borderWidth: 1, borderColor: '#DADCE0', flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 10 },
  googleText: { color: '#1F1F1F', fontSize: 17, fontWeight: '600' },
  pressed: { opacity: 0.6 },
  orRow: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  orLine: { flex: 1, height: StyleSheet.hairlineWidth, backgroundColor: colors.border },
  orText: { color: colors.muted, fontSize: 12 },
  form: { gap: 10, marginTop: 8 },
  input: { minHeight: 46, borderRadius: 14, fontSize: 15, paddingHorizontal: 16, backgroundColor: colors.surface },
  inputWithIcon: { paddingRight: 48 },
  eye: { position: 'absolute', right: 2, bottom: 3, width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  forgot: { alignSelf: 'flex-end', paddingVertical: 4 },
  link: { color: colors.accentText, fontSize: 13, fontWeight: '600' },
  linkStrong: { color: colors.accentText, fontSize: 14, fontWeight: '700' },
  firstRow: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 6, marginTop: 6 },
  muted: { color: colors.secondary, fontSize: 13, lineHeight: 19 },
  center: { textAlign: 'center', alignSelf: 'center', paddingVertical: 6 },
  flex: { flex: 1 },
  error: { color: colors.red, fontSize: 13 },
  back: { width: 44, height: 44, marginLeft: -10, justifyContent: 'center' },
  stepHeader: { gap: 10, marginTop: 8 },
  stepIcon: { width: 56, height: 56, borderRadius: 16, backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' },
  stepTitle: { ...display, color: colors.text, fontSize: 38, lineHeight: 40, marginTop: 6 },
  body: { color: colors.secondary, fontSize: 15, lineHeight: 22 },
  strong: { color: colors.text, fontWeight: '700' },
  codeRow: { flexDirection: 'row', gap: 8, marginTop: 12 },
  codeBox: { flex: 1, height: 58, borderRadius: 14, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  codeBoxActive: { borderWidth: 2, borderColor: colors.blue },
  codeDigit: { ...display, color: colors.text, fontSize: 30 },
  caret: { width: 2, height: 26, backgroundColor: colors.blue },
  hiddenInput: { position: 'absolute', width: 1, height: 1, opacity: 0 },
  tip: { flexDirection: 'row', gap: 12, alignItems: 'flex-start', padding: 16, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, marginTop: 8 },
  footer: { alignItems: 'center', gap: 12, marginTop: 28, paddingBottom: 12 },
  legal: { color: colors.muted, fontSize: 11, lineHeight: 16, textAlign: 'center' },
  legalLink: { color: colors.secondary, textDecorationLine: 'underline' },
  lirca: { width: 92, height: 15, opacity: 0.75 },
}));
