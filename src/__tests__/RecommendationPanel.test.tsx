import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import RecommendationPanel from '../components/RecommendationPanel';
import {
  getRecommendationsByMediaItem,
  createRecommendation,
  getYears,
  DuplicateRecommendationError,
} from '../services/supabaseService';
import { useAuth } from '../context/AuthContext';
import { showSuccess } from '../utils/errorHandler';

jest.mock('../services/supabaseService', () => {
  class DuplicateRecommendationError extends Error {
    constructor(message = 'dup') {
      super(message);
      this.name = 'DuplicateRecommendationError';
      Object.setPrototypeOf(this, DuplicateRecommendationError.prototype);
    }
  }
  return {
    getRecommendationsByMediaItem: jest.fn(),
    createRecommendation: jest.fn(),
    updateRecommendation: jest.fn(),
    deleteRecommendation: jest.fn(),
    getYears: jest.fn(),
    DuplicateRecommendationError,
  };
});
jest.mock('../services/storageService', () => ({ uploadBookCover: jest.fn() }));
jest.mock('../context/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('../utils/errorHandler', () => ({ handleError: jest.fn(), showSuccess: jest.fn() }));

const years = [
  { id: 'y2', academic_year: '2025-26', is_active: true },
  { id: 'y1', academic_year: '2024-25', is_active: false },
];

const renderPanel = (props: { startOpen?: boolean } = {}) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <RecommendationPanel mediaItemId="i1" {...props} />
    </QueryClientProvider>
  );
};

describe('RecommendationPanel', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (useAuth as jest.Mock).mockReturnValue({
      familyMember: { id: 'm1', name: 'Maria' },
      isAdmin: false,
    });
    (getYears as jest.Mock).mockResolvedValue(years);
    (getRecommendationsByMediaItem as jest.Mock).mockResolvedValue([]);
    (createRecommendation as jest.Mock).mockResolvedValue({});
  });

  const openForm = async () => {
    fireEvent.click(await screen.findByText('Recommend this'));
    await waitFor(() => expect(screen.getByLabelText('Year')).toHaveValue('y2'));
  };

  it('saves a recommendation for the current member in the active year', async () => {
    renderPanel();
    await openForm();
    fireEvent.change(screen.getByLabelText('Notes'), { target: { value: 'Great' } });
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() =>
      expect(createRecommendation).toHaveBeenCalledWith({
        media_item_id: 'i1',
        family_member_id: 'm1',
        year_id: 'y2',
        is_main_pick: false,
        notes: 'Great',
      })
    );
    await waitFor(() => expect(showSuccess).toHaveBeenCalledWith('Recommendation saved'));
  });

  it('main pick toggle sets is_main_pick', async () => {
    renderPanel();
    await openForm();
    fireEvent.click(screen.getByRole('button', { name: 'Main pick' }));
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() =>
      expect(createRecommendation).toHaveBeenCalledWith(
        expect.objectContaining({ is_main_pick: true })
      )
    );
    await waitFor(() => expect(showSuccess).toHaveBeenCalled());
  });

  it('preselects the newest year when none is active', async () => {
    (getYears as jest.Mock).mockResolvedValue(years.map((y) => ({ ...y, is_active: false })));
    renderPanel();
    await openForm();
    expect(screen.getByLabelText('Year')).toHaveValue('y2');
  });

  it('shows the duplicate message', async () => {
    (createRecommendation as jest.Mock).mockRejectedValue(new DuplicateRecommendationError('dup'));
    renderPanel();
    await openForm();
    fireEvent.click(screen.getByText('Save'));
    expect(
      await screen.findByText(
        "You've already recommended this for 2025-26. Edit your existing one instead."
      )
    ).toBeInTheDocument();
  });

  it('members see Edit only on their own; admins on all', async () => {
    (getRecommendationsByMediaItem as jest.Mock).mockResolvedValue([
      { id: 'r1', family_member_id: 'm1', year_id: 'y2', is_main_pick: true, family_member: { name: 'Maria' }, year: { academic_year: '2025-26' } },
      { id: 'r2', family_member_id: 'm2', year_id: 'y2', is_main_pick: false, family_member: { name: 'Sam' }, year: { academic_year: '2025-26' } },
    ]);
    const { unmount } = renderPanel();
    expect(await screen.findAllByRole('button', { name: 'Edit' })).toHaveLength(1);
    unmount();
    (useAuth as jest.Mock).mockReturnValue({
      familyMember: { id: 'm1', name: 'Maria' },
      isAdmin: true,
    });
    renderPanel();
    await waitFor(() => expect(screen.getAllByRole('button', { name: 'Edit' })).toHaveLength(2));
  });

  it('startOpen shows the form immediately', async () => {
    renderPanel({ startOpen: true });
    expect(screen.getByText('Save')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByLabelText('Year')).toHaveValue('y2'));
  });
});
