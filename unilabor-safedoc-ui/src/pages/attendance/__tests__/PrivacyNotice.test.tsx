import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { AttendanceSettingsPage } from '../AttendanceSettingsPage';
import { MyVacationsPage } from '../../MyVacationsPage';
import { ConfirmHost } from '../../../components/ConfirmHost';
import { addDaysIso, todayIso } from '../../../components/attendance/shared/format';
import type { MyPrivacy } from '../../../api/service.api-attendance-privacy';
import * as notify from '../../../utils/notify';
import { callsTo, httpError, installHarness, renderPage, respond } from './harness';

vi.mock('../../../api/axios', async () => (await import('./harness')).axiosModule());
vi.mock('../../../utils/notify', async () => (await import('./harness')).notifyModule());
vi.mock('../../../components/helpdesk/SignaturePad', () => ({
  SignaturePad: ({ onChange }: { onChange: (value: string) => void }) => (
    <button type="button" onClick={() => onChange('data:image/png;base64,firma')}>trazar</button>
  ),
}));
installHarness();

const notice = { id: 7, version: 2, title: 'Aviso de privacidad', body: 'Texto completo del aviso. '.repeat(6), enforced_from: '2026-12-01' as string | null, enforced: true };
const overview = (pending: typeof notice | null, privacy: MyPrivacy = { signed_at: null, biometrics_withdrawn_at: null }) => ({
  privacy,
  today: '2026-12-16',
  profile: { id: 1, full_name: 'Ana López' },
  year_summaries: { current_year: 2027, years: [] },
  hire_date: '2020-01-01', privileged: false, semesters: [], requests: [], incidents: [], unread_notices: 0,
  pending_privacy_notice: pending,
});

describe('Mis vacaciones · aviso de privacidad', () => {
  const open = async (pending: typeof notice | null) => {
    let signed = !pending;
    respond('GET', '/my/vacations', () => overview(signed ? null : pending));
    respond('GET', '/my/vacations/notices', []);
    respond('POST', '/my/vacations/privacy-notice/sign', () => { signed = true; return { ok: true }; });
    await renderPage(<MyVacationsPage />, '/rh/my-vacations');
  };

  it('bloquea la solicitud hasta firmar; despues desaparecen aviso y candado', async () => {
    await open(notice);
    expect(await screen.findByRole('button', { name: /Solicitar vacaciones/ })).toBeDisabled();
    expect(screen.getByText('Bloqueado')).toBeInTheDocument();
    const sign = screen.getByRole('button', { name: 'Firmar aviso' });
    expect(sign).toBeDisabled();
    fireEvent.click(screen.getByText('trazar'));
    fireEvent.click(sign);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Firmar aviso' })).not.toBeInTheDocument());
    expect(callsTo('POST', '/my/vacations/privacy-notice/sign')[0].data).toEqual({ notice_id: 7, signature: 'data:image/png;base64,firma' });
    expect(screen.getByRole('button', { name: /Solicitar vacaciones/ })).toBeEnabled();
  });

  it.each([
    ['con fecha futura', '2099-01-15', /Desde el 15 ene 2099 será necesario/],
    ['sin bloqueo', null, /^Léelo y fírmalo$/],
  ])('%s pide la firma sin candado', async (_name, enforced_from, text) => {
    await open({ ...notice, enforced_from, enforced: false });
    expect(await screen.findByText(text)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Firmar aviso' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Solicitar vacaciones/ })).toBeEnabled();
  });

  it('si la firma falla, el candado sigue', async () => {
    await open(notice);
    respond('POST', '/my/vacations/privacy-notice/sign', () => { throw httpError(409, { message: 'El aviso cambió.' }); });
    fireEvent.click(await screen.findByText('trazar'));
    fireEvent.click(screen.getByRole('button', { name: 'Firmar aviso' }));
    await waitFor(() => expect(notify.notifyError).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: /Solicitar vacaciones/ })).toBeDisabled();
  });

  it('sin aviso pendiente no hay tarjeta ni candado', async () => {
    await open(null);
    expect(await screen.findByRole('button', { name: /Solicitar vacaciones/ })).toBeEnabled();
    expect(screen.queryByText('Texto del aviso')).not.toBeInTheDocument();
  });
});

