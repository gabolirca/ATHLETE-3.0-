import * as ImagePicker from 'expo-image-picker';
import { manipulateAsync, SaveFormat } from 'expo-image-manipulator';

/**
 * Toma o elige una foto y la reduce a 768 px en JPEG (unos 60–100 KB): la IA reconoce igual el platillo y responde
 * mucho más rápido (con fotos de ~170 KB tardaba 11–19 s; con ~30 KB, 4 s).
 * Devuelve null si el usuario cancela o niega el permiso. La foto no se guarda en la app.
 */
export async function pickFoodPhoto(source: 'camera' | 'library', onPicked?: () => void): Promise<{ base64: string } | { denied: true } | null> {
  const perm = source === 'camera' ? await ImagePicker.requestCameraPermissionsAsync() : await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!perm.granted) return { denied: true };
  const opts: ImagePicker.ImagePickerOptions = { mediaTypes: ['images'], quality: 0.8, exif: false };
  const picked = source === 'camera' ? await ImagePicker.launchCameraAsync(opts) : await ImagePicker.launchImageLibraryAsync(opts);
  if (picked.canceled || !picked.assets?.[0]) return null;
  onPicked?.(); // la pantalla muestra la animación desde ya, mientras se reduce la foto
  const asset = picked.assets[0];
  const resize = (asset.width ?? 0) > (asset.height ?? 0) ? { width: 768 } : { height: 768 };
  const small = await manipulateAsync(asset.uri, [{ resize }], { compress: 0.55, format: SaveFormat.JPEG, base64: true });
  if (!small.base64) return null;
  return { base64: small.base64 };
}
