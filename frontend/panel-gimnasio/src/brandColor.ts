/** Contraste WCAG entre dos colores #RRGGBB (1 a 21). El texto blanco de los botones necesita al menos 4.5. */
export function contrast(a: string, b: string): number {
  const lum = (hex: string) => {
    const [r, g, bl] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * bl!;
  };
  const [x, y] = [lum(a), lum(b)].sort((m, n) => n - m);
  return (x! + 0.05) / (y! + 0.05);
}

/** Oscurece el color hasta que el texto blanco se lea bien (contraste ≥ 4.5), sin cambiar el tono. */
export function readableOnWhiteText(hex: string): string {
  let [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  for (let i = 0; i < 40 && contrast(toHex(r!, g!, b!), '#FFFFFF') < 4.5; i++) { r = r! * 0.93; g = g! * 0.93; b = b! * 0.93; }
  return toHex(r!, g!, b!);
}
const toHex = (r: number, g: number, b: number) => `#${[r, g, b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('').toUpperCase()}`;

export const isHex = (v: string) => /^#[0-9a-f]{6}$/i.test(v);
