import type { ImageSourcePropType } from 'react-native';

/** En ATHLETE no hay fotos incluidas en la app: se usa la foto que el gym subió (photoUrl), si la hay. */
export function branchImage(b: { slug: string; photoUrl?: string | null } | null | undefined): ImageSourcePropType | null {
  return b?.photoUrl ? { uri: b.photoUrl } : null;
}
