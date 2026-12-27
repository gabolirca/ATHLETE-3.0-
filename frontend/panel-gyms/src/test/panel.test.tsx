import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { api } from '../api/client';
import { App } from '../App';
import { BranchesPlansPage } from '../pages/BranchesPlansPage';
import { BrandPage } from '../pages/BrandPage';
import { CoachPage } from '../pages/CoachPage';
import { BillingPage } from '../pages/BillingPage';
import { CodesPage } from '../pages/CodesPage';
import { NoticesPage } from '../pages/NoticesPage';
import { DashboardPage } from '../pages/DashboardPage';
import { ExitsPage } from '../pages/ExitsPage';
import { UsersPage } from '../pages/UsersPage';
import { LircaAdminPage } from '../pages/LircaAdminPage';
import { MembersPage } from '../pages/MembersPage';
import { NutritionPage } from '../pages/NutritionPage';
import { RoutineLibraryPage } from '../pages/RoutineLibraryPage';
import { TeamPage } from '../pages/TeamPage';

describe('Panel multi-gym ATHLETE', () => {
  it('LIRCA entra al inicio con resumen y cambia de gimnasio desde el menú', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Iniciar sesión' }));

    expect(await screen.findByText('Usuarios nuevos por mes')).toBeInTheDocument();
    expect(screen.getByText('Cuentas ATHLETE')).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Elegir gimnasio'), { target: { value: 'gym-titanes' } });
    fireEvent.click(screen.getByRole('button', { name: 'Ir a Resumen' }));
    expect(await screen.findByText('Sesiones de hoy')).toBeInTheDocument();
  });

  it('los grupos del menú se pliegan y despliegan', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Iniciar sesión' }));
    await screen.findByText('Usuarios nuevos por mes');
    fireEvent.click(screen.getByRole('button', { name: 'Cerrar Contenido' }));
    expect(screen.queryByRole('button', { name: 'Ir a Biblioteca ATHLETE' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Abrir Contenido' }));
    expect(screen.getByRole('button', { name: 'Ir a Biblioteca ATHLETE' })).toBeInTheDocument();
  });

  it('avisos a la app: pide confirmar antes de enviar y no deja mandar vacío ni a Mundo Fit', async () => {
    render(<NoticesPage />);
    expect(await screen.findByText(/le llegaría a 48 personas/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Enviar aviso' })).toBeDisabled();
    expect(screen.queryByRole('option', { name: /Mundo Fit/ })).not.toBeInTheDocument();
    fireEvent.change(screen.getByLabelText(/^Título/), { target: { value: 'Nueva función' } });
    fireEvent.change(screen.getByLabelText(/^Mensaje/), { target: { value: 'Ya puedes canjear códigos.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Enviar aviso' }));
    expect(screen.queryByText(/Aviso enviado/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Sí, enviar' }));
    expect(await screen.findByText('Aviso enviado a 48 personas.')).toBeInTheDocument();
    expect(await screen.findByText('Ya puedes canjear códigos.')).toBeInTheDocument();
  });

  it('entra con código por correo en LoginPage', async () => {
    render(<App />);
    fireEvent.click(await screen.findByRole('button', { name: 'Entrar con código por correo' }));
    fireEvent.click(screen.getByRole('button', { name: 'Enviarme un código' }));
    expect(await screen.findByText(/Te mandamos un código/i)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Código de 6 dígitos'), { target: { value: '123456' } });
    fireEvent.click(screen.getByRole('button', { name: 'Entrar con el código' }));
    expect(await screen.findByText('Usuarios nuevos por mes')).toBeInTheDocument();
  });

  it('muestra estadísticas numéricas en Inicio', async () => {
    await api.signInWithPassword('gabo@lirca.com.mx', 'demo');
    render(<DashboardPage gymId="gym-titanes" />);
    expect(await screen.findByText('84')).toBeInTheDocument();
    expect(screen.getByText('312')).toBeInTheDocument();
    expect(screen.getByText('Horas pico')).toBeInTheDocument();
  });

  it('gestiona solicitudes pendientes, filtro en gracia y altas en Socios', async () => {
    await api.signInWithPassword('gabo@lirca.com.mx', 'demo');
    const info = await api.gymInfo('gym-titanes');
    render(<MembersPage gymId="gym-titanes" branches={info.branches} plans={info.plans} />);

    expect(await screen.findByText(/Solicitudes pendientes/i)).toBeInTheDocument();
    expect(screen.getByText('Camila Mendoza')).toBeInTheDocument();
    expect(screen.getByText('En gracia (3 d)')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Dar de alta a Camila Mendoza' }));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar membresía del socio' }));

    await waitFor(() => {
      expect(screen.getByText(/Membresía guardada para Camila Mendoza/i)).toBeInTheDocument();
    });
  });

  it('permite editar días de gracia, sedes y membresías', async () => {
    await api.signInWithPassword('gabo@lirca.com.mx', 'demo');
    const info = await api.gymInfo('gym-titanes');
    render(<BranchesPlansPage gym={info} onRefresh={async () => {}} />);

    const graceInput = screen.getByLabelText('Días de gracia del gimnasio');
    fireEvent.change(graceInput, { target: { value: '7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar días de gracia' }));

    expect(await screen.findByText(/Días de gracia actualizados a 7/i)).toBeInTheDocument();
  });

  it('administra equipo por sede o todas las sedes', async () => {
    await api.signInWithPassword('gabo@lirca.com.mx', 'demo');
    const info = await api.gymInfo('gym-titanes');
    render(<TeamPage gymId="gym-titanes" branches={info.branches} />);

    expect(await screen.findByText('Laura Recepción')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Correo electrónico'), { target: { value: 'nuevo@titanes.mx' } });
    fireEvent.change(screen.getByLabelText('Nombre'), { target: { value: 'Carlos Coach' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar integrante del equipo' }));

    expect(await screen.findByText('Carlos Coach')).toBeInTheDocument();
  });

  it('muestra solo clientes vinculados al coach y crea biseries al fallo', async () => {
    await api.signInWithPassword('gabo@lirca.com.mx', 'demo');
    render(<CoachPage gymId="gym-titanes" />);

    expect(await screen.findByText('Mis clientes vinculados (2)')).toBeInTheDocument();
    expect(screen.queryByText('Andrés Morales')).not.toBeInTheDocument();

    fireEvent.change(screen.getByLabelText('Nombre del programa o bloque'), {
      target: { value: 'Empuje Biserie Test' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar programa de entrenamiento' }));
    expect(await screen.findByText('Empuje Biserie Test')).toBeInTheDocument();
  });

  it('muestra pacientes, PDFs, citas y notas de salud del nutriólogo', async () => {
    await api.signInWithPassword('gabo@lirca.com.mx', 'demo');
    render(<NutritionPage gymId="gym-titanes" />);

    expect(await screen.findByText('Mis pacientes (2)')).toBeInTheDocument();
    expect(await screen.findByDisplayValue(/Hipotiroidismo controlado/i)).toBeInTheDocument();
    expect(screen.getByText('Citas y disponibilidad')).toBeInTheDocument();
  });

  it('actualiza la marca del gimnasio desde BrandPage', async () => {
    await api.signInWithPassword('gabo@lirca.com.mx', 'demo');
    const info = await api.gymInfo('gym-titanes');
    render(<BrandPage gymId="gym-titanes" gymName={info.name} brand={info.brand} onRefresh={async () => {}} />);

    fireEvent.change(screen.getByLabelText('Frase o eslogan'), { target: { value: 'Nueva frase 2027' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar marca del gimnasio' }));
    expect(await screen.findByText(/Marca del gimnasio actualizada/i)).toBeInTheDocument();
  });

  it('permite a LIRCA listar y dar de alta un nuevo gimnasio', async () => {
    await api.signInWithPassword('gabo@lirca.com.mx', 'demo');
    render(<LircaAdminPage />);

    expect(await screen.findByAltText('Logotipo LIRCA')).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Nombre del gimnasio'), { target: { value: 'Iron House' } });
    fireEvent.change(screen.getByLabelText('Nombre del dueño'), { target: { value: 'Elena Ruiz' } });
    fireEvent.change(screen.getByLabelText('Correo del dueño'), { target: { value: 'elena@ironhouse.mx' } });
    fireEvent.click(screen.getByRole('button', { name: 'Crear gimnasio en plataforma' }));

    expect(await screen.findByText(/Gimnasio "Iron House" creado/i)).toBeInTheDocument();
  });

  it('integra la Biblioteca ATHLETE y bloquea acceso a gym ajeno', async () => {
    await api.signInWithPassword('recepcion@otro.mx', 'demo');
    await expect(api.gymInfo('gym-inexistente')).rejects.toThrow('ATHLETE:FORBIDDEN');
    await expect(api.platformListGyms()).rejects.toThrow('ATHLETE:FORBIDDEN');

    render(<RoutineLibraryPage />);
    expect(await screen.findByText('Full Body Principiantes ATHLETE')).toBeInTheDocument();
  });

  it('LIRCA ve usuarios por gimnasio, bajas para invitar y cobro', async () => {
    await api.signInWithPassword('gabo@lirca.com.mx', 'demo');
    const u = render(<UsersPage />);
    expect(await screen.findByText('Sofía Herrera')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Solo ATHLETE' }));
    expect(await screen.findByText('Lucía Pérez')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Sofía Herrera')).not.toBeInTheDocument());
    u.unmount();

    const e = render(<ExitsPage />);
    expect(await screen.findByText('Dejó de pagar')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Invitar a Andrés Morales' }));
    expect(await screen.findByText(/Invitación enviada a 1/)).toBeInTheDocument();
    e.unmount();

    render(<BillingPage />);
    expect((await screen.findAllByText('Vigentes en el mes')).length).toBeGreaterThan(0);
    expect(screen.getByText('488')).toBeInTheDocument();
  });

  it('LIRCA pone precio a un gimnasio, registra el pago del corte y ve a quién se cobró', async () => {
    await api.signInWithPassword('gabo@lirca.com.mx', 'demo');
    render(<BillingPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Precio de Zona Norte Club' }));
    fireEvent.change(screen.getByLabelText(/precio por socio al mes/), { target: { value: '20' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar precio' }));
    expect(await screen.findByText('$3,400')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Socios de Titanes Gym en noviembre 2026' }));
    expect(await screen.findByText('Marco Ejemplo')).toBeTruthy();
    expect(screen.getByText('Vencido', { selector: '.badge' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Registrar pago de Titanes Gym, noviembre 2026' }));
    fireEvent.change(screen.getByLabelText('Forma de pago'), { target: { value: 'cash' } });
    fireEvent.click(screen.getByRole('button', { name: 'Guardar pago' }));
    expect(await screen.findByText('Todo al corriente')).toBeTruthy();
    expect(screen.getByText(/22 de diciembre · Efectivo/)).toBeTruthy();
  });

  it('LIRCA crea un código de atleta y edita el plan de un usuario', async () => {
    await api.signInWithPassword('gabo@lirca.com.mx', 'demo');
    const c = render(<CodesPage />);
    expect(await screen.findByText('ANAFIT')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo código' }));
    fireEvent.change(screen.getByLabelText('Atleta'), { target: { value: 'Carla Run' } });
    fireEvent.change(screen.getByLabelText('Código'), { target: { value: 'carla run' } });
    fireEvent.change(screen.getByLabelText('Regalo'), { target: { value: 'pro' } });
    fireEvent.change(screen.getByLabelText('Tiempo del regalo'), { target: { value: 'P1W' } });
    expect(screen.getByText(/sin renovación automática/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar código' }));
    expect(await screen.findByText('Código CARLARUN guardado.')).toBeInTheDocument();
    expect(await screen.findByText('7 días de Pro')).toBeInTheDocument();
    expect(screen.getAllByText('Falta crearlo en Apple').length).toBeGreaterThan(0);
    c.unmount();

    render(<UsersPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Ver o editar a Lucía Pérez' }));
    expect(await screen.findByText(/Entró con el código ANAFIT/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Guardar plan' }));
    expect(await screen.findByText(/Cortesía activada por 30 días/)).toBeInTheDocument();
  });
});