describe('Mis vacaciones · mi aviso firmado', () => {
  const SIGNED = '2026-12-20T18:00:00Z';
  const open = async (privacy: MyPrivacy) => {
    let current = privacy;
    respond('GET', '/my/vacations', () => overview(null, current));
    respond('GET', '/my/vacations/notices', []);
    respond('GET', '/my/vacations/privacy-notice', { ...notice, signed_at: SIGNED, is_current: true });
    respond('POST', '/my/vacations/biometric-consent', () => { current = { ...current, biometrics_withdrawn_at: null }; return { ok: true }; });
    await renderPage(<MyVacationsPage />, '/rh/my-vacations');
    await screen.findByRole('button', { name: /Solicitar vacaciones/ });
  };

  it('sin firma no se ofrece; firmado se puede volver a leer', async () => {
    await open({ signed_at: null, biometrics_withdrawn_at: null });
    expect(screen.queryByRole('button', { name: 'Mi aviso de privacidad' })).not.toBeInTheDocument();
  });

  it('abre el texto firmado, sin pedir otra firma', async () => {
    await open({ signed_at: SIGNED, biometrics_withdrawn_at: null });
    expect(callsTo('GET', '/my/vacations/privacy-notice')).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Mi aviso de privacidad' }));
    expect(await screen.findByText(/Texto completo del aviso/)).toBeInTheDocument();
    expect(screen.getByText(/Versión 2 · Firmado el/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Volver a autorizar' })).not.toBeInTheDocument();
  });

  it('quien retiro su consentimiento puede volver a autorizarlo con su firma', async () => {
    await open({ signed_at: SIGNED, biometrics_withdrawn_at: '2027-01-05T18:00:00Z' });
    fireEvent.click(screen.getByRole('button', { name: 'Mi aviso de privacidad' }));
    const grant = await screen.findByRole('button', { name: 'Volver a autorizar' });
    expect(grant).toBeDisabled();
    fireEvent.click(screen.getByText('trazar'));
    fireEvent.click(grant);
    await waitFor(() => expect(screen.queryByRole('button', { name: 'Volver a autorizar' })).not.toBeInTheDocument());
    expect(callsTo('POST', '/my/vacations/biometric-consent')[0].data).toEqual({ signature: 'data:image/png;base64,firma' });
  });

  it('error al abrir el aviso -> Reintentar', async () => {
    await open({ signed_at: SIGNED, biometrics_withdrawn_at: null });
    respond('GET', '/my/vacations/privacy-notice', () => { throw httpError(500); });
    fireEvent.click(screen.getByRole('button', { name: 'Mi aviso de privacidad' }));
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});

describe('Parametros · Privacidad', () => {
  const admin = (current: typeof notice | null) => ({
    current,
    versions: current ? [{ id: 7, version: 2, title: current.title, published_at: '2026-12-16T18:00:00Z', published_by_name: 'RH', withdrawn_at: null, signed_count: 1 }] : [],
    employees: current
      ? [
          { employee_id: 1, full_name: 'Ana López', branch_name: 'Centro', has_user: true, signed_at: null },
          { employee_id: 2, full_name: 'Beto Ruiz', branch_name: 'CIDE', has_user: true, signed_at: '2026-12-16T19:00:00Z' },
        ]
      : [],
  });
  const open = () => renderPage(<><AttendanceSettingsPage /><ConfirmHost /></>, '/attendance/settings?tab=privacy', '/attendance/settings');

  it('publica con confirmacion y muestra quien falta', async () => {
    respond('GET', '/attendance/privacy-notice', admin(null));
    respond('POST', '/attendance/privacy-notice', admin(notice));
    await open();
    expect(await screen.findByText('Sin aviso vigente')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Publicar aviso' }));
    const body = await screen.findByLabelText('Texto del aviso');
    fireEvent.submit(body.closest('form') as HTMLFormElement);
    expect(await screen.findByRole('alert')).toHaveTextContent('mínimo 100');
    fireEvent.change(body, { target: { value: notice.body } });
    fireEvent.submit(body.closest('form') as HTMLFormElement);
    expect(await screen.findByText(/Desde el .* nadie podrá solicitar vacaciones/)).toBeInTheDocument();
    expect(callsTo('POST', '/attendance/privacy-notice')).toHaveLength(0);
    fireEvent.click(screen.getAllByRole('button', { name: 'Publicar' }).at(-1)!);
    expect(await screen.findByText('Versión 2 vigente · 1 de 2 firmados')).toBeInTheDocument();
    expect(callsTo('POST', '/attendance/privacy-notice')[0].data).toMatchObject({ enforced_from: addDaysIso(todayIso(), 15) });
    fireEvent.change(screen.getByLabelText('Buscar colaborador'), { target: { value: 'lopez' } });
    expect(screen.getByText('Pendiente')).toBeInTheDocument();
    expect(screen.queryByText('Beto Ruiz')).not.toBeInTheDocument();
  });

  it('cambia el bloqueo del aviso vigente sin publicar otra version', async () => {
    respond('GET', '/attendance/privacy-notice', admin(notice));
    respond('PUT', '/attendance/privacy-notice/enforcement', admin({ ...notice, enforced_from: null, enforced: false }));
    await open();
    expect(await screen.findByText('Bloqueo activo')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Bloqueo' }));
    fireEvent.click(await screen.findByRole('switch'));
    fireEvent.click(screen.getByRole('button', { name: 'Guardar' }));
    expect(await screen.findByText('Sin bloqueo')).toBeInTheDocument();
    expect(callsTo('PUT', '/attendance/privacy-notice/enforcement')[0].data).toEqual({ enforced_from: null });
  });

  it('error de carga -> Reintentar', async () => {
    respond('GET', '/attendance/privacy-notice', () => { throw httpError(500); });
    await open();
    expect(await screen.findByRole('button', { name: 'Reintentar' })).toBeInTheDocument();
  });
});
