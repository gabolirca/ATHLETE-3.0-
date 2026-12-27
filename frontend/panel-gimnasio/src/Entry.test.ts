import { describe, expect, it } from 'vitest';
import { entryMessage } from './Entry';

describe('mensaje de entrada', () => {
  it('verde si está vigente, amarillo en gracia o repetido y rojo si no pasa', () => {
    expect(entryMessage({ result: 'ok', allowed: true, validUntil: '2027-01-10' }).tone).toBe('ok');
    expect(entryMessage({ result: 'grace', allowed: true, validUntil: '2026-12-24', graceDaysLeft: 1 })).toMatchObject({ tone: 'warn', detail: expect.stringContaining('Le queda 1 día') });
    expect(entryMessage({ result: 'ok', allowed: true, repeatedAt: '2026-12-25T16:00:00Z' }).title).toBe('Ya había entrado');
    for (const result of ['expired', 'pending', 'other_branch', 'not_member', 'old_code', 'invalid'] as const) expect(entryMessage({ result, allowed: false }).tone).toBe('bad');
  });
});
