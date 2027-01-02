import React from 'react';
import { render, screen } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import HomePage from '../pages/HomePage';
import { getRecommendations } from '../services/supabaseService';
import { useAuth } from '../context/AuthContext';
import { Recommendation } from '../types';

jest.mock('../services/supabaseService', () => ({
  getRecommendations: jest.fn(),
}));
jest.mock('../context/AuthContext', () => ({ useAuth: jest.fn() }));

const pick = (
  title: string,
  memberId: string,
  createdAt: string,
  releasedAt: string | null
): Recommendation => ({
  id: `r-${title}`,
  media_item_id: `i-${title}`,
  family_member_id: memberId,
  year_id: 'y1',
  is_main_pick: false,
  released_at: releasedAt,
  created_at: createdAt,
  media_item: { id: `i-${title}`, media_type: 'book', title, created_at: createdAt },
  year: { id: 'y1', academic_year: '2026', is_active: true, released_at: null, created_at: '' },
});

it('shows only released picks, the most recently visible first', async () => {
  (useAuth as jest.Mock).mockReturnValue({
    user: { id: 'u1' },
    familyMember: { id: 'm1', name: 'Member One' },
    isLoading: false,
    signOut: jest.fn(),
  });
  // Newest written first, as the service returns them
  (getRecommendations as jest.Mock).mockResolvedValue([
    pick('My Hidden Pick', 'm1', '2026-04-01T00:00:00Z', null),
    pick('Released First', 'm2', '2026-03-01T00:00:00Z', '2026-05-01T00:00:00Z'),
    pick('Released Last', 'm3', '2026-02-01T00:00:00Z', '2026-06-01T00:00:00Z'),
  ]);
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    </QueryClientProvider>
  );

  await screen.findByText('Released Last');
  expect(screen.getAllByRole('heading', { level: 3 }).map((h) => h.textContent)).toEqual([
    'Released Last',
    'Released First',
  ]);
  // Without year=all, the page would show only one year
  expect(screen.getByRole('link', { name: 'View all →' })).toHaveAttribute('href', '/years?year=all');
  expect(screen.getByRole('link', { name: 'Browse by Year' })).toHaveAttribute('href', '/years');
});

// Google's branding check reads this page signed out, and compares the heading
// with the app name on its sign-in screen
it('says what the site is to people who are not signed in', () => {
  (useAuth as jest.Mock).mockReturnValue({
    user: null,
    familyMember: null,
    isLoading: false,
    signOut: jest.fn(),
  });
  (getRecommendations as jest.Mock).mockResolvedValue([]);
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <HomePage />
      </MemoryRouter>
    </QueryClientProvider>
  );

  expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(/^ACA Archive$/);
  expect(screen.getByText(/private family website for our annual culture awards/i)).toBeInTheDocument();
});
