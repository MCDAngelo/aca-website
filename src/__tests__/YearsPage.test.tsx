import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes, useLocation, useNavigate } from 'react-router-dom';
import YearsPage from '../pages/YearsPage';
import { getRecommendations, getYears, unreleaseYear } from '../services/supabaseService';
import { useAuth } from '../context/AuthContext';
import { FamilyMember, MediaType, Recommendation, Year } from '../types';

jest.mock('../services/supabaseService', () => {
  class NothingChangedError extends Error {}
  return {
    getYears: jest.fn(),
    getRecommendations: jest.fn(),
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
const LOAD_ERROR = "Couldn't load recommendations. Please refresh the page.";
const YEARS_ERROR = "Couldn't load the years. Please refresh the page.";
const DATE = '2027-01-01T00:00:00Z';

const year = (academic_year: string, released_at: string | null = null): Year => ({
  id: `y${academic_year}`,
  academic_year,
  is_active: false,
  released_at,
  created_at: DATE,
});

const years = [year('2026'), year('2025', DATE), year('2024', DATE)];

const member = (id: string, name: string): FamilyMember => ({
  id,
  name,
  is_admin: false,
  created_at: DATE,
});

const ana = member('m1', 'Ana'); // the viewer
const ben = member('m2', 'Ben');

const rec = (
  id: string,
  pickYear: Year,
  person: FamilyMember,
  media_type: MediaType,
  is_main_pick: boolean,
  released_at: string | null = null
): Recommendation => ({
  id,
  media_item_id: `item-${id}`,
  family_member_id: person.id,
  year_id: pickYear.id,
  is_main_pick,
  released_at,
  created_at: DATE,
  media_item: { id: `item-${id}`, media_type, title: `Title ${id}`, created_at: DATE },
  family_member: person,
  year: pickYear,
});

const recs = [
  rec('a', years[0], ana, 'music', true, DATE),
  rec('b', years[1], ana, 'film_tv', false),
  rec('c', years[1], ben, 'book', true),
  rec('d', years[1], ana, 'book', true),
  rec('e', years[2], ana, 'book', true),
];

const hiddenMusicPickByViewer = rec('h', years[0], ana, 'music', true);

const Address = () => <p data-testid="address">{useLocation().search}</p>;

const Back = () => {
  const navigate = useNavigate();
  return <button onClick={() => navigate(-1)}>Back</button>;
};

const renderRoutes = (at = '/years') => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={[at]}>
        <Routes>
          <Route path="/years" element={<><YearsPage /><Address /><Back /></>} />
          <Route path="/login" element={<p>Login page</p>} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>
  );
};

const renderPage = ({ at = '/years', isAdmin = false, years: shownYears = years, picks = recs } = {}) => {
  (useAuth as jest.Mock).mockReturnValue({
    user: { id: 'u1' },
    familyMember: ana,
    isAdmin,
  });
  (getYears as jest.Mock).mockResolvedValue(shownYears);
  (getRecommendations as jest.Mock).mockResolvedValue(picks);
  return renderRoutes(at);
};

// Both queries have settled once the heading and the list area are filled in
const loaded = async () => {
  await screen.findByRole('heading', { level: 1, name: 'Recommendations' });
  await waitFor(() =>
    expect(screen.queryByText('Loading recommendations...')).not.toBeInTheDocument()
  );
};

const button = (name: string) => screen.queryByRole('button', { name });
const titles = () => screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent);
const address = () => screen.getByTestId('address').textContent;
const tick = (name: RegExp) => fireEvent.click(screen.getByRole('checkbox', { name }));

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

beforeEach(() => jest.clearAllMocks());
afterEach(() => jest.restoreAllMocks());

