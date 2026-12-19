import { Image, StyleSheet, Text, View } from 'react-native';
import { colors, themed } from '@/theme/colors';

/** Bolita de perfil: la foto si la hay, si no las iniciales con el color del rol. */
export function PeerAvatar({ name, url, size = 50, color }: { name: string; url?: string | null; size?: number; color?: string }) {
  const initials = name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]!.toUpperCase()).join('') || '?';
  const c = color ?? colors.blue;
  return <View style={[s.wrap, { width: size, height: size, borderRadius: size / 2, borderColor: c }]}>
    {url ? <Image source={{ uri: url }} style={{ width: size - 4, height: size - 4, borderRadius: (size - 4) / 2 }}/>
      : <Text style={[s.initials, { color: c, fontSize: size * 0.34 }]}>{initials}</Text>}
  </View>;
}

const s = themed(() => StyleSheet.create({
  wrap: { borderWidth: 2, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surfaceRaised, overflow: 'hidden' },
  initials: { fontWeight: '800' },
}));
