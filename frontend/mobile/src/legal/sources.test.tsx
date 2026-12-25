import { Linking } from 'react-native';
import { fireEvent, render } from '@testing-library/react-native';
import SourcesScreen from '../../app/sources';
import { SOURCES, SOURCE_TOPICS } from './sources';

jest.mock('expo-router', () => ({ useRouter: () => ({ canGoBack: () => true, back: jest.fn(), replace: jest.fn(), push: jest.fn() }) }));

it('cada tema de salud tiene al menos una fuente con enlace seguro, y se abre al tocarla', async () => {
  for (const t of SOURCE_TOPICS) { expect(SOURCES[t].items.length).toBeGreaterThan(0); for (const x of SOURCES[t].items) expect(x.url).toMatch(/^https:\/\//); }
  const open = jest.spyOn(Linking, 'openURL').mockResolvedValue(true as never);
  const v = await render(<SourcesScreen/>);
  await fireEvent.press(v.getByLabelText('Abrir fuente: Mifflin y cols., 1990'));
  expect(open).toHaveBeenCalledWith('https://pubmed.ncbi.nlm.nih.gov/2305711/');
});
