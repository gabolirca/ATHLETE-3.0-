import { forwardRef } from 'react';
import { Image, StyleSheet, Text, View } from 'react-native';
import { athleteLevel, godById } from '@athlete/domain';
import { BRAND, LOCKUP_RATIO } from '@/brand/assets';
import { CARD_H, CARD_W, type CardRef } from '@/share/cards';
import { display } from '@/theme/fonts';
import { FIGURE_COLORS } from './figure';
import { DUEL_PARTS, duelScore, rivalColor, type DuelCard } from './greek';
import { GreekFigure } from './GreekFigure';

const main = (c: DuelCard['color']) => FIGURE_COLORS.find((x) => x.id === c)!.main;
const days = (n: number) => `${n} ${n === 1 ? 'día' : 'días'}`;
const Logo = () => <Image source={BRAND.lockup} accessibilityLabel="ATHLETE" resizeMode="contain" style={s.logo}/>;

/** Historia 9:16 con tu figura, el dios y tu nivel. Sin medidas. */
export const GodCard = forwardRef<CardRef, { card: DuelCard }>(({ card }, ref) => {
  const color = main(card.color);
  return <View ref={ref} collapsable={false} style={s.card}>
    <View style={s.top}><Logo/></View>
    <View style={s.stage}><GreekFigure height={356} god={card.god} color={card.color} body={{ sex: card.sex, shape: card.shape }} label={`Figura de ${card.name}`}/></View>
    <View style={[s.band, { backgroundColor: color }]}>
      <Text style={s.bandSmall}>Con la fuerza de {godById(card.god).name}</Text>
      <Text style={s.bandName} numberOfLines={1} adjustsFontSizeToFit>{card.name}</Text>
      <Text style={s.bandSmall}>Nivel {athleteLevel(card.days).level.name} · {days(card.days)}</Text>
    </View>
  </View>;
});
GodCard.displayName = 'GodCard';

/** Duelo: marcador de 5 puntos (racha, días y tres partes del cuerpo contra la meta de cada quien) y quién va ganando. */
export const DuelCardView = forwardRef<CardRef, { me: DuelCard; rival: DuelCard }>(({ me, rival: r }, ref) => {
  const rival = { ...r, color: rivalColor(me.color, r.color) };
  const [a, b] = [main(me.color), main(rival.color)];
  const score = duelScore(me, rival);
  const winner = score.winner === 'me' ? me : score.winner === 'rival' ? rival : null; const loser = score.winner === 'me' ? rival : me;
  const row = (name: string, key: string, x: string, y: string) => <View key={name} style={s.row}>
    <Text style={[s.value, score.rows[key]!.winner === 'me' && { color: a }]} numberOfLines={1} adjustsFontSizeToFit>{x}</Text><Text style={s.rowName}>{name}</Text><Text style={[s.value, score.rows[key]!.winner === 'rival' && { color: b }]} numberOfLines={1} adjustsFontSizeToFit>{y}</Text>
  </View>;
  return <View ref={ref} collapsable={false} style={s.card}>
    <View style={s.top}><Logo/></View>
    <View style={s.pair}>{[me, rival].map((c, i) => <View key={i} style={s.side}>
      <GreekFigure height={196} god={c.god} color={c.color} body={{ sex: c.sex, shape: c.shape }} label={`Figura de ${c.name}`}/>
      <Text style={[s.name, { color: main(c.color) }]} numberOfLines={1} adjustsFontSizeToFit>{c.name}</Text>
      <Text style={s.god} numberOfLines={1}>{godById(c.god).name} · {athleteLevel(c.days).level.name}</Text>
    </View>)}</View>
    <View style={s.table}>
      {row('Racha', 'streak', days(me.streak), days(rival.streak))}
      {row('Días entrenados', 'days', String(me.days), String(rival.days))}
    </View>
    <View style={s.bars}>
      <Text style={s.barsTitle}>Qué tan cerca está cada quien de su dios</Text>
      {DUEL_PARTS.map(([part, name]) => { const w = score.rows[part]!.winner; return <View key={part} style={s.barRow}>
        <View style={[s.track, s.right]}><View style={[s.fill, { width: `${me.parts[part] * 100}%`, backgroundColor: a, opacity: w === 'rival' ? 0.4 : 1 }]}/></View>
        <Text style={s.barName}>{name}</Text>
        <View style={s.track}><View style={[s.fill, { width: `${rival.parts[part] * 100}%`, backgroundColor: b, opacity: w === 'me' ? 0.4 : 1 }]}/></View>
      </View>; })}
    </View>
    <View style={[s.result, { backgroundColor: winner ? main(winner.color) : '#F4F6FA' }]} accessible accessibilityLabel={winner ? `${winner.name} va ganando ${Math.max(score.me, score.rival)} a ${Math.min(score.me, score.rival)}` : `Van empatados ${score.me} a ${score.rival}`}>
      <View style={s.resultText}>{winner ? <Text style={s.bandSmall}>Va ganando</Text> : null}<Text style={s.resultTitle} numberOfLines={1} adjustsFontSizeToFit>{winner ? winner.name : 'Van empatados'}</Text>
        <Text style={s.bandSmall} numberOfLines={1}>{winner ? `${loser.name}, ¿te vas a dejar?` : '¿Quién rompe el empate?'}</Text></View>
      <Text style={s.score}>{score.me}–{score.rival}</Text>
    </View>
  </View>;
});
DuelCardView.displayName = 'DuelCardView';

