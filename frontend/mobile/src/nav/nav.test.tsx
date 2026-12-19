import { fireEvent, render } from '@testing-library/react-native';
import { AnimatedTabBar } from './AnimatedTabBar';
import { MenuContent } from './SideMenu';
import { closeSideMenu, isSideMenuOpen, openSideMenu } from './sideMenuStore';

const mockPush = jest.fn();
jest.mock('expo-router', () => ({ useRouter: () => ({ push: mockPush }) }));
jest.mock('react-native-safe-area-context', () => ({ useSafeAreaInsets: () => ({ top: 0, bottom: 0, left: 0, right: 0 }) }));
jest.mock('@/profile/avatar', () => ({ useAvatar: () => null }));
jest.mock('@/chat/useUnreadChats', () => ({ useUnreadChats: () => 3 }));
jest.mock('@/data/MobileTrainingContext', () => ({ useTrainingRepository: () => ({ getPreferences: async () => ({ displayName: 'Gabo' }) }) }));
let mockAuth: unknown = { status: 'signed_in', user: { id: 'u1', email: 'gabo@test.local' } };
jest.mock('@/account/AccountProvider', () => ({ useOptionalAccount: () => ({ auth: mockAuth, signOut: jest.fn() }) }));

describe('menú lateral', () => {
  beforeEach(() => { mockPush.mockClear(); mockAuth = { status: 'signed_in', user: { id: 'u1', email: 'gabo@test.local' } }; });

  it('abre y cierra desde cualquier lado', () => {
    openSideMenu(); expect(isSideMenuOpen()).toBe(true);
    closeSideMenu(); expect(isSideMenuOpen()).toBe(false);
  });

  it('con cuenta muestra mensajes con su globito y lleva a cada pantalla', async () => {
    const screen = await render(<MenuContent/>);
    expect(await screen.findByText('Gabo')).toBeTruthy();
    expect(screen.getByText('gabo@test.local')).toBeTruthy();
    expect(screen.getByLabelText('Mensajes, 3 sin leer')).toBeTruthy();
    await fireEvent.press(screen.getByLabelText('Ajustes'));
    expect(mockPush).toHaveBeenCalledWith('/settings');
    await fireEvent.press(screen.getByLabelText('Ver mi perfil'));
    expect(mockPush).toHaveBeenCalledWith('/profile');
    expect(screen.getByText('Cerrar sesión')).toBeTruthy();
  });

  it('sin cuenta no muestra lo que necesita sesión', async () => {
    mockAuth = { status: 'signed_out' };
    const screen = await render(<MenuContent/>);
    expect(await screen.findByText('Historial')).toBeTruthy();
    expect(screen.queryByText('Mensajes')).toBeNull();
    expect(screen.queryByText('Mi gimnasio')).toBeNull();
    expect(screen.queryByText('Cerrar sesión')).toBeNull();
  });
});

describe('barra de abajo animada', () => {
  const items = [
    { name: 'index', title: 'Inicio', icon: 'home-outline', active: 'home' },
    { name: 'train', title: 'Entrenar', icon: 'barbell-outline', active: 'barbell' },
  ] as const;
  const state = { index: 0, routes: [{ key: 'k-index', name: 'index' }, { key: 'k-train', name: 'train' }] };

  it('cambia de pestaña y no navega si ya estás en ella', async () => {
    const navigateToTab = jest.fn();
    const emitter = { emit: jest.fn(() => ({ defaultPrevented: false })) };
    const screen = await render(<AnimatedTabBar state={state as never} descriptors={{} as never} emitter={emitter as never} navigateToTab={navigateToTab} insets={{ top: 0, bottom: 0, left: 0, right: 0 }} items={items}/>);
    await fireEvent.press(screen.getByLabelText('Entrenar'));
    expect(navigateToTab).toHaveBeenCalledWith('k-train');
    await fireEvent.press(screen.getByLabelText('Inicio'));
    expect(navigateToTab).toHaveBeenCalledTimes(1);
    expect(screen.getByLabelText('Inicio').props.accessibilityState).toEqual({ selected: true });
  });
});
