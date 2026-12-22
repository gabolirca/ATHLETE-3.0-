import type { SmaeGroup } from './smae';

/**
 * Banco de imágenes de alimentos: íconos 3D de Microsoft Fluent Emoji (licencia MIT, ver LICENSE-fluent-emoji.txt
 * junto a los PNG). La llave es el nombre del archivo: assets/foods/<icon>.png en la app y alimentos/<icon>.png en el panel.
 *
 * Las porciones son de referencia del SMAE (1 equivalente). El nutriólogo puede pedir otras en su plan.
 */
export const FOOD_ICONS = [
  'avocado', 'bacon', 'baguette-bread', 'banana', 'beans', 'bell-pepper', 'beverage-box', 'blueberries', 'bowl-with-spoon',
  'bread', 'broccoli', 'brown-mushroom', 'butter', 'candy', 'carrot', 'cheese-wedge', 'cherries', 'chocolate-bar', 'cookie',
  'cooked-rice', 'croissant', 'cucumber', 'cup-with-straw', 'cut-of-meat', 'ear-of-corn', 'egg', 'eggplant', 'fish', 'flatbread',
  'glass-of-milk', 'grapes', 'green-apple', 'green-salad', 'herb', 'honey-pot', 'hot-beverage', 'hot-dog', 'hot-pepper', 'jar',
  'kiwi-fruit', 'leafy-green', 'lemon', 'mango', 'meat-on-bone', 'melon', 'olive', 'onion', 'pancakes', 'peach', 'peanuts', 'pear',
  'pineapple', 'popcorn', 'potable-water', 'potato', 'poultry-leg', 'red-apple', 'roasted-sweet-potato', 'shrimp', 'spaghetti',
  'strawberry', 'tangerine', 'teacup-without-handle', 'tomato', 'tumbler-glass', 'watermelon',
] as const;
export type FoodIcon = (typeof FOOD_ICONS)[number];

/** Ícono que representa a cada grupo del SMAE. */
export const GROUP_ICON: Record<SmaeGroup, FoodIcon> = {
  verduras: 'broccoli', frutas: 'red-apple', cereales_sin_grasa: 'flatbread', cereales_con_grasa: 'croissant', leguminosas: 'beans',
  aoa_muy_bajo: 'poultry-leg', aoa_bajo: 'cut-of-meat', aoa_moderado: 'egg', aoa_alto: 'bacon',
  leche_descremada: 'glass-of-milk', leche_semidescremada: 'glass-of-milk', leche_entera: 'glass-of-milk', leche_con_azucar: 'beverage-box',
  grasas_sin_proteina: 'avocado', grasas_con_proteina: 'peanuts', azucares_sin_grasa: 'honey-pot', azucares_con_grasa: 'chocolate-bar',
  libres: 'potable-water',
};

export type Food = { name: string; portion: string; group: SmaeGroup; icon: FoodIcon };

const f = (group: SmaeGroup, icon: FoodIcon, name: string, portion: string): Food => ({ name, portion, group, icon });

