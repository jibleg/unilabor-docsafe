import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { startMyEvaluation, submitMyEvaluation } from '../api/service';
import { TakeEvaluationPage } from './TakeEvaluationPage';

vi.mock('../api/service', async (original) => ({
  ...(await original<object>()),
  startMyEvaluation: vi.fn(),
  submitMyEvaluation: vi.fn(async () => ({ assignment_id: 7, status: 'passed', score: 1, max_score: 1, percentage: 100 })),
}));
vi.mock('../components/PdfSafeViewerSafe', () => ({ PdfSafeViewer: () => null }));

const open = async (type: 'multiple' | 'single') => {
  vi.mocked(startMyEvaluation).mockResolvedValue({
    assignment: { id: 7, status: 'in_progress', course_title: 'Curso', attempt_deadline_at: null },
    questions: [{ id: 1, type, text: '¿Cuáles?', points: 1, source_document: null, options: [{ id: 11, text: 'A uno' }, { id: 12, text: 'B dos' }, { id: 13, text: 'C tres' }] }],
  } as never);
  render(
    <MemoryRouter initialEntries={['/rh/my-evaluations/7']}>
      <Routes><Route path="/rh/my-evaluations/:id" element={<TakeEvaluationPage />} /></Routes>
    </MemoryRouter>,
  );
  await screen.findByText('¿Cuáles?');
};

beforeEach(() => vi.clearAllMocks());

describe('contestar una evaluación', () => {
  it('opción múltiple: interruptores acumulables; se envía solo lo que quedó encendido', async () => {
    await open('multiple');
    expect(screen.getAllByRole('switch')).toHaveLength(3);
    fireEvent.click(screen.getByText('A uno'));
    fireEvent.click(screen.getByText('B dos'));
    fireEvent.click(screen.getByText('C tres'));
    fireEvent.click(screen.getByRole('switch', { name: 'B dos' }));
    expect(screen.getByRole('switch', { name: 'A uno' })).toBeChecked();
    expect(screen.getByRole('switch', { name: 'B dos' })).not.toBeChecked();
    fireEvent.click(screen.getByRole('button', { name: /Enviar/ }));
    await waitFor(() => expect(submitMyEvaluation).toHaveBeenCalledWith(7, [{ question_id: 1, selected_option_ids: [11, 13] }]));
  });

  it('una sola respuesta sigue siendo excluyente y sin interruptores', async () => {
    await open('single');
    expect(screen.queryByRole('switch')).toBeNull();
    fireEvent.click(screen.getByText('A uno'));
    fireEvent.click(screen.getByText('B dos'));
    fireEvent.click(screen.getByRole('button', { name: /Enviar/ }));
    await waitFor(() => expect(submitMyEvaluation).toHaveBeenCalledWith(7, [{ question_id: 1, selected_option_ids: [12] }]));
  });
});