const s = StyleSheet.create({
  card: { width: CARD_W, height: CARD_H, backgroundColor: '#0B0E14', borderRadius: 18, overflow: 'hidden' },
  top: { alignItems: 'center', paddingTop: 16, height: 34 }, logo: { height: 11, width: 11 * LOCKUP_RATIO },
  stage: { flex: 1, alignItems: 'center', justifyContent: 'flex-end', paddingBottom: 6 },
  band: { paddingHorizontal: 18, paddingVertical: 14 },
  bandSmall: { color: '#0B0E14', fontSize: 13, fontWeight: '700' }, bandName: { color: '#0B0E14', fontSize: 62, lineHeight: 64, ...display },
  pair: { flexDirection: 'row' }, side: { flex: 1, alignItems: 'center', paddingHorizontal: 6 },
  name: { fontSize: 26, lineHeight: 28, ...display }, god: { color: '#F4F6FA', fontSize: 11, fontWeight: '600' },
  table: { marginHorizontal: 16, marginTop: 8 },
  row: { flexDirection: 'row', alignItems: 'center', height: 29, borderTopWidth: 1, borderTopColor: '#252B36' },
  value: { flex: 1, color: '#F4F6FA', fontSize: 18, textAlign: 'center', ...display }, rowName: { width: 96, color: '#9AA3B2', fontSize: 11, fontWeight: '600', textAlign: 'center' },
  bars: { marginHorizontal: 16, paddingTop: 9, borderTopWidth: 1, borderTopColor: '#252B36', gap: 8 },
  barsTitle: { color: '#F4F6FA', fontSize: 11, fontWeight: '600', textAlign: 'center' },
  barRow: { flexDirection: 'row', alignItems: 'center' }, barName: { width: 66, color: '#C9CFDA', fontSize: 11, fontWeight: '600', textAlign: 'center' },
  track: { flex: 1, height: 7, borderRadius: 4, backgroundColor: '#252B36', flexDirection: 'row' }, right: { justifyContent: 'flex-end' }, fill: { height: 7, borderRadius: 4 },
  result: { position: 'absolute', left: 0, right: 0, bottom: 0, height: 92, paddingHorizontal: 18, flexDirection: 'row', alignItems: 'center', gap: 10 }, resultText: { flex: 1 },
  resultTitle: { color: '#0B0E14', fontSize: 32, lineHeight: 34, ...display }, score: { color: '#0B0E14', fontSize: 54, lineHeight: 58, ...display },
});
