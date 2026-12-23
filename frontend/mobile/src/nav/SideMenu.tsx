import { useEffect, useRef, useState } from 'react';
import { Alert, Animated, BackHandler, Easing, Image, PanResponder, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useOptionalAccount } from '@/account/AccountProvider';
import { useAvatar } from '@/profile/avatar';
import { useUnreadChats } from '@/chat/useUnreadChats';
import { useTrainingRepository } from '@/data/MobileTrainingContext';
import { colors, themed } from '@/theme/colors';
import { closeSideMenu, useSideMenuOpen } from './sideMenuStore';

type Item = { key: string; icon: keyof typeof Ionicons.glyphMap; label: string; route: string; badge?: number; signedInOnly?: boolean };

/** Menú lateral: perfil, mensajes, tu gym, historial, mi plan, salud y ajustes. Vive encima de todas las pantallas. */
export function SideMenu() {
  const open = useSideMenuOpen();
  const [mounted, setMounted] = useState(open);
  const { width } = useWindowDimensions();
  const panel = Math.min(320, Math.round(width * 0.82));
  const x = useRef(new Animated.Value(-panel)).current;
  const fade = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (open) setMounted(true);
    Animated.parallel([
      Animated.timing(x, { toValue: open ? 0 : -panel, duration: open ? 260 : 200, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
      Animated.timing(fade, { toValue: open ? 1 : 0, duration: open ? 260 : 200, useNativeDriver: true }),
    ]).start(({ finished }) => { if (finished && !open) setMounted(false); });
  }, [open, panel, x, fade]);

  useEffect(() => {
    if (!open) return;
    const sub = BackHandler.addEventListener('hardwareBackPress', () => { closeSideMenu(); return true; });
    return () => sub.remove();
  }, [open]);

  // Deslizar el panel hacia la izquierda lo cierra.
  const pan = useRef(PanResponder.create({
    onMoveShouldSetPanResponder: (_, g) => g.dx < -12 && Math.abs(g.dx) > Math.abs(g.dy),
    onPanResponderMove: (_, g) => x.setValue(Math.min(0, g.dx)),
    onPanResponderRelease: (_, g) => {
      if (g.dx < -panel / 3 || g.vx < -0.5) closeSideMenu();
      else Animated.spring(x, { toValue: 0, useNativeDriver: true, bounciness: 4 }).start();
    },
  })).current;

  if (!mounted) return null;
  return <View style={StyleSheet.absoluteFill} pointerEvents="box-none">
    <Animated.View style={[StyleSheet.absoluteFill, s.backdrop, { opacity: fade }]}>
      <Pressable accessibilityRole="button" accessibilityLabel="Cerrar menú" style={StyleSheet.absoluteFill} onPress={closeSideMenu}/>
    </Animated.View>
    <Animated.View {...pan.panHandlers} accessibilityViewIsModal style={[s.panel, { width: panel, transform: [{ translateX: x }] }]}>
      <MenuContent/>
    </Animated.View>
  </View>;
}

export function MenuContent() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const account = useOptionalAccount();
  const signedIn = account?.auth?.status === 'signed_in';
  const email = signedIn && account?.auth?.status === 'signed_in' ? account.auth.user.email : null;
  const avatar = useAvatar();
  const unread = useUnreadChats();
  const repository = useTrainingRepository();
  const [name, setName] = useState('');
  useEffect(() => { void repository?.getPreferences().then((p) => setName(p.displayName)).catch(() => undefined); }, [repository]);

  const items: Item[] = [
    { key: 'chat', icon: 'chatbubbles-outline', label: 'Mensajes', route: '/chat', badge: unread, signedInOnly: true },
    { key: 'gym', icon: 'barbell-outline', label: 'Mi gimnasio', route: '/gym', signedInOnly: true },
    { key: 'history', icon: 'time-outline', label: 'Historial', route: '/history' },
    { key: 'plan', icon: 'star-outline', label: 'Mi plan', route: '/plan' },
    { key: 'code', icon: 'ticket-outline', label: '¿Quién te invitó?', route: '/redeem-code', signedInOnly: true },
    { key: 'health', icon: 'medkit-outline', label: 'Salud y lesiones', route: '/health', signedInOnly: true },
    { key: 'settings', icon: 'settings-outline', label: 'Ajustes', route: '/settings' },
  ];
  const go = (route: string) => { closeSideMenu(); router.push(route as never); };

  function confirmSignOut() {
    Alert.alert('¿Cerrar sesión?', 'Tus entrenamientos se quedan guardados en tu cuenta.', [
      { text: 'Cancelar', style: 'cancel' },
      { text: 'Cerrar sesión', style: 'destructive', onPress: () => { closeSideMenu(); void account?.signOut(); } },
    ]);
  }

  return <View style={[s.content, { paddingTop: insets.top + 14, paddingBottom: insets.bottom + 14 }]}>
    <Pressable accessibilityRole="button" accessibilityLabel="Ver mi perfil" onPress={() => go('/profile')} style={s.me}>
      <View style={s.avatar}>{avatar ? <Image source={{ uri: avatar }} style={s.avatarImg}/> : <Ionicons name="person" size={24} color={colors.secondary}/>}</View>
      <View style={s.flex}>
        <Text style={s.name} numberOfLines={1}>{name || 'Tu perfil'}</Text>
        <Text style={s.email} numberOfLines={1}>{email ?? 'Ver mi perfil'}</Text>
      </View>
      <Ionicons name="chevron-forward" size={18} color={colors.secondary}/>
    </Pressable>
    <View style={s.list}>
      {items.filter((i) => signedIn || !i.signedInOnly).map((i) => <Pressable key={i.key} accessibilityRole="button" accessibilityLabel={i.badge ? `${i.label}, ${i.badge} sin leer` : i.label}
        onPress={() => go(i.route)} style={({ pressed }) => [s.item, pressed && s.itemPressed]}>
        <Ionicons name={i.icon} size={21} color={colors.text}/>
        <Text style={s.itemText}>{i.label}</Text>
        {i.badge ? <View style={s.badge}><Text style={s.badgeText}>{i.badge > 99 ? '99+' : i.badge}</Text></View> : null}
      </Pressable>)}
    </View>
    {signedIn ? <Pressable accessibilityRole="button" onPress={confirmSignOut} style={s.item}>
      <Ionicons name="log-out-outline" size={21} color={colors.red}/><Text style={[s.itemText, { color: colors.red }]}>Cerrar sesión</Text>
    </Pressable> : null}
  </View>;
}

const s = themed(() => StyleSheet.create({
  backdrop: { backgroundColor: 'rgba(0,0,0,0.5)' },
  panel: { position: 'absolute', top: 0, bottom: 0, left: 0, backgroundColor: colors.surface, borderRightWidth: 1, borderRightColor: colors.border },
  content: { flex: 1, paddingHorizontal: 16, gap: 18 },
  me: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, borderRadius: 18, backgroundColor: colors.surfaceRaised },
  avatar: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.black, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  avatarImg: { width: 52, height: 52 }, flex: { flex: 1, gap: 2 },
  name: { color: colors.text, fontSize: 17, fontWeight: '800' }, email: { color: colors.secondary, fontSize: 12 },
  list: { flex: 1, gap: 2 },
  item: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 50, paddingHorizontal: 12, borderRadius: 14 },
  itemPressed: { backgroundColor: colors.surfaceRaised },
  itemText: { flex: 1, color: colors.text, fontSize: 15, fontWeight: '700' },
  badge: { minWidth: 22, height: 22, borderRadius: 11, paddingHorizontal: 6, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: 'white', fontSize: 11, fontWeight: '800' },
}));
