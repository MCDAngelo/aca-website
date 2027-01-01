import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import PickReleaseControl from '../components/PickReleaseControl';
import { releasePick, hidePick, NothingChangedError } from '../services/supabaseService';
import { handleError } from '../utils/errorHandler';
import { Recommendation } from '../types';

jest.mock('../services/supabaseService', () => {
  class NothingChangedError extends Error {
    constructor(message = 'Nothing was changed.') {
      super(message);
      Object.setPrototypeOf(this, NothingChangedError.prototype);
    }
  }
  return {
    releasePick: jest.fn(),
    hidePick: jest.fn(),
    releaseMyPicks: jest.fn(),
    releaseYear: jest.fn(),
    unreleaseYear: jest.fn(),
    NothingChangedError,
  };
});
jest.mock('../utils/errorHandler', () => ({ handleError: jest.fn() }));

const pick = (
  releasedAt: string | null = null,
  yearReleasedAt: string | null = null
): Recommendation => ({
  id: 'r1',
  media_item_id: 'i1',
  family_member_id: 'm1',
  year_id: 'y2',
  is_main_pick: false,
  released_at: releasedAt,
  created_at: '2026-03-01T00:00:00Z',
  year: {
    id: 'y2',
    academic_year: '2026',
    is_active: true,
    released_at: yearReleasedAt,
    created_at: '2026-01-01T00:00:00Z',
  },
});

const DATE = '2026-12-01T00:00:00Z';

const renderControl = (rec: Recommendation, isOwner = true) => {
  const client = new QueryClient();
  const invalidate = jest.spyOn(client, 'invalidateQueries');
  const view = render(
    <QueryClientProvider client={client}>
      <PickReleaseControl rec={rec} isOwner={isOwner} />
    </QueryClientProvider>
  );
  return { ...view, invalidate };
};

const invalidatedKeys = (invalidate: jest.SpyInstance) =>
  invalidate.mock.calls.map(([filters]) => filters.queryKey[0]);

const ALL_KEYS = ['recommendations', 'years', 'media_items', 'media_item'];

describe('PickReleaseControl', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (releasePick as jest.Mock).mockResolvedValue(undefined);
    (hidePick as jest.Mock).mockResolvedValue(undefined);
  });

  it('lets the owner release a hidden pick', async () => {
    const { invalidate } = renderControl(pick());
    expect(screen.getByText('Hidden')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Hide again' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Release' }));
    await waitFor(() => expect(invalidatedKeys(invalidate)).toEqual(ALL_KEYS));
    expect(releasePick).toHaveBeenCalledWith('r1');
    expect(handleError).not.toHaveBeenCalled();
  });

  it('lets the owner hide a released pick again', async () => {
    const { invalidate } = renderControl(pick(DATE));
    expect(screen.queryByText('Hidden')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Release' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Hide again' }));
    await waitFor(() => expect(invalidatedKeys(invalidate)).toEqual(ALL_KEYS));
    expect(hidePick).toHaveBeenCalledWith('r1');
  });

  it.each([null, DATE])('renders nothing once the year is released', (own) => {
    const { container } = renderControl(pick(own, DATE));
    expect(container).toBeEmptyDOMElement();
  });

  it.each([null, DATE])('renders nothing for anyone but the owner', (own) => {
    const { container } = renderControl(pick(own), false);
    expect(container).toBeEmptyDOMElement();
  });

  it('disables the button while saving', async () => {
    (releasePick as jest.Mock).mockReturnValue(new Promise(() => {}));
    renderControl(pick());
    fireEvent.click(screen.getByRole('button', { name: 'Release' }));
    await waitFor(() => expect(screen.getByRole('button', { name: 'Release' })).toBeDisabled());
  });

  it('says when nothing was changed, and refreshes the out-of-date data', async () => {
    (releasePick as jest.Mock).mockRejectedValue(new NothingChangedError());
    const { invalidate } = renderControl(pick());
    fireEvent.click(screen.getByRole('button', { name: 'Release' }));
    await waitFor(() =>
      expect(handleError).toHaveBeenCalledWith(expect.any(Error), 'Nothing was changed.')
    );
    expect(invalidatedKeys(invalidate)).toEqual(ALL_KEYS);
  });

  it.each([
    ['Release', null, releasePick, 'Failed to release. Please try again.'],
    ['Hide again', DATE, hidePick, 'Failed to hide. Please try again.'],
  ])('shows a short message when "%s" fails', async (name, own, service, message) => {
    (service as jest.Mock).mockRejectedValue(new Error('boom'));
    renderControl(pick(own));
    fireEvent.click(screen.getByRole('button', { name }));
    await waitFor(() => expect(handleError).toHaveBeenCalledWith(expect.any(Error), message));
  });
});
