import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import { useTrainingRepository } from '@/data/MobileTrainingContext';
import { firstName, getPrefs, latestMeasures, myFigure, savePrefs, type GreekPrefs, type MeasureKey } from './greek';

type Data = { prefs: GreekPrefs | null; measures: Partial<Record<MeasureKey, number | null>>; days: number; streak: number; suggestedName: string };

/** Preferencias, últimas medidas y constancia: lo que necesitan la figura, su imagen y el duelo. */
export function useGreek() {
  const repository = useTrainingRepository();
  const [data, setData] = useState<Data | null>(null);
  const [failed, setFailed] = useState(false);
  const refresh = useCallback(async () => {
    if (!repository) return;
    try {
      const [prefs, list, profile, streak] = await Promise.all([getPrefs(), repository.listBodyMeasurements(), repository.getAthleteProfile(), repository.getStreak().catch(() => null)]);
      setData({ prefs, measures: latestMeasures(list, profile.heightCm), days: streak?.totalDays ?? 0, streak: streak?.days.current ?? 0, suggestedName: firstName(profile.displayName) });
      setFailed(false);
    } catch { setFailed(true); }
  }, [repository]);
  useFocusEffect(useCallback(() => { void refresh(); }, [refresh]));
  const update = useCallback(async (prefs: GreekPrefs) => { await savePrefs(prefs); setData((d) => (d ? { ...d, prefs } : d)); }, []);
  const figure = data?.prefs ? myFigure(data.measures, data.prefs) : null;
  return { data, figure, failed, refresh, update };
}
