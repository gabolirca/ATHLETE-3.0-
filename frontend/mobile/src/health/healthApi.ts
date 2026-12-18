import type { HealthAnswers, HealthProfile } from '@athlete/domain';
import { call } from '@/account/rpc';

/** Ficha de salud (migración 20261218000200). Solo la ve el usuario. */
export const healthApi = {
  mine: () => call<HealthProfile | null>('my_health'),
  save: (answers: HealthAnswers, birthDate: string | null) =>
    call<HealthProfile>('save_my_health', { p_answers: answers, p_birth_date: birthDate },
      { VALIDATION_FAILED: 'Revisa la fecha de nacimiento y los textos (máximo 200 y 500 letras).', INVALID_STATE: 'Para guardar tu ficha de salud primero acepta el aviso de privacidad: cierra la app y vuelve a abrirla con internet.' }),
};
