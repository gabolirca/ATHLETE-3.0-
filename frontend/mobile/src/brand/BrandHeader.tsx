import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Ionicons } from '@expo/vector-icons';
import { LOCKUP_RATIO, lockupFor } from '@/brand/assets';
import { useAvatar } from '@/profile/avatar';
import { useOptionalAccount } from '@/account/AccountProvider';
import { useUnreadChats } from '@/chat/useUnreadChats';
import { openSideMenu } from '@/nav/sideMenuStore';
import { colors, themed, themeMode } from '@/theme/colors';

/**
 * Encabezado de las pestañas: a la izquierda tu foto (abre el menú lateral) y el logo de ATHLETE;
 * a la derecha los mensajes con su globito de no leídos (solo con cuenta).
 */
export function BrandHeader({ initials }: { initials?: string }) {
  const account = useOptionalAccount();
  const signedIn = account?.auth?.status === 'signed_in';
  return <View style={s.row}>
    <View style={s.left}>
      <MenuAvatar initials={initials}/>
      <Image source={lockupFor(themeMode)} accessibilityLabel="ATHLETE" resizeMode="contain" style={s.logo}/>
    </View>
    {signedIn ? <ChatButton/> : null}
  </View>;
}

function MenuAvatar({ initials }: { initials?: string }) {
  const avatar = useAvatar();
  return <Pressable accessibilityRole="button" accessibilityLabel="Abrir menú" onPress={openSideMenu} hitSlop={8} style={s.avatar}>
    {avatar ? <Image source={{ uri: avatar }} style={s.avatarImg}/> : initials ? <Text style={s.initials}>{initials}</Text> : <Ionicons name="person" size={18} color={colors.secondary}/>}
    <View style={s.menuDot}><Ionicons name="menu" size={10} color={colors.text}/></View>
  </Pressable>;
}

function ChatButton() {
  const router = useRouter();
  const unread = useUnreadChats();
  return <Pressable accessibilityRole="button" accessibilityLabel={unread ? `Mensajes, ${unread} sin leer` : 'Mensajes'} onPress={() => router.push('/chat' as never)} hitSlop={8} style={s.iconBtn}>
    <Ionicons name="chatbubble-ellipses-outline" size={21} color={colors.text}/>
    {unread ? <View style={s.badge}><Text style={s.badgeText}>{unread > 9 ? '9+' : unread}</Text></View> : null}
  </Pressable>;
}

const s = themed(() => StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  left: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  logo: { height: 22, width: 22 * LOCKUP_RATIO },
  avatar: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  avatarImg: { width: 42, height: 42, borderRadius: 21 }, initials: { color: colors.text, fontSize: 14, fontWeight: '700' },
  menuDot: { position: 'absolute', right: -2, bottom: -2, width: 18, height: 18, borderRadius: 9, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  iconBtn: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.surfaceRaised, borderWidth: 1, borderColor: colors.border, alignItems: 'center', justifyContent: 'center' },
  badge: { position: 'absolute', top: -3, right: -3, minWidth: 19, height: 19, borderRadius: 10, paddingHorizontal: 4, backgroundColor: colors.red, alignItems: 'center', justifyContent: 'center' },
  badgeText: { color: 'white', fontSize: 10, fontWeight: '800' },
}));
