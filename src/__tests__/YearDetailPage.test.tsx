import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import YearDetailPage from '../pages/YearDetailPage';
import {
  getYears,
  getRecommendationsByYear,
  releaseMyPicks,
  releaseYear,
  unreleaseYear,
} from '../services/supabaseService';
import { useAuth } from '../context/AuthContext';
import { handleError } from '../utils/errorHandler';
import { Recommendation, Year } from '../types';

jest.mock('../services/supabaseService', () => {
  class NothingChangedError extends Error {}
  return {
    getYears: jest.fn(),
    getRecommendationsByYear: jest.fn(),
    releasePick: jest.fn(),
    hidePick: jest.fn(),
    releaseMyPicks: jest.fn(),
    releaseYear: jest.fn(),
    unreleaseYear: jest.fn(),
    NothingChangedError,
  };
});
jest.mock('../context/AuthContext', () => ({ useAuth: jest.fn() }));
jest.mock('../utils/errorHandler', () => ({ handleError: jest.fn() }));

const NOTE =
  "Picks for this year are hidden until they're released. Only you can see your own hidden picks.";
const DATE = '2026-12-01T00:00:00Z';

const year = (releasedAt: string | null = null): Year => ({
  id: 'y1',
  academic_year: '2026',
  is_active: true,
  released_at: releasedAt,
  created_at: '2026-01-01T00:00:00Z',
});

const pick = (
  memberId: string,
  releasedAt: string | null = null,
  yearReleasedAt: string | null = null
): Recommendation => ({
  id: `r-${memberId}`,
  media_item_id: 'i1',
  family_member_id: memberId,
  year_id: 'y1',
  is_main_pick: false,
  released_at: releasedAt,
  created_at: '2026-03-01T00:00:00Z',
  family_member: { id: memberId, name: memberId, is_admin: false, created_at: '' },
  year: year(yearReleasedAt),
});

const renderRoutes = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/years/y1']}>
        <Routes>
          <Route path="/years/:id" element={<YearDetailPage />} />
          <Route path="/login" element={<p>Login page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

const renderPage = ({
  isAdmin = false,
  years = [year()],
  picks = [] as Recommendation[],
} = {}) => {
  (useAuth as jest.Mock).mockReturnValue({
    user: { id: 'u1' },
    familyMember: { id: 'm1', name: 'Member One' },
    isAdmin,
  });
  (getYears as jest.Mock).mockResolvedValue(years);
  (getRecommendationsByYear as jest.Mock).mockResolvedValue(picks);
  return renderRoutes();
};

// Both queries have settled once the heading and the list area are filled in
const loaded = async () => {
  await screen.findByRole('heading', { level: 1, name: '2026' });
  await waitFor(() =>
    expect(screen.queryByText('Loading recommendations...')).not.toBeInTheDocument()
  );
};

const button = (name: string) => screen.queryByRole('button', { name });

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

describe('YearDetailPage access', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (getYears as jest.Mock).mockResolvedValue([year()]);
    (getRecommendationsByYear as jest.Mock).mockResolvedValue([]);
  });

  it('sends signed-out visitors to the login page without fetching', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: null, familyMember: null, isAdmin: false, isLoading: false,
    });
    renderRoutes();
    await screen.findByText('Login page');
    expect(getRecommendationsByYear).not.toHaveBeenCalled();
    expect(getYears).not.toHaveBeenCalled();
  });

  it('waits for auth to load before fetching or redirecting', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'u1' }, familyMember: null, isAdmin: false, isLoading: true,
    });
    renderRoutes();
    await flush();
    expect(screen.queryByText('Login page')).not.toBeInTheDocument();
    expect(getRecommendationsByYear).not.toHaveBeenCalled();
    expect(getYears).not.toHaveBeenCalled();
  });
});

describe('YearDetailPage messages', () => {
  beforeEach(() => jest.clearAllMocks());

  const LOAD_ERROR = "Couldn't load this year's details. Please refresh the page.";

  it('says picks will appear once released when none are visible yet', async () => {
    renderPage();
    await loaded();
    expect(screen.getByText('No picks to show yet')).toBeInTheDocument();
    expect(
      screen.getByText("Picks will appear here once they're released.")
    ).toBeInTheDocument();
    expect(screen.queryByText('No recommendations for this year')).not.toBeInTheDocument();
    expect(screen.queryByText(LOAD_ERROR)).not.toBeInTheDocument();
  });

  it('says a released year with no picks has none', async () => {
    renderPage({ years: [year(DATE)] });
    await loaded();
    expect(screen.getByText('No recommendations for this year')).toBeInTheDocument();
    expect(
      screen.getByText('Recommendations will appear here once they are added.')
    ).toBeInTheDocument();
    expect(screen.queryByText('No picks to show yet')).not.toBeInTheDocument();
  });

  it("says when the year's details could not be loaded", async () => {
    renderPage({ isAdmin: true, years: Promise.reject(new Error('boom')) as any });
    expect(await screen.findByText(LOAD_ERROR)).toBeInTheDocument();
    expect(button('Release all picks')).not.toBeInTheDocument();
  });
});

