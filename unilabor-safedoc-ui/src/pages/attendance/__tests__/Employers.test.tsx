import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { AttendanceEmployeeDetailPage } from '../AttendanceEmployeeDetailPage';
import { AttendanceEmployeesPage } from '../AttendanceEmployeesPage';
import { AttendanceSettingsPage } from '../AttendanceSettingsPage';
import { ConfirmHost } from '../../../components/ConfirmHost';
import { suggestedEmployerStart } from '../../../components/attendance/employees/employerStart';
import * as notify from '../../../utils/notify';
import { ATTENDANCE_ALL, callsTo, fx, httpError, installHarness, renderPage, respond, setAuth } from './harness';

vi.mock('../../../api/axios', async () => (await import('./harness')).axiosModule());
vi.mock('../../../utils/notify', async () => (await import('./harness')).notifyModule());
const pdf = vi.hoisted(() => ({ lines: vi.fn() }));
vi.mock('../../../components/attendance/employees/curpPdf', () => ({ readPdfLines: pdf.lines }));
const expedient = vi.hoisted(() => ({ find: vi.fn(), download: vi.fn() }));
vi.mock('../../../components/attendance/employees/expedientCurp', () => ({ findExpedientCurp: expedient.find, downloadExpedientCurp: expedient.download }));
installHarness();

const EMPLOYERS = [
  { id: 1, person_type: 'company', legal_name: 'Laboratorio SA', tax_id: 'ABC010101AB1', employer_registration: 'Y1234567890', is_active: true, employee_count: 2 },
  { id: 2, person_type: 'individual', legal_name: 'Persona Física', tax_id: 'GODE561231GR8', employer_registration: null, is_active: true, employee_count: 1 },
];
const withEmployers = () => respond('GET', '/attendance/employers', () => ({ employers: structuredClone(EMPLOYERS) }));
const detail = (over: object) => ({ employee: { ...fx<{ employee: object }>('employee-detail').employee, device_employee_number: '010040', ...over } });

