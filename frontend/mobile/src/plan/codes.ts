/** Código de atleta: solo letras, números y guiones, en mayúsculas (como los genera el panel de ATHLETE). */
export const cleanCode = (v: string) => v.toUpperCase().normalize('NFD').replace(/[^A-Z0-9-]/g, '').slice(0, 24);
