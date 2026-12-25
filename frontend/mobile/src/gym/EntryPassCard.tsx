import { useCallback, useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { useFocusEffect } from 'expo-router';
import qrcode from 'qrcode-generator';
import Svg, { Path } from 'react-native-svg';
import { entryCode, entryWindow, readEntryPass, refreshEntryPass, type EntryPass } from './entryPass';

/** Versión 2 de ATHLETE: el control de entrada queda apagado en la primera versión de las tiendas. */
export const ENTRY_QR = false;

/** Dibuja el QR como un solo trazo: un cuadro por módulo oscuro. */
export function qrPath(text: string): { size: number; d: string } {
  const qr = qrcode(0, 'M'); qr.addData(text, 'Alphanumeric'); qr.make();
  const size = qr.getModuleCount(); let d = '';
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (qr.isDark(y, x)) d += `M${x} ${y}h1v1h-1z`;
  return { size, d };
}

/** Código de entrada al gimnasio: cambia solo y funciona sin internet. Solo sale si el gym tiene prendida la entrada con QR. */
export function EntryPassCard({ userId, gymId }: { userId: string; gymId: string }) {
  const [pass, setPass] = useState<EntryPass | null>(null);
  const [code, setCode] = useState<string | null>(null);
  useFocusEffect(useCallback(() => {
    let alive = true;
    void readEntryPass(userId).then((p) => { if (alive && p) setPass((x) => x ?? p); })
      .then(() => refreshEntryPass(userId)).then((p) => { if (alive) setPass(p); });
    return () => { alive = false; };
  }, [userId]));
  const active = pass?.gyms.includes(gymId) ? pass : null;
  useEffect(() => {
    if (!active) { setCode(null); return; }
    let alive = true; let shown = -1;
    const tick = () => {
      const w = entryWindow(active, Date.now());
      if (w === shown) return;
      shown = w; void entryCode(active, w).then((c) => { if (alive) setCode(c); }).catch(() => undefined);
    };
    tick(); const t = setInterval(tick, 1000);
    return () => { alive = false; clearInterval(t); };
  }, [active]);
  if (!active || !code) return null;
  const { size, d } = qrPath(code);
  return <View style={s.card}>
    <Text style={s.title}>Tu entrada</Text>
    <View accessible accessibilityRole="image" accessibilityLabel="Código QR de entrada. Muéstralo en recepción.">
      <Svg width={232} height={232} viewBox={`-2 -2 ${size + 4} ${size + 4}`}><Path d={d} fill="#000000"/></Svg>
    </View>
    <Text style={s.copy}>Muéstralo en recepción. Cambia solo cada {active.stepSeconds} segundos, así que una captura no sirve.</Text>
  </View>;
}

// Siempre negro sobre blanco, también en modo oscuro: es lo que mejor leen los lectores.
const s = StyleSheet.create({
  card: { backgroundColor: '#FFFFFF', borderRadius: 22, padding: 20, alignItems: 'center', gap: 12 },
  title: { color: '#111111', fontSize: 18, fontWeight: '800' },
  copy: { color: '#55555C', fontSize: 13, textAlign: 'center', lineHeight: 18 },
});
