import React from 'react';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { AuthProvider, useAuth } from '../context/AuthContext';
import { supabase } from '../supabase';

jest.mock('../supabase', () => ({
  supabase: {
    auth: {
      getSession: async () => ({ data: { session: null }, error: null }),
      onAuthStateChange: () => ({ data: { subscription: { unsubscribe: () => {} } } }),
      signInWithOAuth: jest.fn(),
      signInWithOtp: jest.fn(),
    },
  },
}));

const Buttons = () => {
  const { signInWithGoogle, signInWithMagicLink } = useAuth();
  return (
    <>
      <button onClick={signInWithGoogle}>Google</button>
      <button onClick={() => signInWithMagicLink('ann@example.com')}>Email</button>
    </>
  );
};

// Supabase's allowed list has entries like "http://localhost:3000/**". Without
// the final slash the address doesn't match, and people land on the live site.
it('asks to return to this site with a final slash', async () => {
  (supabase.auth.signInWithOAuth as jest.Mock).mockResolvedValue({ error: null });
  (supabase.auth.signInWithOtp as jest.Mock).mockResolvedValue({ error: null });
  render(
    <AuthProvider>
      <Buttons />
    </AuthProvider>
  );

  fireEvent.click(screen.getByText('Google'));
  fireEvent.click(screen.getByText('Email'));

  const home = `${window.location.origin}/`;
  await waitFor(() =>
    expect(supabase.auth.signInWithOAuth).toHaveBeenCalledWith({
      provider: 'google',
      options: { redirectTo: home },
    })
  );
  expect(supabase.auth.signInWithOtp).toHaveBeenCalledWith({
    email: 'ann@example.com',
    options: { emailRedirectTo: home },
  });
});
