import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import YearReleaseControls from '../components/YearReleaseControls';
import { releaseMyPicks, releaseYear, unreleaseYear } from '../services/supabaseService';
import { handleError } from '../utils/errorHandler';
import { Year } from '../types';

jest.mock('../services/supabaseService', () => {
  class NothingChangedError extends Error {}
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

const renderControls = (
  props: Partial<React.ComponentProps<typeof YearReleaseControls>> = {}
) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <YearReleaseControls
        year={year()}
        memberId="m1"
        hasHiddenPick={false}
        isAdmin={false}
        onYearChange={() => {}}
        {...props}
      />
    </QueryClientProvider>
  );
};

const button = (name: string) => screen.queryByRole('button', { name });

// A mutation would start on a later tick
const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

describe('YearReleaseControls', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    (releaseMyPicks as jest.Mock).mockResolvedValue(undefined);
    (releaseYear as jest.Mock).mockResolvedValue(undefined);
    (unreleaseYear as jest.Mock).mockResolvedValue(undefined);
  });

  afterEach(() => jest.restoreAllMocks());

  it('lets an admin release the year when they have nothing hidden', () => {
    renderControls({ isAdmin: true });
    expect(button('Release all picks')).toBeInTheDocument();
    expect(button('Release all mine')).not.toBeInTheDocument();
  });

  it('explains that picks are hidden while the year is unreleased', () => {
    renderControls();
    expect(screen.getByText(NOTE)).toBeInTheDocument();
  });

  it('has no note and no "Release all mine" once the year is released', () => {
    renderControls({ isAdmin: true, year: year(DATE), hasHiddenPick: true });
    expect(screen.queryByText(NOTE)).not.toBeInTheDocument();
    expect(button('Release all mine')).not.toBeInTheDocument();
  });

  it('renders nothing for a non-admin once the year is released', () => {
    const { container } = renderControls({ year: year(DATE), hasHiddenPick: true });
    expect(container).toBeEmptyDOMElement();
  });

  it('releases all of the member\'s picks without asking or reporting', async () => {
    const confirm = jest.spyOn(window, 'confirm');
    const onYearChange = jest.fn();
    renderControls({ hasHiddenPick: true, onYearChange });
    fireEvent.click(screen.getByRole('button', { name: 'Release all mine' }));
    await waitFor(() => expect(releaseMyPicks).toHaveBeenCalledWith('y1', 'm1'));
    expect(confirm).not.toHaveBeenCalled();
    expect(onYearChange).not.toHaveBeenCalled();
  });

  it('has no "Release all mine" when the member has nothing hidden', () => {
    renderControls();
    expect(button('Release all mine')).not.toBeInTheDocument();
  });

  it('releases the year after the admin confirms', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    renderControls({ isAdmin: true });
    fireEvent.click(screen.getByRole('button', { name: 'Release all picks' }));
    expect(confirm).toHaveBeenCalledWith(
      "Release everyone's picks for 2026? The whole family will see them straight away."
    );
    await waitFor(() => expect(releaseYear).toHaveBeenCalled());
    expect((releaseYear as jest.Mock).mock.calls[0][0]).toBe('y1');
  });

  it('undoes a release after the admin confirms', async () => {
    const confirm = jest.spyOn(window, 'confirm').mockReturnValue(true);
    renderControls({ isAdmin: true, year: year(DATE) });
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
    renderControls({ isAdmin: true, year: year(releasedAt) });
    fireEvent.click(screen.getByRole('button', { name }));
    await flush();
    expect(releaseYear).not.toHaveBeenCalled();
    expect(unreleaseYear).not.toHaveBeenCalled();
  });

  it.each([['Release all picks', null], ['Undo release', DATE]])(
    'reports "%s" only once confirmed', async (name, releasedAt) => {
      const confirm = jest.spyOn(window, 'confirm').mockReturnValue(false);
      const onYearChange = jest.fn();
      renderControls({ isAdmin: true, year: year(releasedAt), onYearChange });
      fireEvent.click(screen.getByRole('button', { name }));
      expect(onYearChange).not.toHaveBeenCalled();
      confirm.mockReturnValue(true);
      fireEvent.click(screen.getByRole('button', { name }));
      await waitFor(() => expect(onYearChange).toHaveBeenCalledTimes(1));
    });

  it.each([null, DATE])('gives non-admins neither admin button', (releasedAt) => {
    renderControls({ year: year(releasedAt) });
    expect(button('Release all picks')).not.toBeInTheDocument();
    expect(button('Undo release')).not.toBeInTheDocument();
  });

  it.each([
    ['Release all mine', null, releaseMyPicks, 'Failed to release. Please try again.'],
    ['Release all picks', null, releaseYear, 'Failed to release. Please try again.'],
    ['Undo release', DATE, unreleaseYear, 'Failed to hide. Please try again.'],
  ])('shows a message when "%s" fails', async (name, releasedAt, service, message) => {
    jest.spyOn(window, 'confirm').mockReturnValue(true);
    (service as jest.Mock).mockRejectedValue(new Error('boom'));
    renderControls({ isAdmin: true, year: year(releasedAt), hasHiddenPick: true });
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
    renderControls({ isAdmin: true, year: year(releasedAt), hasHiddenPick: true });
    fireEvent.click(screen.getByRole('button', { name }));
    await waitFor(() => expect(screen.getByRole('button', { name })).toBeDisabled());
  });
});
