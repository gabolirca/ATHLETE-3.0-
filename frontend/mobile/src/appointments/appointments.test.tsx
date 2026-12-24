import React from 'react';
import { fireEvent, render, waitFor } from '@testing-library/react-native';

const future = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
jest.mock('@/appointments/apptApi', () => {
  const actual = jest.requireActual('@/appointments/apptApi');
  return { apptDay: actual.apptDay, apptTime: actual.apptTime, isUpcoming: actual.isUpcoming, planPdfUrl: jest.fn().mockResolvedValue('https://x/plan.pdf'),
    apptApi: { mine: jest.fn(), pros: jest.fn(), slots: jest.fn(), book: jest.fn(), cancel: jest.fn(), planFiles: jest.fn() } };
});
const mockApi = jest.requireMock('@/appointments/apptApi').apptApi as Record<string, jest.Mock>;
jest.mock('@expo/vector-icons', () => ({ Ionicons: () => null, MaterialCommunityIcons: () => null }));
jest.mock('@/gym/useGym', () => ({ useGym: () => ({ info: { branches: [], plans: [], nutritionist: { name: 'Carlos', whatsapp: '7751260406' }, me: null, isStaff: false }, live: true, appFull: true }) }));
jest.mock('expo-router', () => {
  const R = require('react');
  return { useRouter: () => ({ push: jest.fn(), back: jest.fn() }), useFocusEffect: (cb: () => void) => R.useEffect(cb, [cb]) };
});
let mockGymId: string | null = 'g1';
jest.mock('@/gym/activeGym', () => ({ getActiveGymId: () => mockGymId }));
import AppointmentsScreen from '../../app/appointments';
import { NutritionProCards } from './NutritionPro';

const pro = { userId: 'p1', name: 'Carlos Ortiz', role: 'nutritionist', branches: ['Mundo Fit Centro'] };
const appt = (over: Record<string, unknown>) => ({ id: 'a1', startsAt: future(72), endsAt: future(72.5), minutes: 30, status: 'booked', branch: 'centro', branchName: 'Mundo Fit Centro', note: null, professionalId: 'p1', professionalName: 'Carlos Ortiz', canCancel: true, ...over });

beforeEach(() => {
  jest.clearAllMocks(); mockGymId = 'g1';
  mockApi.pros.mockResolvedValue([pro]);
  mockApi.slots.mockResolvedValue([{ date: '2026-12-01', slots: [{ startsAt: '2026-12-01T22:00:00Z', time: '16:00', branch: 'centro' }, { startsAt: '2026-12-01T22:30:00Z', time: '16:30', branch: 'centro' }] }]);
  mockApi.book.mockResolvedValue(appt({}));
  mockApi.planFiles.mockResolvedValue([]);
});

test('apartar: elige hora, deja nota y confirma', async () => {
  mockApi.mine.mockResolvedValue([]);
  const screen = await render(<AppointmentsScreen/>);
  await waitFor(() => expect(screen.getByText(/Con Carlos Ortiz/)).toBeTruthy());
  await waitFor(() => expect(screen.getByLabelText('4:00 p.m.')).toBeTruthy());
  await fireEvent.press(screen.getByLabelText('4:30 p.m.'));
  await fireEvent.press(screen.getByText('Apartar 4:30 p.m.'));
  await waitFor(() => expect(mockApi.book).toHaveBeenCalledWith('p1', '2026-12-01T22:30:00Z', ''));
  expect(await screen.findByText(/Listo:/)).toBeTruthy();
});

test('cita en menos de 24 h: no se cancela desde la app, se avisa por WhatsApp', async () => {
  mockApi.mine.mockResolvedValue([appt({ startsAt: future(5), endsAt: future(5.5), canCancel: false })]);
  const screen = await render(<AppointmentsScreen/>);
  await waitFor(() => expect(screen.getByText('Avisar por WhatsApp')).toBeTruthy());
  expect(screen.queryByText('Cancelar cita')).toBeNull();
});

test('Nutrición: el PDF más reciente y la próxima consulta', async () => {
  mockApi.planFiles.mockResolvedValue([{ id: 'f1', path: 'u/x.pdf', title: 'Plan diciembre', effectiveFrom: '2026-12-01', sizeBytes: 1000, createdAt: '', professionalName: 'Carlos Ortiz' }]);
  mockApi.mine.mockResolvedValue([appt({})]);
  const screen = await render(<NutritionProCards/>);
  await waitFor(() => expect(screen.getByText('Plan diciembre')).toBeTruthy());
  expect(screen.getByText(/Tu consulta:/)).toBeTruthy();
});

test('sin gimnasio: no se ofrece agendar con nadie, pero su PDF sigue ahí', async () => {
  mockGymId = null;
  mockApi.mine.mockResolvedValue([]);
  mockApi.planFiles.mockResolvedValue([{ id: 'f1', path: 'u/x.pdf', title: 'Plan diciembre', effectiveFrom: '2026-12-01', sizeBytes: 1000, createdAt: '', professionalName: null }]);
  const screen = await render(<NutritionProCards/>);
  await waitFor(() => expect(screen.getByText('Plan diciembre')).toBeTruthy());
  expect(screen.queryByText('Agenda tu consulta')).toBeNull();
  expect(mockApi.pros).not.toHaveBeenCalled();
});
