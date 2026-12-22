import { describe, expect, test } from 'vitest';
import { daysLeft, errorMessage, renewUntil } from './api';

const today = new Date(2026, 10, 16, 10); // 16 nov 2026

describe('recepción', () => {
  test('renovar: desde el vencimiento si sigue vigente, desde hoy si ya venció; fin de mes sin saltarse', () => {
    expect(renewUntil(null, 1, today)).toBe('2026-12-16');
    expect(renewUntil('2026-11-20', 1, today)).toBe('2026-12-20'); // vigente: no pierde días
    expect(renewUntil('2026-11-01', 3, today)).toBe('2027-02-16'); // vencida: desde hoy
    expect(renewUntil('2027-01-31', 1, today)).toBe('2027-02-28');
    expect(renewUntil(null, 12, today)).toBe('2027-11-16');
  });
  test('días restantes y mensajes claros', () => {
    expect(daysLeft('2026-11-23', today)).toBe(7);
    expect(daysLeft('2026-11-10', today)).toBe(-6);
    expect(errorMessage({ message: 'ATHLETE:NOT_FOUND' })).toContain('crear su cuenta');
    expect(errorMessage({ message: 'ATHLETE:FORBIDDEN' })).toContain('recepción');
  });
});
