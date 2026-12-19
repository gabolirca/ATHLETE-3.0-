import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { useFocusEffect } from 'expo-router';
import { EMPTY_GYM, loadGymInfo, onGymInfo, type GymInfo } from './gymData';

/**
 * Info del gym y membresía del socio. `appFull`: tiene la versión completa (viene con su membresía o como cortesía de recepción).
 * Se relee al entrar a la pantalla y cada vez que la app vuelve al frente: lo que active recepción se ve
 * en cuanto el socio regresa a la app, sin reinstalar ni cerrar sesión.
 */
export function useGym(): { info: GymInfo; live: boolean; appFull: boolean } {
  const [state, setState] = useState<{ info: GymInfo; live: boolean }>({ info: EMPTY_GYM, live: false });
  useFocusEffect(useCallback(() => {
    let active = true;
    void loadGymInfo().then((r) => { if (active) setState(r); });
    return () => { active = false; };
  }, []));
  useEffect(() => {
    const sub = AppState.addEventListener('change', (st) => {
      if (st === 'active') void loadGymInfo({ force: true }).then(setState);
    });
    const off = onGymInfo(setState);
    return () => { sub.remove(); off(); };
  }, []);
  return { ...state, appFull: Boolean(state.info.me?.appFull) };
}
