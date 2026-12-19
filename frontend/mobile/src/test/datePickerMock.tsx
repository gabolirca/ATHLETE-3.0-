// Calendario nativo de prueba: un botón que elige el 15 de marzo de 1998.
import { Pressable, Text } from 'react-native';
export default function MockPicker({ onChange }: { onChange: (e: unknown, d?: Date) => void }) {
  return <Pressable accessibilityRole="button" onPress={() => onChange({ type: 'set' }, new Date(1998, 2, 15, 12))}><Text>elegir 15/03/1998</Text></Pressable>;
}
export const DateTimePickerAndroid = { open: jest.fn() };
