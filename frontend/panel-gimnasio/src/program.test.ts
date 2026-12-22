import { describe, expect, test } from 'vitest';
import { draftFromTemplate, emptyProgram, toProgram } from './ProgramBuilder';
import { programHtml, programText } from './programPoster';

const catalog = [{ slug: 'bench-press', name: 'Press de banca', modality: 'strength', muscles: 'Pecho' }, { slug: 'dumbbell-fly', name: 'Aperturas', modality: 'strength', muscles: 'Pecho' }];

describe('constructor de rutinas', () => {
  test('nada viene prellenado: sin series no se guarda', () => {
    const d = emptyProgram(); d.name = 'Rutina CO';
    expect(toProgram(d).error).toContain('no tiene ejercicios');
    d.days[0]!.blocks.push({ restSeconds: '', exercises: [{ slug: 'bench-press', sets: '', reps: '', weightKg: '', notes: '' }] });
    expect(toProgram(d).error).toContain('series');
  });

  test('biserie con reps libres, peso y nota; hoja y texto con "VS"', () => {
    const d = emptyProgram(); d.name = 'Rutina CO'; d.days[0]!.name = 'Día 1 · Pecho y brazo';
    d.days[0]!.blocks.push({ restSeconds: '90', exercises: [
      { slug: 'bench-press', sets: '4', reps: '10-12', weightKg: '40', notes: '' },
      { slug: 'dumbbell-fly', sets: '4', reps: 'al fallo', weightKg: '', notes: 'Drop set' }] });
    const { program } = toProgram(d);
    expect(program!.days[0]!.blocks[0]).toEqual({ restSeconds: 90, exercises: [
      { slug: 'bench-press', sets: 4, reps: '10-12', weightKg: 40, notes: null },
      { slug: 'dumbbell-fly', sets: 4, reps: 'al fallo', weightKg: null, notes: 'Drop set' }] });
    expect(programText(program!, catalog, 'Ana López')).toContain('1. Press de banca 4 × 10-12 · 40 kg VS Aperturas 4 × al fallo (Drop set) · descanso 90 s');
    const html = programHtml(program!, catalog, { base: '/', coach: 'Carlos Ortiz' });
    expect(html).toContain('<h1>Pecho y brazo</h1>');
    expect(html).toContain('class="vs">VS');
    expect(html).toContain('CARLOS ORTIZ');
  });

  test('las plantillas viejas se abren como un día con un bloque por ejercicio', () => {
    const d = draftFromTemplate({ id: 't', name: 'Pierna', notes: null, program: null, updatedAt: '', exercises: [{ slug: 'bench-press', sets: 3, reps: 10, restSeconds: 60 }] });
    expect(d.days).toEqual([{ name: 'Pierna', notes: '', blocks: [{ restSeconds: '60', exercises: [{ slug: 'bench-press', sets: '3', reps: '10', weightKg: '', notes: '' }] }] }]);
  });
});
