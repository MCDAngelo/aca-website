import React from 'react';
import { render, screen, within } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter } from 'react-router-dom';
import AdminPage from '../pages/AdminPage';
import {
  getFamilyMembers,
  getMediaItems,
  getNotDuplicates,
  getRecommendations,
  getYears,
} from '../services/supabaseService';
import { useAuth } from '../context/AuthContext';

jest.mock('../services/supabaseService', () => ({
  getFamilyMembers: jest.fn(),
  getMediaItems: jest.fn(),
  getNotDuplicates: jest.fn(),
  getRecommendations: jest.fn(),
  getYears: jest.fn(),
}));
jest.mock('../context/AuthContext', () => ({ useAuth: jest.fn() }));

const LOAD_ERROR = "Couldn't load the list of possible duplicates.";
const NONE = 'No likely duplicates found.';

const renderPage = () => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter>
        <AdminPage />
      </MemoryRouter>
    </QueryClientProvider>
  );
};

describe('AdminPage possible duplicates', () => {
  beforeEach(() => {
    (useAuth as jest.Mock).mockReturnValue({
      user: { id: 'u1' },
      familyMember: { id: 'm1', name: 'Member One' },
      isAdmin: true,
      isLoading: false,
    });
    [getFamilyMembers, getMediaItems, getNotDuplicates, getRecommendations, getYears].forEach(
      (service) => (service as jest.Mock).mockResolvedValue([])
    );
  });

  it('says there are none when everything loaded', async () => {
    renderPage();
    expect(await screen.findByText(NONE)).toBeInTheDocument();
    expect(screen.queryByText(LOAD_ERROR)).not.toBeInTheDocument();
  });

  it.each([
    ['titles', getMediaItems],
    ['picks', getRecommendations],
    ['years', getYears],
  ])('says the list could not be loaded when the %s failed', async (_name, service) => {
    (service as jest.Mock).mockRejectedValue(new Error('boom'));
    renderPage();
    expect(await screen.findByText(LOAD_ERROR)).toBeInTheDocument();
    expect(screen.queryByText(NONE)).not.toBeInTheDocument();
  });

  it('opens every year from the recommendations card', async () => {
    renderPage();
    const viewAll = async (title: string) => {
      const heading = await screen.findByRole('heading', { name: title });
      // eslint-disable-next-line testing-library/no-node-access
      return within(heading.closest('.rounded-lg') as HTMLElement).getByRole('link', {
        name: 'View All',
      });
    };
    expect(await viewAll('Recommendations')).toHaveAttribute('href', '/years?year=all');
    expect(await viewAll('Manage Years')).toHaveAttribute('href', '/years');
  });
});
