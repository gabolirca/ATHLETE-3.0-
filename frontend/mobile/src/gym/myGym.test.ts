import { brandLogo, brandPrimary, isMemberNow, openNow } from './gymData';

describe('Mi gym', () => {
  test('abierto ahora según el horario del día', () => {
    const hours = { weekdays: { open: '06:00', close: '22:00' }, saturday: { open: '07:00', close: '14:00' } };
    expect(openNow(hours, new Date(2026, 11, 22, 7, 30)).open).toBe(true);   // martes 7:30
    expect(openNow(hours, new Date(2026, 11, 22, 22, 0)).open).toBe(false);  // martes 22:00 ya cerró
    expect(openNow(hours, new Date(2026, 11, 26, 15, 0)).open).toBe(false);  // sábado 15:00
    expect(openNow(hours, new Date(2026, 11, 27, 10, 0))).toEqual({ open: false, today: null }); // domingo sin horario
  });
  test('color y logo del panel (primaryColor) y solo logos https', () => {
    expect(brandPrimary({ primaryColor: '#E11D48' })).toBe('#E11D48');
    expect(brandPrimary({ colors: { primary: '#123456' } })).toBe('#123456');
    expect(brandPrimary({ primaryColor: 'red' })).toBeNull();
    expect(brandLogo({ logoUrl: 'javascript:alert(1)' })).toBeNull();
    expect(brandLogo({ logoUrl: 'https://x.supabase.co/a.png' })).toBe('https://x.supabase.co/a.png');
  });
  test('el encabezado con el gym solo para socios vigentes o en gracia', () => {
    expect(isMemberNow(null)).toBe(false);
    expect(isMemberNow({ active: false, inGrace: false } as never)).toBe(false);
    expect(isMemberNow({ active: false, inGrace: true } as never)).toBe(true);
  });
});