/** Alimentos comunes en México con la porción de 1 equivalente. */
export const FOODS: readonly Food[] = [
  f('verduras', 'broccoli', 'Brócoli cocido', '½ taza'),
  f('verduras', 'carrot', 'Zanahoria', '½ taza'),
  f('verduras', 'tomato', 'Jitomate', '1 pieza'),
  f('verduras', 'cucumber', 'Pepino', '1 taza'),
  f('verduras', 'leafy-green', 'Lechuga o espinaca cruda', '1 taza'),
  f('verduras', 'green-salad', 'Ensalada verde', '1 taza'),
  f('verduras', 'brown-mushroom', 'Champiñones', '1 taza'),
  f('verduras', 'bell-pepper', 'Pimiento', '½ taza'),
  f('verduras', 'onion', 'Cebolla', '½ taza'),
  f('verduras', 'eggplant', 'Berenjena cocida', '½ taza'),
  f('frutas', 'red-apple', 'Manzana', '1 chica'),
  f('frutas', 'green-apple', 'Manzana verde', '1 chica'),
  f('frutas', 'banana', 'Plátano', '½ pieza'),
  f('frutas', 'tangerine', 'Mandarina', '2 piezas'),
  f('frutas', 'mango', 'Mango', '½ pieza'),
  f('frutas', 'pineapple', 'Piña', '¾ taza'),
  f('frutas', 'melon', 'Melón', '1 taza'),
  f('frutas', 'watermelon', 'Sandía', '1 taza'),
  f('frutas', 'strawberry', 'Fresas', '1 taza'),
  f('frutas', 'grapes', 'Uvas', '18 piezas'),
  f('frutas', 'pear', 'Pera', '½ pieza'),
  f('frutas', 'peach', 'Durazno', '2 piezas'),
  f('frutas', 'kiwi-fruit', 'Kiwi', '1½ piezas'),
  f('frutas', 'blueberries', 'Moras', '¾ taza'),
  f('frutas', 'cherries', 'Cerezas', '20 piezas'),
  f('cereales_sin_grasa', 'flatbread', 'Tortilla de maíz', '1 pieza'),
  f('cereales_sin_grasa', 'cooked-rice', 'Arroz cocido', '⅓ taza'),
  f('cereales_sin_grasa', 'baguette-bread', 'Bolillo sin migajón', '½ pieza'),
  f('cereales_sin_grasa', 'bread', 'Pan de caja', '1 rebanada'),
  f('cereales_sin_grasa', 'bowl-with-spoon', 'Avena en hojuelas', '⅓ taza'),
  f('cereales_sin_grasa', 'spaghetti', 'Pasta cocida', '⅓ taza'),
  f('cereales_sin_grasa', 'potato', 'Papa cocida', '½ pieza'),
  f('cereales_sin_grasa', 'roasted-sweet-potato', 'Camote cocido', '⅓ taza'),
  f('cereales_sin_grasa', 'ear-of-corn', 'Elote desgranado', '½ taza'),
  f('cereales_sin_grasa', 'popcorn', 'Palomitas naturales', '2½ tazas'),
  f('cereales_con_grasa', 'flatbread', 'Tortilla de harina', '1 pieza'),
  f('cereales_con_grasa', 'croissant', 'Pan dulce', '½ pieza chica'),
  f('cereales_con_grasa', 'cookie', 'Galletas', '2 piezas'),
  f('cereales_con_grasa', 'pancakes', 'Hot cake', '1 chico'),
  f('leguminosas', 'beans', 'Frijol cocido', '½ taza'),
  f('leguminosas', 'beans', 'Lenteja cocida', '½ taza'),
  f('leguminosas', 'beans', 'Garbanzo cocido', '½ taza'),
  f('aoa_muy_bajo', 'poultry-leg', 'Pechuga de pollo sin piel', '40 g'),
  f('aoa_muy_bajo', 'fish', 'Atún en agua o pescado blanco', '40 g'),
  f('aoa_muy_bajo', 'egg', 'Claras de huevo', '2 piezas'),
  f('aoa_muy_bajo', 'shrimp', 'Camarón cocido', '5 piezas'),
  f('aoa_bajo', 'cut-of-meat', 'Bistec de res', '30 g'),
  f('aoa_bajo', 'cheese-wedge', 'Queso fresco', '40 g'),
  f('aoa_moderado', 'egg', 'Huevo entero', '1 pieza'),
  f('aoa_moderado', 'meat-on-bone', 'Carne molida', '30 g'),
  f('aoa_moderado', 'cheese-wedge', 'Queso Oaxaca o panela', '30 g'),
  f('aoa_alto', 'bacon', 'Chorizo o tocino', '30 g'),
  f('aoa_alto', 'hot-dog', 'Salchicha', '1 pieza'),
  f('aoa_alto', 'cheese-wedge', 'Queso amarillo', '1 rebanada'),
  f('leche_descremada', 'glass-of-milk', 'Leche descremada', '1 taza'),
  f('leche_descremada', 'glass-of-milk', 'Yogur natural light', '1 taza'),
  f('leche_semidescremada', 'glass-of-milk', 'Leche semidescremada', '1 taza'),
  f('leche_entera', 'glass-of-milk', 'Leche entera', '1 taza'),
  f('leche_con_azucar', 'beverage-box', 'Leche con chocolate', '1 taza'),
  f('leche_con_azucar', 'cup-with-straw', 'Yogur de sabor', '1 taza'),
  f('grasas_sin_proteina', 'avocado', 'Aguacate', '⅓ de pieza'),
  f('grasas_sin_proteina', 'olive', 'Aceite de oliva o vegetal', '1 cucharadita'),
  f('grasas_sin_proteina', 'butter', 'Crema', '1 cucharada'),
  f('grasas_con_proteina', 'peanuts', 'Cacahuates', '10 piezas'),
  f('grasas_con_proteina', 'peanuts', 'Almendras', '14 piezas'),
  f('grasas_con_proteina', 'jar', 'Crema de cacahuate', '1 cucharada'),
  f('azucares_sin_grasa', 'honey-pot', 'Miel o azúcar', '2 cucharaditas'),
  f('azucares_sin_grasa', 'tumbler-glass', 'Agua de sabor o refresco', '½ taza'),
  f('azucares_sin_grasa', 'candy', 'Dulce o caramelo', '2 piezas'),
  f('azucares_con_grasa', 'chocolate-bar', 'Chocolate', '1 chico'),
  f('azucares_con_grasa', 'jar', 'Cajeta', '1 cucharada'),
  f('libres', 'potable-water', 'Agua natural', 'libre'),
  f('libres', 'hot-beverage', 'Café sin azúcar', 'libre'),
  f('libres', 'teacup-without-handle', 'Té sin azúcar', 'libre'),
  f('libres', 'lemon', 'Limón', 'libre'),
  f('libres', 'hot-pepper', 'Salsa o chile', 'libre'),
  f('libres', 'herb', 'Hierbas y especias', 'libre'),
];

export const foodsOfGroup = (g: SmaeGroup): Food[] => FOODS.filter((x) => x.group === g);
