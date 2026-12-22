import { describe, expect, it } from 'vitest';
import { normalizePhone } from './SettingsExtra';

describe('WhatsApp de los botones', () => {
  it('deja solo números y agrega la lada de México si faltan', () => {
    expect(normalizePhone('771 123 4567')).toBe('527711234567');
    expect(normalizePhone('+52 (771) 123-4567')).toBe('527711234567');
    expect(normalizePhone('1 305 555 0100')).toBe('13055550100');
  });
});