describe('Parametros · Patrones', () => {
  it('lista y crea; el RFC depende del tipo de persona', async () => {
    withEmployers();
    respond('POST', '/attendance/employers', () => ({ employer: EMPLOYERS[0] }));
    await renderPage(<AttendanceSettingsPage />, '/attendance/settings?tab=employers', '/attendance/settings');
    expect(await screen.findByText('Laboratorio SA')).toBeInTheDocument();
    expect(screen.getByText('2 colaboradores')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Nuevo patrón' }));
    fireEvent.change(await screen.findByLabelText('Razón social'), { target: { value: 'Nueva SA' } });
    const taxId = screen.getByLabelText('RFC');
    fireEvent.change(taxId, { target: { value: 'gode561231gr8' } });
    fireEvent.submit(taxId.closest('form') as HTMLFormElement);
    expect(await screen.findByRole('alert')).toHaveTextContent('12 caracteres');
    fireEvent.change(screen.getByLabelText('Tipo'), { target: { value: 'individual' } });
    fireEvent.submit(taxId.closest('form') as HTMLFormElement);
    await waitFor(() => expect(callsTo('POST', '/attendance/employers')).toHaveLength(1));
    expect(callsTo('POST', '/attendance/employers')[0].data).toEqual({
      person_type: 'individual', legal_name: 'Nueva SA', tax_id: 'GODE561231GR8', employer_registration: null, is_active: true,
    });
  });
});

describe('Colaboradores · patron', () => {
  it('chip «Sin patrón» y filtro por patron viajan a la API', async () => {
    withEmployers();
    await renderPage(<AttendanceEmployeesPage />, '/attendance/employees');
    const chips = await screen.findByRole('group', { name: 'Resumen de colaboradores' });
    fireEvent.click(await within(chips).findByRole('button', { name: /Sin patrón/ }));
    await waitFor(() => expect(callsTo('GET', '/attendance/employees').at(-1)?.params).toMatchObject({ without_employer: 'true' }));
    expect(callsTo('GET', '/attendance/employees').at(-1)?.params).not.toHaveProperty('enabled');
    fireEvent.change(screen.getByLabelText('Patrón'), { target: { value: '2' } });
    await waitFor(() => expect(callsTo('GET', '/attendance/employees').at(-1)?.params).toMatchObject({ employer_id: '2' }));
    expect(callsTo('GET', '/attendance/employees').at(-1)?.params).not.toHaveProperty('without_employer');
  });

  it('asigna el mismo patron a varias personas', async () => {
    withEmployers();
    const list = fx('employees');
    respond('GET', '/attendance/employees', () => ({ ...list, pagination: { ...list.pagination, totalPages: 1 } }));
    respond('POST', '/attendance/employers/assign', () => ({ assigned: 1, unchanged: 0 }));
    await renderPage(<AttendanceEmployeesPage />, '/attendance/employees');
    fireEvent.click(await screen.findByRole('button', { name: 'Asignar patrón' }));
    const drawer = await screen.findByRole('dialog', { name: 'Asignar patrón' });
    fireEvent.click((await within(drawer).findAllByRole('switch', { name: /^Elegir a / }))[0]);
    fireEvent.click(within(drawer).getByRole('button', { name: 'Asignar' }));
    expect(await within(drawer).findByRole('alert')).toHaveTextContent('Elige el patrón');
    fireEvent.change(within(drawer).getByLabelText('Patrón'), { target: { value: '1' } });
    fireEvent.click(within(drawer).getByRole('button', { name: 'Asignar' }));
    await waitFor(() => expect(callsTo('POST', '/attendance/employers/assign')).toHaveLength(1));
    const body = callsTo('POST', '/attendance/employers/assign')[0].data as { employee_ids: number[] };
    expect(body).toMatchObject({ employer_id: 1, start_date: suggestedEmployerStart() });
    expect(body.employee_ids).toHaveLength(1);
  });
});

describe('Colaboradores · CURP en lote', () => {
  const withPending = (count: number) => respond('GET', '/attendance/employees/summary', () => ({ summary: { ...fx<{ summary: object }>('employees-summary').summary, without_curp: count } }));
  const CANDIDATES = [
    { employee_id: 1, full_name: 'ANA PRUEBA UNO', branch_name: 'Centro', document_id: 11 },
    { employee_id: 2, full_name: 'LUIS PRUEBA DOS', branch_name: 'Centro', document_id: 12 },
    { employee_id: 3, full_name: 'EVA PRUEBA TRES', branch_name: null, document_id: 13 },
    { employee_id: 4, full_name: 'ROSA PRUEBA CUATRO', branch_name: null, document_id: null },
  ];
  const LINES: Record<number, string[]> = { 11: ['HEGG560427MVZRRL04', 'ANA PRUEBA UNO'], 12: ['GODE561231HDFRRN04', 'OTRA PERSONA DISTINTA'], 13: [''] };

  it('lee, propone solo las que coinciden y guarda lo confirmado', async () => {
    setAuth([...ATTENDANCE_ALL, 'ATTENDANCE.IDENTITY.MANAGE', 'RH.EMPLOYEE_DOCS.READ']);
    withEmployers();
    withPending(11);
    respond('GET', '/attendance/employees/curp-candidates', () => ({ candidates: CANDIDATES }));
    respond('POST', '/attendance/employees/curp-batch', () => ({ saved: [1], failed: [{ employee_id: 2, message: 'Esa CURP ya la tiene otro colaborador.' }] }));
    expedient.download.mockImplementation(async (id: number) => new File(['x'], String(id)));
    pdf.lines.mockImplementation(async (file: File) => LINES[Number(file.name)]);
    await renderPage(<AttendanceEmployeesPage />, '/attendance/employees');
    fireEvent.click(await screen.findByRole('button', { name: 'Leer CURP' }));
    const drawer = await screen.findByRole('dialog', { name: 'Leer CURP de los expedientes' });
    fireEvent.click(await within(drawer).findByRole('button', { name: 'Leer 3' }));
    expect(await within(drawer).findByText('2 leídas · 2 por capturar')).toBeInTheDocument();
    expect(within(drawer).getByText(/imagen escaneada/)).toBeInTheDocument();
    expect(within(drawer).getByText('Sin CURP en el expediente.')).toBeInTheDocument();
    const other = within(drawer).getByRole('switch', { name: /LUIS PRUEBA DOS/ });
    expect(other).not.toBeChecked();
    expect(within(drawer).getByRole('switch', { name: /EVA PRUEBA TRES/ })).toBeDisabled();
    fireEvent.click(other);
    expect(callsTo('POST', '/attendance/employees/curp-batch')).toHaveLength(0);
    fireEvent.click(within(drawer).getByRole('button', { name: 'Guardar 2' }));
    expect(await within(drawer).findByText('Esa CURP ya la tiene otro colaborador.')).toBeInTheDocument();
    expect(within(drawer).queryByText('ANA PRUEBA UNO')).not.toBeInTheDocument();
    expect(callsTo('POST', '/attendance/employees/curp-batch')[0].data).toEqual({
      items: [{ employee_id: 1, curp: 'HEGG560427MVZRRL04' }, { employee_id: 2, curp: 'GODE561231HDFRRN04' }],
    });
    pdf.lines.mockReset();
  });

  it.each([[10, false], [11, true]])('con %i pendientes, botón visible: %s', async (count, visible) => {
    setAuth([...ATTENDANCE_ALL, 'ATTENDANCE.IDENTITY.MANAGE', 'RH.EMPLOYEE_DOCS.READ']);
    withEmployers();
    withPending(count);
    await renderPage(<AttendanceEmployeesPage />, '/attendance/employees');
    const chips = await screen.findByRole('group', { name: 'Resumen de colaboradores' });
    await within(chips).findByRole('button', { name: new RegExp(`${count}.*Sin CURP`) });
    expect(screen.queryAllByRole('button', { name: 'Leer CURP' })).toHaveLength(visible ? 1 : 0);
  });

  it('la lista distingue quien tiene CURP', async () => {
    withEmployers();
    const list = fx<{ data: Array<{ full_name: string }> }>('employees');
    respond('GET', '/attendance/employees', () => ({ ...list, data: list.data.slice(0, 2).map((row, index) => ({ ...row, curp_masked: index === 0 ? 'HEGG••••••••••••04' : null })) }));
    await renderPage(<AttendanceEmployeesPage />, '/attendance/employees');
    const rowOf = async (index: number) => (await screen.findByRole('link', { name: list.data[index].full_name })).closest('tr') as HTMLElement;
    expect(within(await rowOf(0)).getByText('Con CURP')).toBeInTheDocument();
    expect(within(await rowOf(1)).getByText('Sin CURP')).toBeInTheDocument();
  });

  it('sin permiso de expedientes no aparece', async () => {
    setAuth([...ATTENDANCE_ALL, 'ATTENDANCE.IDENTITY.MANAGE']);
    withEmployers();
    withPending(11);
    await renderPage(<AttendanceEmployeesPage />, '/attendance/employees');
    await screen.findByRole('button', { name: 'Asignar patrón' });
    expect(screen.queryByRole('button', { name: 'Leer CURP' })).not.toBeInTheDocument();
  });
});

describe('Ficha · patron, CURP y checadas anteriores', () => {
  const open = () => renderPage(<><AttendanceEmployeeDetailPage /><ConfirmHost /></>, '/attendance/employees/3', '/attendance/employees/:id');
  const edit = async () => fireEvent.click(await screen.findByRole('button', { name: 'Editar datos de asistencia' }));

  it('guarda patron y CURP, y solo envia lo que cambio', async () => {
    setAuth([...ATTENDANCE_ALL, 'ATTENDANCE.IDENTITY.MANAGE']);
    withEmployers();
    respond('GET', /^\/attendance\/employees\/\d+$/, () => detail({}));
    respond('GET', /employees\/3\/curp$/, () => ({ curp: null }));
    respond('PATCH', /employees\/3$/, () => detail({ curp_masked: 'HEGG••••••••••••04', employer: { id: 1, legal_name: 'Laboratorio SA', start_date: '2027-01-01' } }));
    await open();
    await edit();
    const curp = await screen.findByLabelText('CURP');
    await waitFor(() => expect(curp).toBeEnabled());
    fireEvent.change(curp, { target: { value: 'hegg' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('18 caracteres');
    fireEvent.change(curp, { target: { value: 'hegg560427mvzrrl04' } });
    fireEvent.change(screen.getByLabelText('Patrón'), { target: { value: '1' } });
    fireEvent.click(screen.getByRole('button', { name: /Guardar/ }));
    expect(await screen.findByText('HEGG••••••••••••04')).toBeInTheDocument();
    expect(screen.getByText('Laboratorio SA')).toBeInTheDocument();
    expect(callsTo('PATCH', /employees\/3$/)[0].data).toMatchObject({
      curp: 'HEGG560427MVZRRL04', employer: { employer_id: 1, start_date: suggestedEmployerStart() },
    });
  });

  it('lee la CURP del PDF, explica el error y permite otro archivo', async () => {
    setAuth([...ATTENDANCE_ALL, 'ATTENDANCE.IDENTITY.MANAGE']);
    withEmployers();
    respond('GET', /^\/attendance\/employees\/\d+$/, () => detail({}));
    respond('GET', /employees\/3\/curp$/, () => ({ curp: null }));
    await open();
    await edit();
    const button = await screen.findByRole('button', { name: 'Obtener la CURP' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    const modal = await screen.findByRole('dialog', { name: 'Obtener la CURP' });
    const upload = () => fireEvent.change(within(modal).getByLabelText('PDF de la constancia de CURP'), { target: { files: [new File(['x'], 'curp.pdf', { type: 'application/pdf' })] } });
    pdf.lines.mockResolvedValueOnce(['']);
    upload();
    expect(await within(modal).findByRole('alert')).toHaveTextContent('escaneada');
    const name = fx<{ employee: { full_name: string } }>('employee-detail').employee.full_name;
    pdf.lines.mockResolvedValueOnce(['Clave:', 'HEGG560427MVZRRL04', name.toUpperCase()]);
    upload();
    expect(await within(modal).findByText('El nombre coincide.')).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole('button', { name: 'Usar CURP' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByLabelText('CURP')).toHaveValue('HEGG560427MVZRRL04');
  });

  it.each([91, null])('lee la CURP del expediente de RH (documento %s)', async (documentId) => {
    setAuth([...ATTENDANCE_ALL, 'ATTENDANCE.IDENTITY.MANAGE', 'RH.EMPLOYEE_DOCS.READ']);
    withEmployers();
    respond('GET', /^\/attendance\/employees\/\d+$/, () => detail({}));
    respond('GET', /employees\/3\/curp$/, () => ({ curp: null }));
    expedient.find.mockResolvedValue(documentId);
    expedient.download.mockResolvedValue(new File(['x'], 'curp.pdf', { type: 'application/pdf' }));
    pdf.lines.mockResolvedValueOnce(['HEGG560427MVZRRL04', 'OTRA PERSONA DISTINTA']);
    await open();
    await edit();
    const button = await screen.findByRole('button', { name: 'Obtener la CURP' });
    await waitFor(() => expect(button).toBeEnabled());
    fireEvent.click(button);
    const modal = await screen.findByRole('dialog', { name: 'Obtener la CURP' });
    expect(expedient.find).toHaveBeenCalledWith(3);
    if (documentId === null) {
      expect(await within(modal).findByRole('button', { name: /Sin CURP en el expediente/ })).toBeDisabled();
      pdf.lines.mockReset();
      return;
    }
    fireEvent.click(await within(modal).findByRole('button', { name: /Constancia guardada en RH/ }));
    expect(await within(modal).findByText('HEGG560427MVZRRL04')).toBeInTheDocument();
    expect(expedient.download).toHaveBeenCalledWith(91);
    expect(within(modal).getByRole('alert')).toHaveTextContent('no coincide');
  });

  it('sin permiso no pide ni muestra la CURP completa', async () => {
    respond('GET', /^\/attendance\/employees\/\d+$/, () => detail({}));
    respond('PATCH', /employees\/3$/, () => detail({}));
    await open();
    await edit();
    expect(screen.queryByLabelText('CURP')).not.toBeInTheDocument();
    fireEvent.click(await screen.findByRole('button', { name: /Guardar/ }));
    await waitFor(() => expect(callsTo('PATCH', /employees\/3$/)).toHaveLength(1));
    expect(callsTo('GET', /curp$/)).toHaveLength(0);
    expect(callsTo('PATCH', /employees\/3$/)[0].data).not.toHaveProperty('curp');
    expect(callsTo('PATCH', /employees\/3$/)[0].data).not.toHaveProperty('employer');
  });

  it('al guardar el numero ofrece vincular las checadas anteriores', async () => {
    let linked = false;
    respond('GET', /^\/attendance\/employees\/\d+$/, () => detail({ unlinked_punches: linked ? 0 : 121 }));
    respond('PATCH', /employees\/3$/, () => detail({ unlinked_punches: 121 }));
    respond('POST', /employees\/3\/link-punches$/, () => { linked = true; return { linked: 121, recalculated: true }; });
    await open();
    expect(await screen.findByText('121 checadas anteriores sin vincular')).toBeInTheDocument();
    await edit();
    fireEvent.click(await screen.findByRole('button', { name: /Guardar/ }));
    expect(await screen.findByText(/El número 010040 tiene 121 checadas anteriores sin dueño/)).toBeInTheDocument();
    expect(callsTo('POST', /link-punches$/)).toHaveLength(0);
    fireEvent.click(screen.getByRole('button', { name: 'Vincular' }));
    await waitFor(() => expect(screen.queryByText(/sin vincular/)).not.toBeInTheDocument());
    expect(callsTo('POST', /link-punches$/)).toHaveLength(1);
    expect(notify.notifySuccess).toHaveBeenCalledWith('Checadas vinculadas: 121.');
  });

  it('desde la ficha: si falla, avisa y el aviso sigue', async () => {
    respond('GET', /^\/attendance\/employees\/\d+$/, () => detail({ unlinked_punches: 1 }));
    respond('POST', /link-punches$/, () => { throw httpError(500); });
    await open();
    fireEvent.click(await screen.findByRole('button', { name: 'Vincular' }));
    fireEvent.click((await screen.findAllByRole('button', { name: 'Vincular' })).at(-1)!);
    await waitFor(() => expect(notify.notifyError).toHaveBeenCalled());
    expect(screen.getByText('1 checada anterior sin vincular')).toBeInTheDocument();
  });
});
