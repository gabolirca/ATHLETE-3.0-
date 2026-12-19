import React from 'react';
import { render, waitFor } from '@testing-library/react-native';
import { myDaysWithLocal, myRank, monthName, type ChallengeStatus } from './challengeApi';
import { ChallengeCard } from './ChallengeCard';

jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialCommunityIcons: () => null }));

const status: ChallengeStatus = {
  month: '2026-11-01', title: 'Entrena 12 días este mes', goal: 12, detail: null, daysLeft: 10, myDays: 3, done: false,
  myBranch: 'calzada', completedMonths: 1,
  branches: [
    { slug: 'centro', name: 'Mundo Fit Centro', members: 40, participants: 30, finishers: 4, totalDays: 260, avgDays: 6.5, mine: false },
    { slug: 'calzada', name: 'Mundo Fit Calzada', members: 20, participants: 15, finishers: 1, totalDays: 110, avgDays: 5.5, mine: true },
  ],
};

test('días: la nube o este teléfono, lo que vaya adelante (un día cuenta una vez; otros meses no)', () => {
  expect(myDaysWithLocal(status, ['2026-11-02', '2026-11-02', '2026-11-05'])).toBe(3);
  expect(myDaysWithLocal(status, ['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04', '2026-10-31'])).toBe(4);
  expect(myRank(status)).toBe(2);
  expect(myRank({ ...status, branches: status.branches.map((b) => ({ ...b, mine: false })) })).toBeNull();
  expect(monthName('2026-12-01')).toBe('diciembre');
});

test('tarjeta de Inicio: avance, lo que falta y el lugar de tu sede', async () => {
  const screen = await render(<ChallengeCard status={status} localDates={['2026-11-01', '2026-11-02', '2026-11-03', '2026-11-04']} onPress={jest.fn()}/>);
  await waitFor(() => expect(screen.getByText('RETO DE NOVIEMBRE')).toBeTruthy());
  expect(screen.getByText(/Te faltan 8 días/)).toBeTruthy();
  expect(screen.getByText('Tu sede va 2º 🔥')).toBeTruthy();
  const done = await render(<ChallengeCard status={{ ...status, myDays: 12, done: true }} localDates={[]} onPress={jest.fn()}/>);
  expect(done.getByText('¡Reto cumplido! 🏆')).toBeTruthy();
});
