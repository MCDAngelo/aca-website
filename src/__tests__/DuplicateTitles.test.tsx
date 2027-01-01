import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import DuplicateTitles from '../components/DuplicateTitles';
import { getNotDuplicates, mergeMediaItems, markNotDuplicates } from '../services/supabaseService';
import { handleError, showSuccess } from '../utils/errorHandler';
import { MediaItem, Recommendation } from '../types';

jest.mock('../services/supabaseService', () => ({
  getNotDuplicates: jest.fn(),
  mergeMediaItems: jest.fn(),
  markNotDuplicates: jest.fn(),
}));
jest.mock('../utils/errorHandler', () => ({ handleError: jest.fn(), showSuccess: jest.fn() }));

const item = (id: string, over: Partial<MediaItem> = {}): MediaItem => ({
  id,
  media_type: 'book',
  title: 'The Overstory',
  creator: 'Richard Powers',
  created_at: '2026-01-01T00:00:00Z',
  ...over,
});

const items = [
  item('new', { title: 'the overstory', created_at: '2026-02-01T00:00:00Z' }),
  item('old'),
];

const pick = (
  id: string,
  itemId: string,
  name: string,
  releasedAt: string | null = '2026-12-01T00:00:00Z'
): Recommendation => ({
  id,
  media_item_id: itemId,
  family_member_id: name,
  year_id: 'y1',
  is_main_pick: false,
  released_at: releasedAt,
  created_at: '2026-03-01T00:00:00Z',
  family_member: { id: name, name, is_admin: false, created_at: '' },
});

const recommendations = [
  pick('r1', 'old', 'Alex'),
  pick('r2', 'old', 'Alex'),
  pick('r3', 'old', 'Sam', null),
  pick('r4', 'new', 'Jo'),
];

const MERGE_CONFIRM =
  'Merge these two titles? All picks move to the one you keep, and the other is deleted. This cannot be undone.';
const ALL_KEYS = ['media_items', 'media_item', 'recommendations', 'not_duplicates'];

const renderSection = (list: MediaItem[] = items) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const invalidate = jest.spyOn(client, 'invalidateQueries');
  const section = (shown: MediaItem[]) => (
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <DuplicateTitles items={shown} recommendations={recommendations} years={[]} />
      </MemoryRouter>
    </QueryClientProvider>
  );
  const view = render(section(list));
  const showItems = (shown: MediaItem[]) => view.rerender(section(shown));
  return { ...view, invalidate, showItems };
};

// A mutation starts a few ticks after the click, so let those run before
// asserting that nothing was called
const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

const added = (date: string) =>
  new Date(date).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
  });

const invalidatedKeys = (invalidate: jest.SpyInstance) =>
  invalidate.mock.calls.map(([filters]) => filters.queryKey[0]);

const mergeButton = () => screen.findByRole('button', { name: 'Merge' });

