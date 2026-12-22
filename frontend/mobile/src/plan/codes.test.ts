import { cleanCode } from './codes';

test('el código se escribe limpio', () => {
  expect(cleanCode(' gabo 10 ')).toBe('GABO10');
  expect(cleanCode('peña-2027!')).toBe('PENA-2027');
  expect(cleanCode('x'.repeat(40))).toHaveLength(24);
});
