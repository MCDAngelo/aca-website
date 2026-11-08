import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import MediaForm from '../components/MediaForm';
import { runSearch } from '../services/mediaSearch';

jest.mock('../services/mediaSearch', () => ({ runSearch: jest.fn() }));
jest.mock('../services/storageService', () => ({ uploadBookCover: jest.fn() }));

const mockRunSearch = runSearch as jest.Mock;

const field = (container: HTMLElement, name: string) =>
  // eslint-disable-next-line testing-library/no-node-access
  container.querySelector(`input[name="${name}"]`) as HTMLInputElement;

const searchAndPick = async (placeholder: string, term: string, resultTitle: string) => {
  fireEvent.change(screen.getByPlaceholderText(placeholder), { target: { value: term } });
  fireEvent.click(await screen.findByText(resultTitle, {}, { timeout: 2000 }));
};

describe('MediaForm', () => {
  beforeEach(() => {
    mockRunSearch.mockReset();
  });

  it('switching to a different category clears visible fields and hidden details', async () => {
    mockRunSearch.mockResolvedValue([
      {
        media_type: 'book',
        title: 'Dune',
        creator: 'Frank Herbert',
        description: 'Spice',
        metadata: { isbn: '123' },
        external_id: 'gb1',
      },
    ]);
    const onSubmit = jest.fn();
    const { container } = render(<MediaForm onSubmit={onSubmit} isLoading={false} />);

    await searchAndPick('Search by title or author...', 'dune', 'Dune');
    expect(field(container, 'title').value).toBe('Dune');

    fireEvent.click(screen.getByRole('button', { name: 'Film / TV' }));
    expect(field(container, 'title').value).toBe('');
    expect(field(container, 'creator').value).toBe('');

    fireEvent.change(field(container, 'title'), { target: { value: 'Inception' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add to Collection' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        media_type: 'film_tv',
        title: 'Inception',
        creator: '',
        description: '',
        metadata: {},
        external_id: undefined,
      })
    );
  });

  it('clicking the already-selected category keeps the form', () => {
    const { container } = render(<MediaForm onSubmit={jest.fn()} isLoading={false} />);
    fireEvent.change(field(container, 'title'), { target: { value: 'Keep me' } });
    fireEvent.click(screen.getByRole('button', { name: 'Book' }));
    expect(field(container, 'title').value).toBe('Keep me');
  });

  it('picking a second result replaces the first', async () => {
    mockRunSearch.mockResolvedValue([
      {
        media_type: 'book',
        title: 'Alpha',
        description: 'desc A',
        metadata: { isbn: '1' },
        external_id: 'a',
      },
      { media_type: 'book', title: 'Beta', metadata: { isbn: '2' }, external_id: 'b' },
    ]);
    const onSubmit = jest.fn();
    render(<MediaForm onSubmit={onSubmit} isLoading={false} />);

    await searchAndPick('Search by title or author...', 'alpha', 'Alpha');
    await searchAndPick('Search by title or author...', 'beta', 'Beta');
    fireEvent.click(screen.getByRole('button', { name: 'Add to Collection' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Beta',
        description: '',
        metadata: { isbn: '2' },
        external_id: 'b',
      })
    );
  });

  it('edit mode keeps initial values', async () => {
    const onSubmit = jest.fn();
    const { container } = render(
      <MediaForm
        onSubmit={onSubmit}
        isLoading={false}
        initialData={{
          id: 'x1',
          media_type: 'music',
          title: 'Abbey Road',
          creator: 'The Beatles',
          metadata: { apple_id: '9', music_kind: 'album' },
        }}
      />
    );
    expect(screen.queryByText(/Category\*/)).toBeNull();
    expect(field(container, 'title').value).toBe('Abbey Road');

    fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        media_type: 'music',
        title: 'Abbey Road',
        metadata: { apple_id: '9', music_kind: 'album' },
      })
    );
  });
});