describe('YearDetailPage release buttons', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (releaseMyPicks as jest.Mock).mockResolvedValue(undefined);
    (releaseYear as jest.Mock).mockResolvedValue(undefined);
    (unreleaseYear as jest.Mock).mockResolvedValue(undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('names the year and lets an admin release it when no picks are visible', async () => {
    renderPage({ isAdmin: true });
    await loaded();
    expect(button('Release all picks')).toBeInTheDocument();
    expect(button('Release all mine')).not.toBeInTheDocument();
  });

  it('explains that picks are hidden while the year is unreleased', async () => {
    renderPage();
    await loaded();
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it('has no note and no "Release all mine" once the year is released', async () => {
    renderPage({ years: [year(DATE)], picks: [pick('m1', null, DATE)] });
    await loaded();
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
    expect(button('Release all mine')).not.toBeInTheDocument();
  });

  it('releases all of the member\'s picks without asking first', async () => {
    const confirm = jest.spyOn(window, 'confirm');
    renderPage({ picks: [pick('m1')] });
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Release all mine' }));
    await waitFor(() => expect(releaseMyPicks).toHaveBeenCalledWith('y1', 'm1'));
    expect(confirm).not.toHaveBeenCalled();
  });

  it('has no "Release all mine" when the member has nothing hidden', async () => {
    renderPage({ picks: [pick('m1', DATE)] });
    await loaded();
    expect(button('Release all mine')).not.toBeInTheDocument();
  });

  it('has no "Release all mine" when the only hidden pick is someone else\'s', async () => {
    renderPage({ picks: [pick('m2')] });
    await loaded();
    expect(screen.getByText("m2's Recommendations")).toBeInTheDocument();
    expect(button('Release all mine')).not.toBeInTheDocument();
  });

  it("offers the per-pick control on the member's own pick only", async () => {
    renderPage({ picks: [pick('m1'), pick('m2', DATE)] });
    await loaded();
    expect(screen.getAllByRole('button', { name: 'Release' })).toHaveLength(1);
    expect(button('Hide again')).not.toBeInTheDocument();
  });

  it('releases the year after the admin confirms', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage({ isAdmin: true });
    await loaded();
    fireEvent.click(screen.getByRole('button', { name: 'Release all picks' }));
    expect(confirm).toHaveBeenCalledWith(
      "Release everyone's picks for 2026? The whole family will see them straight away."
    );
    await waitFor(() => expect(releaseYear).toHaveBeenCalled());
    expect((releaseYear as jest.Mock).mock.calls[0][0]).toBe('y1');
  });

  it('undoes a release after the admin confirms', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    renderPage({ isAdmin: true, years: [year(DATE)] });
    await loaded();
    expect(button('Release all picks')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Undo release' }));
    expect(confirm).toHaveBeenCalledWith(
      'Undo the release for 2026? Picks will be hidden again, except ones people released themselves, which stay visible.'
    );
    await waitFor(() => expect(unreleaseYear).toHaveBeenCalled());
    expect((unreleaseYear as jest.Mock).mock.calls[0][0]).toBe('y1');
  });

  it.each([
    ['Release all picks', null],
    ['Undo release', DATE],
  ])('does nothing when the admin cancels "%s"', async (name, releasedAt) => {
    jest.spyOn(window, 'confirm').mockReturnValue(false);
    renderPage({ isAdmin: true, years: [year(releasedAt)] });
    await loaded();
    fireEvent.click(screen.getByRole('button', { name }));
    // A mutation would start on a later tick
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(releaseYear).not.toHaveBeenCalled();
    expect(unreleaseYear).not.toHaveBeenCalled();
  });

  it.each([null, DATE])('gives non-admins neither admin button', async (releasedAt) => {
    renderPage({ years: [year(releasedAt)] });
    await loaded();
    expect(button('Release all picks')).not.toBeInTheDocument();
    expect(button('Undo release')).not.toBeInTheDocument();
  });

  it('shows no release buttons when the year cannot be found', async () => {
    renderPage({ isAdmin: true, years: [], picks: [pick('m1')] });
    await screen.findByText("m1's Recommendations");
    await waitFor(() => expect(getYears).toHaveBeenCalled());
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent('Year Details');
    expect(button('Release all mine')).not.toBeInTheDocument();
    expect(button('Release all picks')).not.toBeInTheDocument();
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });

  it.each([
    ['Release all mine', null, releaseMyPicks, 'Failed to release. Please try again.'],
    ['Release all picks', null, releaseYear, 'Failed to release. Please try again.'],
    ['Undo release', DATE, unreleaseYear, 'Failed to hide. Please try again.'],
  ])('shows a message when "%s" fails', async (name, releasedAt, service, message) => {
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    (service as jest.Mock).mockRejectedValue(new Error('boom'));
    renderPage({ isAdmin: true, years: [year(releasedAt)], picks: [pick('m1', null, releasedAt)] });
    await loaded();
    fireEvent.click(screen.getByRole('button', { name }));
    await waitFor(() => expect(handleError).toHaveBeenCalledWith(expect.any(Error), message));
  });

  it.each([
    ['Release all mine', null, releaseMyPicks],
    ['Release all picks', null, releaseYear],
    ['Undo release', DATE, unreleaseYear],
  ])('disables "%s" while it is running', async (name, releasedAt, service) => {
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    (service as jest.Mock).mockReturnValue(new Promise(() => {}));
    renderPage({ isAdmin: true, years: [year(releasedAt)], picks: [pick('m1', null, releasedAt)] });
    await loaded();
    fireEvent.click(screen.getByRole('button', { name }));
    await waitFor(() => expect(screen.getByRole('button', { name })).toBeDisabled());
  });
});
