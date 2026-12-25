/** Fuentes de cada cálculo o recomendación de salud que muestra la app (Apple 1.4.1: con enlace y fáciles de encontrar). */
export type Source = { title: string; detail: string; url: string };
export type SourceTopic = 'calories' | 'protein' | 'smae' | 'volume' | 'strength' | 'health';
export const SOURCES: Record<SourceTopic, { title: string; how: string; items: Source[] }> = {
  calories: {
    title: 'Calorías del plan',
    how: 'Tu gasto en reposo sale de la fórmula Mifflin-St Jeor y se multiplica por tu nivel de actividad. Para bajar restamos 15 % y para subir sumamos 10 %; son ajustes generales de ATHLETE. Nunca sugerimos menos de 1,200 kcal en mujeres ni de 1,500 en hombres.',
    items: [
      { title: 'Mifflin y cols., 1990', detail: 'Fórmula para estimar el gasto de energía en reposo. American Journal of Clinical Nutrition.', url: 'https://pubmed.ncbi.nlm.nih.gov/2305711/' },
      { title: 'Guía de obesidad AHA/ACC, resumen clínico', detail: 'Calorías diarias habituales al bajar de peso: 1,200 a 1,500 en mujeres y 1,500 a 1,800 en hombres.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC5819889/table/T4' },
      { title: 'FAO, OMS y UNU, 2004', detail: 'Necesidades de energía según la actividad física.', url: 'https://www.fao.org/4/Y5686e/y5686e07.htm' },
    ],
  },
  protein: {
    title: 'Proteína',
    how: 'Usamos de 1.8 a 2.0 g por kilo de peso al día, dentro del rango que se recomienda a quien entrena.',
    items: [{ title: 'Jäger y cols., 2017', detail: 'Postura de la International Society of Sports Nutrition sobre proteína y ejercicio.', url: 'https://pubmed.ncbi.nlm.nih.gov/28642676/' }],
  },
  smae: {
    title: 'Equivalentes de alimentos',
    how: 'Las calorías y macros de cada ración son valores promedio por grupo del Sistema Mexicano de Alimentos Equivalentes (Pérez Lizaur y cols.).',
    items: [
      { title: 'UAM Xochimilco', detail: 'Material para entender el Sistema Mexicano de Alimentos Equivalentes.', url: 'https://repositorio.xoc.uam.mx/jspui/retrieve/1c20a869-8df1-4694-ab79-4b2a9c74be66/251120.pdf' },
      { title: 'Secretaría de Salud, NOM-043', detail: 'Norma mexicana de orientación alimentaria.', url: 'https://faolex.fao.org/docs/pdf/mex132618.pdf' },
    ],
  },
  volume: {
    title: 'Series por músculo a la semana',
    how: 'La franja es una referencia general para ganar músculo. En músculos pequeños usamos un mínimo menor, porque también trabajan en otros ejercicios.',
    items: [
      { title: 'Baz-Valle y cols., 2022', detail: 'Revisión sobre cuántas series semanales ayudan a ganar músculo. Journal of Human Kinetics.', url: 'https://pubmed.ncbi.nlm.nih.gov/35291645/' },
      { title: 'Schoenfeld y cols., 2019', detail: 'Efecto de hacer más o menos series en personas que ya entrenan.', url: 'https://pubmed.ncbi.nlm.nih.gov/30153194/' },
    ],
  },
  strength: {
    title: '1RM estimado y peso sugerido',
    how: 'Usamos la fórmula de Epley: peso × (1 + repeticiones ÷ 30). Es más confiable con pocas repeticiones.',
    items: [{ title: 'Mayhew y cols., 2008', detail: 'Qué tan exactas son las fórmulas para estimar el 1RM. Journal of Strength and Conditioning Research.', url: 'https://pubmed.ncbi.nlm.nih.gov/18714230/' }],
  },
  health: {
    title: 'Ficha de salud y actividad física',
    how: 'Las preguntas se basan en el PAR-Q, un cuestionario para saber si conviene consultar a un médico antes de entrenar. No es un diagnóstico.',
    items: [
      { title: 'PAR-Q revisado', detail: 'Cuestionario de aptitud para la actividad física. Canadian Family Physician.', url: 'https://pmc.ncbi.nlm.nih.gov/articles/PMC2328306/' },
      { title: 'OMS, 2020', detail: 'Directrices sobre actividad física y sedentarismo.', url: 'https://iris.who.int/handle/10665/336656' },
    ],
  },
};
export const SOURCE_TOPICS = Object.keys(SOURCES) as SourceTopic[];
