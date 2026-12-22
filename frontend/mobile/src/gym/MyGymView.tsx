import { useState } from 'react';
import { Image, Linking, Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg';
import { Card } from '@/components/Card';
import { Sheet } from '@/components/Sheet';
import { ActionButton } from '@/components/ActionButton';
import { BRAND } from '@/brand/assets';
import { colors, themed } from '@/theme/colors';
import { displayBold } from '@/theme/fonts';
import { brandLogo, brandPrimary, openNow, whatsappUrl, type Branch, type GymContact, type GymInfo, type GymSocial } from './gymData';

const DAYS: Array<['weekdays' | 'saturday' | 'sunday', string]> = [['weekdays', 'Lunes a viernes'], ['saturday', 'Sábado'], ['sunday', 'Domingo']];
const fmtDate = (d: string | null | undefined) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('es-MX', { day: 'numeric', month: 'long', year: 'numeric' }) : '—');
const open = (url: string) => { void Linking.openURL(url).catch(() => undefined); };
const esc = (t: string) => t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** "Training Club Centro" → "Centro". */
const short = (name: string, gym?: string) => (gym ? name.replace(new RegExp(`^${esc(gym)}\\s+`, 'i'), '') : name);

/** Tarjeta de membresía tipo wallet: color y logo del gym, plan, sede y vigencia. */
export function MemberCard({ info }: { info: GymInfo }) {
  const gym = info.gym; const me = info.me;
  if (!gym || !me) return null;
  const color = brandPrimary(gym.brand) ?? colors.blue;
  const logo = brandLogo(gym.brand);
  const branchName = info.branches.find((b) => b.slug === me.branchSlug)?.name;
  const branch = branchName ? short(branchName, gym.name) : undefined;
  const state = me.active ? 'Vigente' : me.inGrace ? 'En días de gracia' : 'Vencida';
  return <View style={s.wallet} accessibilityLabel={`Membresía ${me.planName ?? ''} de ${gym.name}, ${state}, vence el ${fmtDate(me.validUntil)}`}>
    <Svg style={StyleSheet.absoluteFill} preserveAspectRatio="none" viewBox="0 0 100 60">
      <Defs><LinearGradient id="w" x1="0" y1="0" x2="1" y2="1"><Stop offset="0" stopColor={color}/><Stop offset="1" stopColor="#0B0E14" stopOpacity={0.92}/></LinearGradient></Defs>
      <Rect width="100" height="60" fill="url(#w)"/>
    </Svg>
    <View style={s.walletTop}>
      {logo ? <Image source={{ uri: logo }} style={s.walletLogo} resizeMode="contain" accessibilityIgnoresInvertColors/> : <Text style={s.walletName} numberOfLines={1}>{gym.name}</Text>}
      <View style={s.walletBadge}><Text style={s.walletBadgeText}>{state.toUpperCase()}</Text></View>
    </View>
    <View style={{ gap: 2 }}>
      <Text style={s.walletLabel}>MEMBRESÍA</Text>
      <Text style={s.walletPlan} numberOfLines={1}>{me.planName ?? 'Socio'}</Text>
    </View>
    <View style={s.walletBottom}>
      <View><Text style={s.walletLabel}>{me.allBranches ? 'SEDES' : 'SEDE'}</Text><Text style={s.walletValue}>{me.allBranches ? 'Todas' : branch ?? '—'}</Text></View>
      <View><Text style={s.walletLabel}>VENCE</Text><Text style={s.walletValue}>{fmtDate(me.validUntil)}</Text></View>
      <Image source={BRAND.mark} style={s.walletMark} resizeMode="contain" accessibilityLabel="ATHLETE"/>
    </View>
  </View>;
}

/** Sedes con horario de hoy y si está abierta ahora; al tocar, el horario completo. */
export function Branches({ info }: { info: GymInfo }) {
  const [sel, setSel] = useState<Branch | null>(null);
  if (!info.branches.length) return null;
  const strip = (n: string) => short(n, info.gym?.name);
  return <View style={{ gap: 10 }}>
    <Text style={s.section}>Sedes y horarios</Text>
    {info.branches.map((b) => { const o = openNow(b.hours); return <Pressable key={b.slug} accessibilityRole="button" accessibilityLabel={`${b.name}, ${o.open ? 'abierto ahora' : 'cerrado ahora'}`} onPress={() => setSel(b)}>
      <Card><View style={s.row}>
        <View style={[s.dot, { backgroundColor: o.open ? colors.green : colors.secondary }]}/>
        <View style={s.flex}><Text style={s.title}>{strip(b.name)}</Text>
          <Text style={s.muted}>{o.today ? `${o.open ? 'Abierto' : 'Cerrado'} · hoy ${o.today.open}–${o.today.close}` : 'Hoy cerrado'}</Text></View>
        <Ionicons name="chevron-forward" size={18} color={colors.secondary}/>
      </View></Card>
    </Pressable>; })}
    <Sheet visible={sel !== null} title={sel ? strip(sel.name) : ''} onClose={() => setSel(null)}>
      {sel ? <View style={{ gap: 12 }}>
        {DAYS.map(([k, n]) => <View key={k} style={s.hoursRow}><Text style={s.muted}>{n}</Text><Text style={s.title}>{sel.hours[k] ? `${sel.hours[k]!.open}–${sel.hours[k]!.close}` : 'Cerrado'}</Text></View>)}
        {sel.address ? <Text style={s.muted}>{sel.address}</Text> : null}
        {sel.mapsUrl || sel.address ? <ActionButton secondary onPress={() => open(sel.mapsUrl ?? `https://maps.google.com/?q=${encodeURIComponent(sel.address!)}`)}>Cómo llegar</ActionButton> : null}
        {sel.instagramUrl ? <ActionButton secondary onPress={() => open(sel.instagramUrl!)}>Instagram de la sede</ActionButton> : null}
      </View> : null}
    </Sheet>
  </View>;
}

