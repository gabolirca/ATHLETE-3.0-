import { describe, expect, it } from 'vitest';
import { contrast, isHex, readableOnWhiteText } from './brandColor';

describe('color del gym', () => {
  it('mide el contraste como WCAG', () => {
    expect(contrast('#000000', '#FFFFFF')).toBeCloseTo(21, 0);
    expect(contrast('#FFFFFF', '#FFFFFF')).toBeCloseTo(1, 5);
  });
  it('un amarillo claro se oscurece hasta que el texto blanco se lee', () => {
    const fixed = readableOnWhiteText('#FFE14D');
    expect(contrast(fixed, '#FFFFFF')).toBeGreaterThanOrEqual(4.5);
    expect(readableOnWhiteText('#0B3D91')).toBe('#0B3D91'); // ya se lee bien: no se toca
  });
  it('solo acepta #RRGGBB', () => {
    expect(isHex('#a1B2c3')).toBe(true);
    expect(isHex('red')).toBe(false);
    expect(isHex('#abc')).toBe(false);
  });
});