describe('DuplicateTitles', () => {
  let confirm: jest.SpyInstance;

  beforeEach(() => {
    jest.clearAllMocks();
    (getNotDuplicates as jest.Mock).mockResolvedValue([]);
    (mergeMediaItems as jest.Mock).mockResolvedValue(undefined);
    (markNotDuplicates as jest.Mock).mockResolvedValue(undefined);
    confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
  });

  afterEach(() => confirm.mockRestore());

  it('shows both copies with their details and visible pickers, keeping the older', async () => {
    renderSection();
    const older = await screen.findByRole('link', { name: 'The Overstory' });
    expect(older).toHaveAttribute('href', '/media/old');
    expect(screen.getByRole('link', { name: 'the overstory' })).toHaveAttribute('href', '/media/new');
    expect(screen.getAllByText('Richard Powers · Book')).toHaveLength(2);
    // Each name once, and nobody whose pick is still hidden
    expect(screen.getByText('Picked by Alex')).toBeInTheDocument();
    expect(screen.getByText('Picked by Jo')).toBeInTheDocument();
    expect(screen.queryByText(/Sam/)).not.toBeInTheDocument();
    expect(
      screen.getByRole('radio', { name: 'Keep this one: The Overstory (older copy)' })
    ).toBeChecked();
    expect(
      screen.getByRole('radio', { name: 'Keep this one: the overstory (newer copy)' })
    ).not.toBeChecked();
  });

  it('says which copy is older, which is newer, and when each was added', async () => {
    renderSection();
    expect(
      await screen.findByText(`Older copy, added ${added('2026-01-01T00:00:00Z')}`)
    ).toBeInTheDocument();
    expect(
      screen.getByText(`Newer copy, added ${added('2026-02-01T00:00:00Z')}`)
    ).toBeInTheDocument();
  });

  it('gives each pair its own radio group', async () => {
    renderSection([...items, item('third', { created_at: '2026-04-01T00:00:00Z' })]);
    await screen.findAllByRole('button', { name: 'Merge' });
    const radios = screen.getAllByRole('radio') as HTMLInputElement[];
    expect(new Set(radios.map((r) => r.name)).size).toBe(3);
    expect(radios.filter((r) => r.checked)).toHaveLength(3);
  });

  it('merges into the older copy after confirming', async () => {
    const { invalidate } = renderSection();
    fireEvent.click(await mergeButton());
    expect(confirm).toHaveBeenCalledWith(MERGE_CONFIRM);
    await waitFor(() => expect(invalidatedKeys(invalidate)).toEqual(ALL_KEYS));
    expect(mergeMediaItems).toHaveBeenCalledWith('old', 'new');
    expect(showSuccess).toHaveBeenCalledWith('Titles merged.');
  });

  it('keeps the newer copy when chosen', async () => {
    renderSection();
    await mergeButton();
    fireEvent.click(screen.getByRole('radio', { name: /newer copy/ }));
    fireEvent.click(await mergeButton());
    await waitFor(() => expect(mergeMediaItems).toHaveBeenCalledWith('new', 'old'));
  });

  it('keeps the chosen copy when the items arrive in a different order', async () => {
    // Added at the same moment, so only the ids can settle which comes first
    const tied = [item('a'), item('b', { title: 'the overstory' })];
    const { showItems } = renderSection([tied[1], tied[0]]);
    await mergeButton();
    fireEvent.click(screen.getByRole('radio', { name: /newer copy/ }));
    showItems(tied);
    fireEvent.click(await mergeButton());
    await waitFor(() => expect(mergeMediaItems).toHaveBeenCalledWith('b', 'a'));
  });

  it('does nothing when the merge is cancelled', async () => {
    confirm.mockReturnValue(false);
    renderSection();
    fireEvent.click(await mergeButton());
    expect(confirm).toHaveBeenCalledWith(MERGE_CONFIRM);
    await flush();
    expect(mergeMediaItems).not.toHaveBeenCalled();
  });

  it('disables every button while a merge is running', async () => {
    (mergeMediaItems as jest.Mock).mockReturnValue(new Promise(() => {}));
    renderSection([...items, item('third', { created_at: '2026-04-01T00:00:00Z' })]);
    fireEvent.click((await screen.findAllByRole('button', { name: 'Merge' }))[0]);
    await waitFor(() =>
      screen.getAllByRole('button').forEach((button) => expect(button).toBeDisabled())
    );
    expect(screen.getAllByRole('button')).toHaveLength(6);
  });

  it('remembers a pair that is not the same', async () => {
    const { invalidate } = renderSection();
    fireEvent.click(await screen.findByRole('button', { name: 'Not the same' }));
    await waitFor(() => expect(invalidatedKeys(invalidate)).toEqual(ALL_KEYS));
    expect(markNotDuplicates).toHaveBeenCalledWith('old', 'new');
    expect(confirm).not.toHaveBeenCalled();
  });

  it.each([
    ['Merge', mergeMediaItems, 'Failed to merge titles. Please try again.'],
    ['Not the same', markNotDuplicates, 'Failed to save. Please try again.'],
  ])('reports a failed "%s" and refreshes the list', async (name, service, message) => {
    (service as jest.Mock).mockRejectedValue(new Error('boom'));
    const { invalidate } = renderSection();
    fireEvent.click(await screen.findByRole('button', { name }));
    await waitFor(() => expect(handleError).toHaveBeenCalledWith(expect.any(Error), message));
    await waitFor(() => expect(invalidatedKeys(invalidate)).toEqual(ALL_KEYS));
    expect(showSuccess).not.toHaveBeenCalled();
  });

  it('leaves out dismissed pairs and says when there are none', async () => {
    (getNotDuplicates as jest.Mock).mockResolvedValue([{ item_a: 'new', item_b: 'old' }]);
    renderSection();
    expect(await screen.findByText('No likely duplicates found.')).toBeInTheDocument();
  });

  it('shows nothing until the dismissed pairs load', () => {
    (getNotDuplicates as jest.Mock).mockReturnValue(new Promise(() => {}));
    const { container } = renderSection();
    expect(container).toBeEmptyDOMElement();
  });

  it('says when the list could not be loaded', async () => {
    (getNotDuplicates as jest.Mock).mockRejectedValue(new Error('boom'));
    renderSection();
    expect(
      await screen.findByText("Couldn't load the list of possible duplicates.")
    ).toBeInTheDocument();
    expect(screen.queryByText('No likely duplicates found.')).not.toBeInTheDocument();
  });
});
