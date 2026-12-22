import { describe, expect, it } from 'vitest';
import { slugFromLocation } from './gym';

const at = (hostname: string, search = '') => slugFromLocation({ hostname, search });

describe('qué gimnasio es el panel', () => {
  it('sale del subdominio de lirca.com.mx', () => {
    expect(at('trainingclub.lirca.com.mx')).toBe('trainingclub');
    expect(at('power-gym.lirca.com.mx')).toBe('power-gym');
  });
  it('no confunde los sitios propios de LIRCA con un gym', () => {
    expect(at('panel.lirca.com.mx')).toBeNull();
    expect(at('www.lirca.com.mx')).toBeNull();
    expect(at('lirca.com.mx')).toBeNull();
  });
  it('en pruebas se elige con ?gym=', () => {
    expect(at('localhost', '?gym=TrainingClub')).toBe('trainingclub');
  });
});