describe('YearsPage access', () => {
  beforeEach(() => {
    (getYears as jest.Mock).mockResolvedValue(years);
    (getRecommendations as jest.Mock).mockResolvedValue([]);
  });

  it('sends signed-out visitors to the login page without fetching', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: null, familyMember: null, isAdmin: false, isLoading: false,
    });
    renderRoutes();
    await screen.findByText('Login page');
    expect(getRecommendations).not.toHaveBeenCalled();
    expect(getYears).not.toHaveBeenCalled();
  });

  it('waits for auth to load before fetching or redirecting', async () => {
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'u1' }, familyMember: null, isAdmin: false, isLoading: true,
    });
    renderRoutes();
    await flush();
    expect(screen.queryByText('Login page')).not.toBeInTheDocument();
    expect(getRecommendations).not.toHaveBeenCalled();
    expect(getYears).not.toHaveBeenCalled();
  });
});

describe('YearsPage messages', () => {
  it('says picks will appear once released when none are visible yet', async () => {
    renderPage({ at: '/years?year=2026', picks: [] });
    await loaded();
    expect(screen.getByText('No picks to show yet')).toBeInTheDocument();
    expect(
      screen.getByText("Picks will appear here once they're released.")
    ).toBeInTheDocument();
    expect(screen.queryByText('No recommendations for this year')).not.toBeInTheDocument();
    expect(screen.queryByText(YEARS_ERROR)).not.toBeInTheDocument();
  });

  it('says a released year with no picks has none', async () => {
    renderPage({ at: '/years?year=2025', picks: [] });
    await loaded();
    expect(screen.getByText('No recommendations for this year')).toBeInTheDocument();
    expect(
      screen.getByText('Recommendations will appear here once they are added.')
    ).toBeInTheDocument();
    expect(screen.queryByText('No picks to show yet')).not.toBeInTheDocument();
  });

  it('says when the years could not be loaded, and still shows the picks', async () => {
    renderPage({ isAdmin: true, years: Promise.reject(new Error('boom')) as any });
    expect(await screen.findByText(YEARS_ERROR)).toBeInTheDocument();
    await loaded();
    expect(titles()).toHaveLength(5);
    expect(button('Release all picks')).not.toBeInTheDocument();
  });

  it('says when picks could not be loaded', async () => {
    renderPage({ picks: Promise.reject(new Error('boom')) as any });
    expect(await screen.findByText(LOAD_ERROR)).toBeInTheDocument();
    expect(screen.queryByText('No recommendations yet')).not.toBeInTheDocument();
    expect(screen.queryByText('0 picks')).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
  });

  it('mentions only the picks when nothing could be loaded', async () => {
    renderPage({
      years: Promise.reject(new Error('boom')) as any,
      picks: Promise.reject(new Error('boom')) as any,
    });
    await loaded();
    expect(screen.getByText(LOAD_ERROR)).toBeInTheDocument();
    expect(screen.queryByText(YEARS_ERROR)).not.toBeInTheDocument();
  });
});

describe('YearsPage release buttons', () => {
  it('has no "Release all mine" when the member has nothing hidden', async () => {
    renderPage({ at: '/years?year=2026' });
    await loaded();
    expect(button('Release all mine')).not.toBeInTheDocument();
  });

  it('has no "Release all mine" when the only hidden pick is someone else\'s', async () => {
    renderPage({ at: '/years?year=2026', picks: [rec('f', years[0], ben, 'book', true)] });
    await loaded();
    expect(titles()).toEqual(['Title f']);
    expect(button('Release all mine')).not.toBeInTheDocument();
  });

  it("offers the per-pick control on the member's own pick only", async () => {
    renderPage({
      at: '/years?year=2026',
      picks: [hiddenMusicPickByViewer, rec('f', years[0], ben, 'book', true, DATE)],
    });
    await loaded();
    expect(screen.getAllByRole('button', { name: 'Release' })).toHaveLength(1);
    expect(button('Hide again')).not.toBeInTheDocument();
  });

  it('shows no release buttons when the year cannot be found', async () => {
    renderPage({ at: '/years?year=2026', isAdmin: true, years: [], picks: [hiddenMusicPickByViewer] });
    await loaded();
    expect(titles()).toEqual(['Title h']);
    expect(button('Release all mine')).not.toBeInTheDocument();
    expect(button('Release all picks')).not.toBeInTheDocument();
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
  });

  it('stays on the year when its release is undone', async () => {
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    (unreleaseYear as jest.Mock).mockResolvedValue(undefined);
    renderPage({ isAdmin: true });
    await loaded();
    (getYears as jest.Mock).mockResolvedValue([year('2026'), year('2025'), year('2024', DATE)]);
    fireEvent.click(screen.getByRole('button', { name: 'Undo release' }));
    expect(await screen.findByRole('button', { name: 'Release all picks' })).toBeInTheDocument();
    expect(address()).toBe('?year=2025');
  });

  it('offers "Release all mine" even when filters hide the hidden pick', async () => {
    renderPage({ at: '/years?year=2026&type=book', picks: [hiddenMusicPickByViewer] });
    await loaded();
    expect(screen.getByRole('button', { name: 'Release all mine' })).toBeInTheDocument();
  });
});

