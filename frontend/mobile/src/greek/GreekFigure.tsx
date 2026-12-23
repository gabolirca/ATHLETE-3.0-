import { useMemo } from 'react';
import { Image, View } from 'react-native';
import { SvgXml } from 'react-native-svg';
import type { GodId } from '@athlete/domain';
import { FIGURE_RATIO, figureSvg, type FigureOptions } from './figure';

/** La figura dibujada en vivo, del alto que se pida. */
export function GreekFigure({ height, label, ...o }: FigureOptions & { height: number; label: string }) {
  const { god, color, body, ghost } = o;
  const key = JSON.stringify([god, color, body, ghost]);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- la llave resume las opciones
  const xml = useMemo(() => figureSvg(o), [key]);
  return <View accessible accessibilityRole="image" accessibilityLabel={label} style={{ width: height * FIGURE_RATIO, height }}><SvgXml xml={xml} width={height * FIGURE_RATIO} height={height}/></View>;
}

/** Miniaturas ya hechas de los 8 dioses: la lista abre al instante aunque el teléfono sea lento. */
const THUMBS: Record<GodId, number> = {
  hercules: require('../../assets/greek/hercules.png') as number, poseidon: require('../../assets/greek/poseidon.png') as number,
  apolo: require('../../assets/greek/apolo.png') as number, hermes: require('../../assets/greek/hermes.png') as number,
  eros: require('../../assets/greek/eros.png') as number, atenea: require('../../assets/greek/atenea.png') as number,
  artemisa: require('../../assets/greek/artemisa.png') as number, afrodita: require('../../assets/greek/afrodita.png') as number,
};
export function GodThumb({ god, height }: { god: GodId; height: number }) {
  return <Image source={THUMBS[god]} accessibilityIgnoresInvertColors resizeMode="contain" style={{ width: height * FIGURE_RATIO, height }}/>;
}
