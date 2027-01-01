import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import MediaDetailPage from '../pages/MediaDetailPage';
import { getMediaItemById, deleteMediaItem } from '../services/supabaseService';
import { useAuth } from '../context/AuthContext';
import { handleError, showSuccess } from '../utils/errorHandler';

jest.mock('../services/supabaseService', () => ({
  getMediaItemById: jest.fn(),
  deleteMediaItem: jest.fn(),
}));
jest.mock('../components/RecommendationPanel', () => () => null);
jest.mock('../context/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('../utils/errorHandler', () => ({ handleError: jest.fn(), showSuccess: jest.fn() }));

const item = {
  id: 'i1',
  media_type: 'book',
  title: 'Test Book',
  creator: null,
  cover_image: null,
  description: null,
  release_year: null,
  external_url: null,
  external_id: null,
  metadata: {},
  created_at: '',
};

const renderPage = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/media/i1']}>
        <Routes>
          <Route path="/media/:id" element={<MediaDetailPage />} />
          <Route path="/collection" element={<p>Collection page</p>} />
          <Route path="/login" element={<p>Login page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

const asUser = (isAdmin: boolean) =>
  (useAuth as jest.Mock).mockReturnValue({
    user: { id: 'u1' },
    familyMember: { id: 'm1', name: 'Maria' },
    isAdmin,
  });

// A mutation starts a few ticks after the click, so let those run before
// asserting that nothing was called
const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

describe('MediaDetailPage access', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getMediaItemById as jest.Mock).mockResolvedValue(item);
  });

  it('sends signed-out visitors to the login page without fetching', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: null, familyMember: null, isAdmin: false, isLoading: false,
    });
    renderPage();
    await screen.findByText('Login page');
    expect(getMediaItemById).not.toHaveBeenCalled();
  });

  it('waits for auth to load before fetching or redirecting', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'u1' }, familyMember: null, isAdmin: false, isLoading: true,
    });
    renderPage();
    await flush();
    expect(screen.queryByText('Login page')).not.toBeInTheDocument();
    expect(getMediaItemById).not.toHaveBeenCalled();
  });
});

describe('MediaDetailPage delete', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getMediaItemById as jest.Mock).mockResolvedValue(item);
    (deleteMediaItem as jest.Mock).mockResolvedValue(undefined);
  });

  it('does not show Delete to non-admins', async () => {
    asUser(false);
    renderPage();
    await screen.findByText('Test Book');
    expect(screen.queryByRole('button', { name: 'Delete' })).not.toBeInTheDocument();
  });

  it('does nothing when the admin cancels the confirmation', async () => {
    asUser(true);
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(confirm).toHaveBeenCalled();
    await flush();
    expect(deleteMediaItem).not.toHaveBeenCalled();
  });

  it('deletes after confirmation and returns to the collection', async () => {
    asUser(true);
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    expect(confirm).toHaveBeenCalledWith(
      'Delete "Test Book"? This also deletes every recommendation of it, including any that are still hidden, and cannot be undone.'
    );
    await screen.findByText('Collection page');
    expect(deleteMediaItem).toHaveBeenCalledWith('i1');
    expect(showSuccess).toHaveBeenCalled();
  });

  it('shows an error and stays on the page when the delete fails', async () => {
    asUser(true);
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    (deleteMediaItem as jest.Mock).mockRejectedValue(new Error('nope'));
    renderPage();
    fireEvent.click(await screen.findByRole('button', { name: 'Delete' }));
    await waitFor(() => expect(handleError).toHaveBeenCalled());
    expect(screen.getByText('Test Book')).toBeInTheDocument();
  });
});
