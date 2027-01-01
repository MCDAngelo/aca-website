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

  it('labels music results as album or song and submits the picked album', async () => {
    mockRunSearch.mockResolvedValue([
      {
        media_type: 'music',
        title: 'Abbey Road',
        creator: 'The Beatles',
        metadata: { apple_id: '9', music_kind: 'album' },
        external_id: '9',
      },
      {
        media_type: 'music',
        title: 'Come Together',
        creator: 'The Beatles',
        metadata: { apple_id: '1', music_kind: 'song', album: 'Abbey Road (Remastered)' },
        external_id: '1',
      },
    ]);
    const onSubmit = jest.fn();
    render(<MediaForm onSubmit={onSubmit} isLoading={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Music' }));
    fireEvent.change(screen.getByPlaceholderText('Search by album or song...'), {
      target: { value: 'abbey road' },
    });

    expect(await screen.findByText('Album', {}, { timeout: 2000 })).toBeTruthy();
    expect(screen.getByText('Song from Abbey Road (Remastered)')).toBeTruthy();

    fireEvent.click(screen.getByText('Abbey Road'));
    fireEvent.click(screen.getByRole('button', { name: 'Add to Collection' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({
        title: 'Abbey Road',
        metadata: { apple_id: '9', music_kind: 'album' },
        external_id: '9',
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

  it('Other category stores a trimmed kind', async () => {
    const onSubmit = jest.fn();
    const { container } = render(<MediaForm onSubmit={onSubmit} isLoading={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Other' }));
    fireEvent.change(screen.getByPlaceholderText('e.g. Recipe, Substack, Article'), {
      target: { value: '  Recipe ' },
    });
    fireEvent.change(field(container, 'title'), { target: { value: 'Focaccia' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add to Collection' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ media_type: 'generic', metadata: { kind: 'Recipe' } })
    );
  });

  it('empty kind stores no kind', async () => {
    const onSubmit = jest.fn();
    const { container } = render(<MediaForm onSubmit={onSubmit} isLoading={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Other' }));
    fireEvent.change(field(container, 'title'), { target: { value: 'Focaccia' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add to Collection' }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ media_type: 'generic', metadata: {} })
    );
  });

  it('edit mode prefills kind', () => {
    render(
      <MediaForm
        onSubmit={jest.fn()}
        isLoading={false}
        initialData={{
          id: 'x2',
          media_type: 'generic',
          title: 'Focaccia',
          metadata: { kind: 'Recipe' },
        }}
      />
    );
    expect(
      (screen.getByPlaceholderText('e.g. Recipe, Substack, Article') as HTMLInputElement).value
    ).toBe('Recipe');
  });

  it('edit submit keeps kind', async () => {
    const onSubmit = jest.fn();
    render(
      <MediaForm
        onSubmit={onSubmit}
        isLoading={false}
        initialData={{
          id: 'x2',
          media_type: 'generic',
          title: 'Focaccia',
          metadata: { kind: 'Recipe' },
        }}
      />
    );
    fireEvent.click(screen.getByRole('button', { name: 'Update' }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalled());
    expect(onSubmit).toHaveBeenCalledWith(
      expect.objectContaining({ media_type: 'generic', metadata: { kind: 'Recipe' } })
    );
  });

  it('switching away from Other clears kind', () => {
    render(<MediaForm onSubmit={jest.fn()} isLoading={false} />);
    fireEvent.click(screen.getByRole('button', { name: 'Other' }));
    fireEvent.change(screen.getByPlaceholderText('e.g. Recipe, Substack, Article'), {
      target: { value: 'Recipe' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Book' }));
    fireEvent.click(screen.getByRole('button', { name: 'Other' }));
    expect(
      (screen.getByPlaceholderText('e.g. Recipe, Substack, Article') as HTMLInputElement).value
    ).toBe('');
  });
});
