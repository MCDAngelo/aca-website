import React from 'react';
import { render, screen, fireEvent, waitFor, act } from '@testing-library/react';
import App from '../App';
import { supabase } from '../supabase';

// The real App and the real Supabase client, on a pretend network. The client's
// own locking and storage are what these tests are about, so it isn't mocked.
const mockFetch = jest.fn();
jest.mock('../supabase', () => ({
  supabase: jest
    .requireActual('@supabase/supabase-js')
    .createClient('https://example.supabase.co', 'anon-key', {
      global: { fetch: (...args: unknown[]) => mockFetch(...args) },
    }),
}));
jest.mock('../services/supabaseService', () => ({
  getRecommendations: jest.fn(async () => []),
}));

const SESSION_KEY = 'sb-example-auth-token';

const sessionFor = (name: string, secondsLeft = 3600) => ({
  access_token: `token-${name}`,
  refresh_token: `refresh-${name}`,
  token_type: 'bearer',
  expires_in: secondsLeft,
  expires_at: Math.floor(Date.now() / 1000) + secondsLeft,
  user: { id: `uid-${name}`, email: `${name}@example.com` },
});

const storeSession = (name: string, secondsLeft?: number) =>
  localStorage.setItem(SESSION_KEY, JSON.stringify(sessionFor(name, secondsLeft)));

const reply = (body: unknown) => ({
  ok: true,
  status: 200,
  statusText: 'OK',
  headers: { get: () => null },
  json: async () => body,
  text: async () => JSON.stringify(body),
});

let answerLogout: () => Promise<unknown>;
let answerRefresh: () => Promise<unknown>;

const wait = (ms: number) => act(() => new Promise<void>((resolve) => setTimeout(resolve, ms)));

const returnToTab = async () => {
  window.dispatchEvent(new Event('visibilitychange'));
  await wait(50);
};

const isClientResponding = () =>
  Promise.race([
    supabase.auth.getSession().then(() => true),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 1000)),
  ]);

const openAs = async (name: string) => {
  storeSession(name);
  window.history.pushState(null, '', '/');
  render(<App />);
  await screen.findAllByText(name);
};

const clickSignOut = async () => {
  fireEvent.click(screen.getAllByRole('button', { name: 'Sign Out' })[0]);
  await screen.findByText('Family Members Only');
};

const logoutCalls = () => mockFetch.mock.calls.filter(([url]) => String(url).includes('/logout'));

describe('the signed-in session', () => {
  beforeEach(() => {
    jest.spyOn(console, 'error').mockImplementation(() => {});
    localStorage.clear();
    answerLogout = async () => reply({});
    answerRefresh = async () => reply({});
    mockFetch.mockReset();
    mockFetch.mockImplementation(async (url: string) => {
      if (String(url).includes('/logout')) return answerLogout();
      if (String(url).includes('/token')) return answerRefresh();
      const name = /user_id=eq\.uid-(\w+)/.exec(String(url))?.[1];
      return reply({ id: `m-${name}`, name, user_id: `uid-${name}`, is_admin: false });
    });
  });

  afterEach(() => jest.restoreAllMocks());

  it('keeps working after the person leaves the tab and comes back', async () => {
    await openAs('Ann');
    await returnToTab();
    expect(await isClientResponding()).toBe(true);
  });

  it('is removed on sign-out and ended on the server', async () => {
    await openAs('Ann');
    await clickSignOut();
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    await waitFor(() => expect(logoutCalls()).toHaveLength(1));
    expect(JSON.stringify(logoutCalls()[0])).toContain('token-Ann');
  });

  it('is removed on sign-out while offline', async () => {
    answerLogout = () => Promise.reject(new TypeError('Failed to fetch'));
    await openAs('Ann');
    await clickSignOut();
    await wait(50);
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it('is removed when a renewal finishes after an offline sign-out', async () => {
    let finishRenewal: (value: unknown) => void = () => {};
    answerRefresh = () => new Promise((resolve) => { finishRenewal = resolve; });
    answerLogout = () => Promise.reject(new TypeError('Failed to fetch'));
    await openAs('Ann');
    storeSession('Ann', 1);
    await returnToTab();
    await clickSignOut();
    finishRenewal(reply(sessionFor('Ann')));
    await wait(100);
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();
    expect(screen.queryByText('Ann')).not.toBeInTheDocument();
  });

  it("leaves the next person's session alone when a slow sign-out gives up", async () => {
    answerLogout = () => new Promise(() => {});
    await openAs('Ann');
    await clickSignOut();
    expect(localStorage.getItem(SESSION_KEY)).toBeNull();

    storeSession('Bob');
    await returnToTab();
    await screen.findAllByText('Bob');
    await wait(5200);
    expect(localStorage.getItem(SESSION_KEY)).toContain('token-Bob');
  }, 15000);
});
