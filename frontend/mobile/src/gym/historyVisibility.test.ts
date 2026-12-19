import { localDateOfDevice } from '@/lib/localDate';
import { isVisibleHistoryDate, setHistoryStartDate } from './historyVisibility';

describe('visibilidad desde la fecha local elegida', () => {
  afterEach(() => setHistoryStartDate(null));

  it('compara la fecha local del entrenamiento con la fecha YYYY-MM-DD guardada', () => {
    const dayBefore = new Date(2026, 11, 17, 23, 50).toISOString();
    const start = '2026-12-18';
    const sameLocalDay = new Date(2026, 11, 18, 0, 5).toISOString();
    setHistoryStartDate(start);
    expect(localDateOfDevice(new Date(dayBefore))).toBe('2026-12-17');
    expect(isVisibleHistoryDate(dayBefore)).toBe(false);
    expect(localDateOfDevice(new Date(sameLocalDay))).toBe(start);
    expect(isVisibleHistoryDate(sameLocalDay)).toBe(true);
  });
});