describe('YearsPage filters', () => {
  it('opens on the latest released year', async () => {
    renderPage();
    await loaded();
    expect(titles()).toEqual(['Title d', 'Title b', 'Title c']);
    expect(screen.getByRole('checkbox', { name: /^2025/ })).toBeChecked();
  });

  it('filters, and keeps the filters in the address', async () => {
    renderPage();
    await loaded();
    tick(/^Books/);
    tick(/^Ana/);
    expect(titles()).toEqual(['Title d']);
    expect(address()).toBe('?year=2025&type=book&who=m1');
  });

  it('restores filters from the address', async () => {
    renderPage({ at: '/years?year=2024&year=2025&type=book' });
    await loaded();
    expect(titles()).toEqual(['Title d', 'Title c', 'Title e']);
    expect(button('Undo release')).not.toBeInTheDocument();
  });

  it('shows every year when the last one is unticked', async () => {
    renderPage();
    await loaded();
    tick(/^2025/);
    expect(titles()).toHaveLength(5);
    expect(address()).toBe('?year=all');
  });

  it('offers to clear filters that match nothing', async () => {
    renderPage({ at: '/years?year=2024&who=m2' });
    await loaded();
    expect(screen.getByText('No picks match these filters')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(titles()).toHaveLength(5);
  });

  it('points to picks shared early', async () => {
    renderPage();
    await loaded();
    expect(screen.getByText('1 pick from 2026 has been shared early.')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'See 2026' }));
    expect(titles()).toEqual(['Title a']);
    expect(address()).toBe('?year=2026');
  });

  it('undoes the last filter on Back', async () => {
    renderPage();
    await loaded();
    tick(/^Books/);
    expect(titles()).toEqual(['Title d', 'Title c']);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    expect(titles()).toEqual(['Title d', 'Title b', 'Title c']);
    expect(screen.getByRole('checkbox', { name: /^Books/ })).not.toBeChecked();
    expect(address()).toBe('');
  });
});

describe('YearsPage keyboard focus', () => {
  // Activate a button the way a keyboard user does: focused, then clicked
  const press = (name: string) => {
    const target = screen.getByRole('button', { name });
    target.focus();
    fireEvent.click(target);
  };
  const count = (text: string) => screen.getByText(text, { selector: 'p' });

  it.each([
    ['a pill is removed', '/years?year=2025&type=book', 'Remove filter Books', '3 picks', [{ preventScroll: true }]],
    ['"Clear all" is used', '/years?year=2025&type=book', 'Clear all', '5 picks', [{ preventScroll: true }]],
    ['"Clear filters" is used', '/years?year=2024&who=m2', 'Clear filters', '5 picks', []],
    ['"See 2026" is used', '/years', 'See 2026', '1 pick', []],
  ])('moves to the result count when %s', async (_name, at, name, result, focusArgs) => {
    renderPage({ at });
    await loaded();
    const focus = jest.spyOn(HTMLParagraphElement.prototype, 'focus');
    press(name);
    expect(count(result)).toHaveFocus();
    expect(count(result)).toHaveAttribute('tabindex', '-1');
    expect(focus.mock.calls).toEqual([focusArgs]);
  });

  it('stays on a checkbox when it is ticked', async () => {
    renderPage();
    await loaded();
    const books = screen.getByRole('checkbox', { name: /^Books/ });
    books.focus();
    fireEvent.click(books);
    expect(books).toHaveFocus();
  });
});
