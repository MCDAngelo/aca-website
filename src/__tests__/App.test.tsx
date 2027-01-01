import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import App from '../App';
import { supabase } from '../supabase';
import {
  getMediaItemById,
  getRecommendations,
  getRecommendationsByMediaItem,
  getYears,
} from '../services/supabaseService';

// What stays in the browser when the signed-in person changes. The real
// App, AuthContext and pages, on a stand-in for Supabase.
jest.mock('../supabase', () => ({
  supabase: {
    auth: { getSession: jest.fn(), onAuthStateChange: jest.fn(), signOut: jest.fn() },
    from: jest.fn(),
  },
}));
jest.mock('../services/supabaseService');

const TITLE = 'Secret Title';
const item = { id: 'i1', media_type: 'book', title: TITLE, metadata: {}, created_at: '' };
const never = () => new Promise(() => {});

const sessionFor = (name: string) => ({
  user: { id: `uid-${name}`, email: `${name}@example.com` },
});
const memberRow = (name: string) => ({
  data: { id: `m-${name}`, name, user_id: `uid-${name}`, is_admin: false, created_at: '' },
  error: null,
});

// Answers family_members lookups, given the column and value searched for
const lookUpMember = jest.fn();
let emit: (event: string, session: unknown) => Promise<void>;

const flush = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

const openAs = async (name: string, path = '/media/i1') => {
  (supabase.auth.getSession as jest.Mock).mockResolvedValue({
    data: { session: sessionFor(name) },
    error: null,
  });
  window.history.pushState(null, '', '/');
  window.history.pushState(null, '', path);
  render(<App />);
  await screen.findAllByText(name);
};

const signOut = async () => {
  fireEvent.click(screen.getAllByRole('button', { name: 'Sign Out' })[0]);
  await screen.findByText('Family Members Only');
};

const goBack = async () => {
  let path = '';
  const arrived = new Promise<void>((resolve) =>
    window.addEventListener(
      'popstate',
      () => {
        path = window.location.pathname;
        resolve();
      },
      { once: true, capture: true }
    )
  );
  await act(async () => {
    window.history.back();
    await arrived;
  });
  return path;
};

describe('when the signed-in person changes', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    (supabase.auth.onAuthStateChange as jest.Mock).mockImplementation((callback) => {
      emit = async (event, session) => {
        await act(async () => {
          callback(event, session);
          // The member lookup starts just after the callback
          await new Promise((resolve) => setTimeout(resolve, 0));
        });
      };
      return { data: { subscription: { unsubscribe: () => {} } } };
    });
    (supabase.auth.signOut as jest.Mock).mockResolvedValue({ error: null });
    lookUpMember.mockImplementation(async (_column: string, value: string) =>
      memberRow(value.replace('uid-', ''))
    );
    (supabase.from as jest.Mock).mockImplementation(() => ({
      select: () => ({
        eq: (column: string, value: string) => ({
          single: () => lookUpMember(column, value),
          maybeSingle: () => lookUpMember(column, value),
        }),
      }),
    }));
    (getMediaItemById as jest.Mock).mockResolvedValue(item);
    (getRecommendations as jest.Mock).mockResolvedValue([]);
    (getRecommendationsByMediaItem as jest.Mock).mockResolvedValue([]);
    (getYears as jest.Mock).mockResolvedValue([]);
  });

  afterEach(() => jest.restoreAllMocks());

  it('loads a page once on the first sign-in', async () => {
    await openAs('Ann');
    await screen.findByText(TITLE);
    await flush();
    expect(getMediaItemById).toHaveBeenCalledTimes(1);
    expect(window.location.pathname).toBe('/media/i1');
  });

  it('shows nothing on Back after signing out', async () => {
    await openAs('Ann');
    await screen.findByText(TITLE);
    (getMediaItemById as jest.Mock).mockImplementation(never);
    await signOut();
    // The sign-in page that replaced the title comes first, then the title's
    for (const path of ['/login', '/media/i1']) {
      const arrivedAt = await goBack();
      expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
      expect(arrivedAt).toBe(path);
      await screen.findByText('Sign In to ACA Archive');
    }
    expect(getMediaItemById).toHaveBeenCalledTimes(1);
  });

  it('removes the page when Supabase reports a sign-out', async () => {
    await openAs('Ann');
    await screen.findByText(TITLE);
    await emit('SIGNED_OUT', null);
    await screen.findByText('Sign In to ACA Archive');
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });

  it('starts afresh for a different person, on the same page', async () => {
    await openAs('Ann');
    await screen.findByText(TITLE);
    (getMediaItemById as jest.Mock).mockImplementation(never);
    await emit('SIGNED_IN', sessionFor('Bob'));
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    await screen.findAllByText('Bob');
    await waitFor(() => expect(getMediaItemById).toHaveBeenCalledTimes(2));
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
    expect(window.location.pathname).toBe('/media/i1');
  });

  it("ignores a request the last person's page was waiting for", async () => {
    let answerAnn: (value: unknown) => void = () => {};
    (getMediaItemById as jest.Mock).mockImplementationOnce(
      () => new Promise((resolve) => { answerAnn = resolve; })
    );
    await openAs('Ann');
    await waitFor(() => expect(getMediaItemById).toHaveBeenCalledTimes(1));
    (getMediaItemById as jest.Mock).mockImplementation(never);
    await emit('SIGNED_IN', sessionFor('Bob'));
    await waitFor(() => expect(getMediaItemById).toHaveBeenCalledTimes(2));
    answerAnn(item);
    await flush();
    expect(screen.queryByText(TITLE)).not.toBeInTheDocument();
  });

  it("ignores the last person's profile if it arrives late", async () => {
    await openAs('Ann');
    await screen.findByText(TITLE);
    let answerAnn: (value: unknown) => void = () => {};
    lookUpMember.mockImplementationOnce(
      () => new Promise((resolve) => { answerAnn = resolve; })
    );
    await emit('TOKEN_REFRESHED', sessionFor('Ann'));
    await emit('SIGNED_IN', sessionFor('Bob'));
    answerAnn(memberRow('Ann'));
    await flush();
    expect(screen.getAllByText('Bob').length).toBeGreaterThan(0);
    expect(screen.queryByText('Ann')).not.toBeInTheDocument();
  });

  it.each(['TOKEN_REFRESHED', 'SIGNED_IN'])(
    'keeps the page, a half-written note and the data on %s for the same person',
    async (event) => {
      await openAs('Ann');
      fireEvent.click(await screen.findByRole('button', { name: 'Recommend this' }));
      fireEvent.change(screen.getByLabelText(/notes/i), { target: { value: 'half-written' } });

      await emit(event, sessionFor('Ann'));
      await flush();
      expect(screen.getByLabelText(/notes/i)).toHaveValue('half-written');

      // Supabase also sends these when a laptop wakes, before it is online
      lookUpMember.mockResolvedValue({ data: null, error: { message: 'Failed to fetch' } });
      await emit(event, sessionFor('Ann'));
      await flush();
      expect(screen.getByLabelText(/notes/i)).toHaveValue('half-written');
      expect(getMediaItemById).toHaveBeenCalledTimes(1);
    }
  );

  it('removes access when the same person is no longer a member', async () => {
    await openAs('Ann');
    await screen.findByText(TITLE);
    lookUpMember.mockResolvedValue({ data: null, error: { code: 'PGRST116', message: 'no rows' } });
    await emit('TOKEN_REFRESHED', sessionFor('Ann'));
    await waitFor(() => expect(screen.queryByText(TITLE)).not.toBeInTheDocument());
  });
});
