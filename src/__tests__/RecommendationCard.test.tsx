import React from 'react';
import { render, screen, fireEvent } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import RecommendationCard from '../components/RecommendationCard';
import { MediaItem, Recommendation } from '../types';

jest.mock('../services/supabaseService', () => ({
  releasePick: jest.fn(),
  hidePick: jest.fn(),
  releaseMyPicks: jest.fn(),
  releaseYear: jest.fn(),
  unreleaseYear: jest.fn(),
  NothingChangedError: class extends Error {},
}));

const item: MediaItem = {
  id: 'i1',
  media_type: 'book',
  title: 'Title One',
  creator: 'Author One',
  created_at: '2026-01-01T00:00:00Z',
};

// `null` stands for a pick whose title did not come back
const renderCard = (
  itemOverrides: Partial<MediaItem> | null = {},
  { isOwner = false }: { isOwner?: boolean } = {}
) => {
  const rec: Recommendation = {
    id: 'r1',
    media_item_id: 'i1',
    family_member_id: 'm1',
    year_id: 'y1',
    is_main_pick: true,
    notes: 'Loved it',
    released_at: null,
    created_at: '2026-03-01T00:00:00Z',
    media_item: itemOverrides ? { ...item, ...itemOverrides } : undefined,
    family_member: {
      id: 'm1',
      name: 'Ana',
      is_admin: false,
      created_at: '2026-01-01T00:00:00Z',
    },
  };
  return render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <RecommendationCard rec={rec} isOwner={isOwner} />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe('RecommendationCard', () => {
  it('shows the pick and links its title', () => {
    renderCard();
    expect(screen.getByRole('link', { name: 'Title One' })).toHaveAttribute('href', '/media/i1');
    ['Book', 'Author One', 'Recommended by Ana', '★ Main pick', 'Loved it'].forEach((text) =>
      expect(screen.getByText(text)).toBeInTheDocument()
    );
  });

  it('falls back to an initial when the cover fails to load', () => {
    renderCard({ cover_image: 'https://example.com/x.jpg' });
    fireEvent.error(screen.getByAltText('Title One cover'));
    expect(screen.getByText('T')).toBeInTheDocument();
  });

  it('offers Release only to the owner of a hidden pick', () => {
    const { unmount } = renderCard({}, { isOwner: true });
    expect(screen.getByText('Hidden')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Release' })).toBeInTheDocument();
    unmount();
    renderCard({}, { isOwner: false });
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
  });

  it('copes with a missing title', () => {
    renderCard(null, { isOwner: true });
    expect(screen.getByText('Title unavailable')).toBeInTheDocument();
    expect(screen.queryByRole('link')).not.toBeInTheDocument();
    ['Recommended by Ana', '★ Main pick', 'Loved it'].forEach((text) =>
      expect(screen.getByText(text)).toBeInTheDocument()
    );
    expect(screen.getByRole('button', { name: 'Release' })).toBeInTheDocument();
  });
});

describe('long notes', () => {
  // jsdom has no layout, so the heights are stubbed
  const setHeights = (full: number, visible: number) => {
    jest.spyOn(HTMLElement.prototype, 'scrollHeight', 'get').mockReturnValue(full);
    jest.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(visible);
  };
  afterEach(() => jest.restoreAllMocks());

  it('are cut short, and open and close with a button', () => {
    setHeights(200, 40);
    renderCard();
    expect(screen.getByText('Loved it')).toHaveClass('line-clamp-2');
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(screen.getByText('Loved it')).not.toHaveClass('line-clamp-2');
    fireEvent.click(screen.getByRole('button', { name: 'Show less' }));
    expect(screen.getByText('Loved it')).toHaveClass('line-clamp-2');
  });

  it('have no button when they fit', () => {
    setHeights(40, 40);
    renderCard();
    expect(screen.queryByRole('button', { name: 'Show more' })).not.toBeInTheDocument();
  });
});