const SOCIAL: Array<{ key: keyof GymSocial; label: string; icon: string }> = [
  { key: 'instagram', label: 'Instagram', icon: 'instagram' }, { key: 'facebook', label: 'Facebook', icon: 'facebook' },
  { key: 'tiktok', label: 'TikTok', icon: 'music-note' }, { key: 'web', label: 'Sitio web', icon: 'web' }, { key: 'whatsapp', label: 'WhatsApp', icon: 'whatsapp' },
];
const ROLE_ICON: Record<GymContact['role'], string> = { nutritionist: 'food-apple-outline', coach: 'whistle-outline', reception: 'account-tie-outline', other: 'account-outline' };

/** Redes del gym y los botones de WhatsApp de su equipo (nutriólogo, coaches, recepción). Sin fotos ni datos extra. */
export function Contact({ info }: { info: GymInfo }) {
  const social = (info.gym?.brand.social ?? {}) as GymSocial;
  const contacts = Array.isArray(info.gym?.brand.contacts) ? info.gym!.brand.contacts! : [];
  const name = info.gym?.name ?? 'tu gym';
  const links = SOCIAL.filter((x) => typeof social[x.key] === 'string' && social[x.key]);
  if (!links.length && !contacts.length) return null;
  const urlOf = (k: keyof GymSocial, v: string) => (k === 'whatsapp' ? whatsappUrl(v, `Hola, soy socio de ${name}.`) : v);
  return <View style={{ gap: 10 }}>
    {contacts.length ? <>
      <Text style={s.section}>Escríbele a tu equipo</Text>
      {contacts.map((c, i) => <Pressable key={`${c.whatsapp}-${i}`} accessibilityRole="button" accessibilityLabel={`WhatsApp: ${c.name}`} onPress={() => open(whatsappUrl(c.whatsapp, `Hola, soy socio de ${name}.`))} style={s.waBtn}>
        <MaterialCommunityIcons name={ROLE_ICON[c.role] as never} size={20} color={colors.text}/>
        <Text style={[s.title, s.flex]}>{c.name}</Text>
        <MaterialCommunityIcons name="whatsapp" size={22} color="#25D366"/>
      </Pressable>)}
    </> : null}
    {links.length ? <>
      <Text style={s.section}>Síguenos</Text>
      <View style={s.socialRow}>{links.map((x) => <Pressable key={x.key} accessibilityRole="link" accessibilityLabel={x.label} onPress={() => open(urlOf(x.key, social[x.key]!))} style={s.socialBtn}>
        <MaterialCommunityIcons name={x.icon as never} size={22} color={colors.text}/>
      </Pressable>)}</View>
    </> : null}
  </View>;
}

const s = themed(() => StyleSheet.create({
  wallet: { borderRadius: 22, padding: 20, gap: 18, overflow: 'hidden', minHeight: 190, justifyContent: 'space-between' },
  walletTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 12 },
  walletLogo: { height: 34, width: 140 },
  walletName: { color: 'white', fontSize: 22, ...displayBold, flex: 1 },
  walletBadge: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: 'rgba(255,255,255,0.18)' },
  walletBadgeText: { color: 'white', fontSize: 10, fontWeight: '800', letterSpacing: 0.8 },
  walletLabel: { color: 'rgba(255,255,255,0.7)', fontSize: 10, fontWeight: '800', letterSpacing: 1 },
  walletPlan: { color: 'white', fontSize: 26, ...displayBold },
  walletBottom: { flexDirection: 'row', alignItems: 'flex-end', gap: 24 },
  walletValue: { color: 'white', fontSize: 15, fontWeight: '700' },
  walletMark: { width: 34, height: 20, marginLeft: 'auto', opacity: 0.9 },
  section: { color: colors.text, fontSize: 17, fontWeight: '800', marginTop: 6 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  flex: { flex: 1, gap: 2 },
  title: { color: colors.text, fontSize: 15, fontWeight: '700' },
  muted: { color: colors.secondary, fontSize: 13 },
  hoursRow: { flexDirection: 'row', justifyContent: 'space-between' },
  waBtn: { flexDirection: 'row', alignItems: 'center', gap: 12, minHeight: 54, paddingHorizontal: 14, borderRadius: 16, backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
  socialRow: { flexDirection: 'row', gap: 10, flexWrap: 'wrap' },
  socialBtn: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface, borderWidth: 1, borderColor: colors.border },
}));
