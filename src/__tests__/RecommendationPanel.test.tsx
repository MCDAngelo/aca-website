import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import RecommendationPanel from '../components/RecommendationPanel';
import {
  getRecommendationsByMediaItem,
  createRecommendation,
  updateRecommendation,
  deleteRecommendation,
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
    releasePick: jest.fn(),
    hidePick: jest.fn(),
    releaseMyPicks: jest.fn(),
    releaseYear: jest.fn(),
    unreleaseYear: jest.fn(),
    DuplicateRecommendationError,
  };
});
jest.mock('../services/storageService', () => ({ uploadBookCover: jest.fn() }));
jest.mock('../context/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('../utils/errorHandler', () => ({ handleError: jest.fn(), showSuccess: jest.fn() }));

const years = [
  { id: 'y2', academic_year: '2026', is_active: true },
  { id: 'y1', academic_year: '2025', is_active: false },
];

const renderPanel = (props: { startOpen?: boolean } = {}) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = jest.spyOn(client, 'invalidateQueries');
  const view = render(
    <QueryClientProvider client={client}>
      <RecommendationPanel mediaItemId="i1" {...props} />
    </QueryClientProvider>
  );
  return { ...view, invalidate };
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
        "You've already recommended this for 2026. Edit your existing one instead."
      )
    ).toBeInTheDocument();
  });

  it('members see Edit only on their own; admins on all', async () => {
    (getRecommendationsByMediaItem as jest.Mock).mockResolvedValue([
      { id: 'r1', family_member_id: 'm1', year_id: 'y2', is_main_pick: true, family_member: { name: 'Maria' }, year: { academic_year: '2026' } },
      { id: 'r2', family_member_id: 'm2', year_id: 'y2', is_main_pick: false, family_member: { name: 'Sam' }, year: { academic_year: '2026' } },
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

  const HIDDEN_HINT = 'This pick will stay hidden until you or an admin releases it.';
  const VISIBLE_HINT = 'Everyone will see this pick as soon as you save it.';

  const withReleasedYear = () =>
    (getYears as jest.Mock).mockResolvedValue([
      years[0],
      { ...years[1], released_at: '2025-12-01T00:00:00Z' },
    ]);

  const myPick = (releasedAt: string | null = null) => ({
    id: 'r1',
    family_member_id: 'm1',
    year_id: 'y2',
    is_main_pick: false,
    released_at: releasedAt,
    family_member: { name: 'Maria' },
    year: { academic_year: '2026' },
  });

  const editPick = async (releasedAt: string | null = null) => {
    (getRecommendationsByMediaItem as jest.Mock).mockResolvedValue([myPick(releasedAt)]);
    (updateRecommendation as jest.Mock).mockResolvedValue({});
    const view = renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Edit' }));
    await screen.findByRole('option', { name: '2025' });
    return view;
  };

  const chooseYear = (id: string) =>
    fireEvent.change(screen.getByLabelText('Year'), { target: { value: id } });

  it('says whether the pick will be hidden, following the chosen year', async () => {
    withReleasedYear();
    renderPanel();
    await openForm();
    expect(screen.getByText(HIDDEN_HINT)).toBeInTheDocument();
    expect(screen.queryByText(VISIBLE_HINT)).not.toBeInTheDocument();
    chooseYear('y1');
    expect(screen.getByText(VISIBLE_HINT)).toBeInTheDocument();
    expect(screen.queryByText(HIDDEN_HINT)).not.toBeInTheDocument();
  });

  it('shows no hint until a year is known', () => {
    (getYears as jest.Mock).mockReturnValue(new Promise(() => {}));
    renderPanel({ startOpen: true });
    expect(screen.queryByText(HIDDEN_HINT)).not.toBeInTheDocument();
    expect(screen.queryByText(VISIBLE_HINT)).not.toBeInTheDocument();
  });

  it('does not claim a released pick will be hidden unless its year changes', async () => {
    await editPick('2026-12-01T00:00:00Z');
    expect(screen.getByText(VISIBLE_HINT)).toBeInTheDocument();
    chooseYear('y1');
    expect(screen.getByText(HIDDEN_HINT)).toBeInTheDocument();
  });

  it('hides a pick again when it moves to a different year', async () => {
    await editPick('2026-12-01T00:00:00Z');
    chooseYear('y1');
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() =>
      expect(updateRecommendation).toHaveBeenCalledWith('r1', {
        year_id: 'y1',
        is_main_pick: false,
        notes: '',
        released_at: null,
      })
    );
    await waitFor(() => expect(showSuccess).toHaveBeenCalled());
  });

  it('leaves the release date alone when the year is unchanged', async () => {
    await editPick('2026-12-01T00:00:00Z');
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(updateRecommendation).toHaveBeenCalled());
    expect((updateRecommendation as jest.Mock).mock.calls[0][1]).not.toHaveProperty('released_at');
    await waitFor(() => expect(showSuccess).toHaveBeenCalled());
  });

  it('refreshes titles after saving', async () => {
    const { invalidate } = renderPanel();
    await openForm();
    fireEvent.click(screen.getByText('Save'));
    await waitFor(() => expect(showSuccess).toHaveBeenCalled());
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['media_items'] });
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['media_item'] });
  });

  it('refreshes titles after deleting', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    (getRecommendationsByMediaItem as jest.Mock).mockResolvedValue([myPick()]);
    (deleteRecommendation as jest.Mock).mockResolvedValue(undefined);
    const { invalidate } = renderPanel();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ['media_item'] }));
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ['media_items'] });
  });

  it('offers release only on the member\'s own picks, even to an admin', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      familyMember: { id: 'm1', name: 'Maria' },
      isAdmin: true,
    });
    (getRecommendationsByMediaItem as jest.Mock).mockResolvedValue([
      myPick(),
      { ...myPick(), id: 'r2', family_member_id: 'm2', family_member: { name: 'Sam' } },
    ]);
    renderPanel();
    expect(await screen.findAllByRole('button', { name: 'Release' })).toHaveLength(1);
  });
});
