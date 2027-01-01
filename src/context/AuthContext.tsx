import React, { createContext, useState, useEffect, useContext, useRef } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase } from '../supabase';
import { FamilyMember } from '../types';
import { logger } from '../utils/logger';

type AuthContextType = {
  session: Session | null;
  user: User | null;
  familyMember: FamilyMember | null;
  isAdmin: boolean;
  isLoading: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithMagicLink: (email: string) => Promise<void>;
  signOut: () => Promise<void>;
};

// PostgREST's code for "no row matched"
const NO_ROWS = 'PGRST116';

// Where sign-in comes back to. The final slash matters: Supabase's allowed list
// has entries like "http://localhost:3000/**", which don't match without it, and
// an address that doesn't match sends people to the live site instead.
const RETURN_ADDRESS = `${window.location.origin}/`;

// Supabase keeps the session in localStorage as "sb-<project>-auth-token"
// (older versions used names containing "supabase"). Anyone who reloads the
// page while it is there is signed in as that person.
const clearStoredSession = () => {
  Object.keys(localStorage)
    .filter((key) => /^sb-.+-auth-token/.test(key) || key.includes('supabase'))
    .forEach((key) => localStorage.removeItem(key));
};

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [familyMember, setFamilyMember] = useState<FamilyMember | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // The latest signed-in user, readable from requests that are still running
  const userIdRef = useRef<string | null>(null);
  // Who is in the middle of signing out. A token refresh that was under way can
  // still report them as signed in.
  const signingOutRef = useRef<string | null>(null);

  // The family member always belongs to the current user: it is cleared, and
  // loading starts again, when a different person signs in. Supabase also
  // reports the same person again (token refreshes, returning to the tab),
  // which must leave it alone.
  const applySession = (nextSession: Session | null) => {
    const nextUserId = nextSession?.user?.id ?? null;
    if (nextUserId !== userIdRef.current) {
      userIdRef.current = nextUserId;
      setFamilyMember(null);
      setIsLoading(!!nextUserId);
    }
    setSession(nextSession);
    setUser(nextSession?.user ?? null);
  };

  // Safety timeout - if loading takes more than 10 seconds, stop loading to prevent infinite hang
  useEffect(() => {
    const timeout = setTimeout(() => {
      if (isLoading) {
        logger.error('Auth loading timeout - forcing loading to complete');
        setIsLoading(false);
      }
    }, 10000);
    return () => clearTimeout(timeout);
  }, [isLoading]);

  useEffect(() => {
    // Get initial session
    supabase.auth.getSession().then(({ data: { session }, error }) => {
      if (error) {
        logger.error('Error getting session:', error);
        applySession(null);
        setIsLoading(false);
        return;
      }

      logger.debug('Initial session check:', session ? 'Session found' : 'No session');
      applySession(session);
      if (session?.user) {
        fetchFamilyMember(session.user.id);
      } else {
        setIsLoading(false);
      }
    }).catch((err) => {
      logger.error('Exception getting session:', err);
      applySession(null);
      setIsLoading(false);
    });

    // Listen for auth changes. Supabase holds a lock until this callback
    // finishes, and every other Supabase call waits for that lock. Waiting for
    // one in here would freeze the whole site, so the lookup runs afterwards.
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      (event, session) => {
        logger.debug('Auth state change event:', event, 'Has session:', !!session);
        const nextUser = event === 'SIGNED_OUT' ? null : session?.user;
        if (nextUser && nextUser.id === signingOutRef.current) return;
        applySession(nextUser ? session : null);

        if (!nextUser) {
          setIsLoading(false);
          return;
        }

        setTimeout(() => {
          if (userIdRef.current !== nextUser.id) return;
          if (event === 'SIGNED_IN') {
            fetchOrCreateFamilyMember(nextUser.id, nextUser);
          } else {
            fetchFamilyMember(nextUser.id);
          }
        }, 0);
      }
    );

    return () => {
      subscription.unsubscribe();
    };
  }, []);

  // In both lookups below, answers about someone who is no longer signed in are
  // ignored, and a lookup that fails (say, offline) keeps the member already
  // loaded, so that it doesn't throw them off the page they are on.
  const fetchFamilyMember = async (userId: string) => {
    try {
      logger.debug('Fetching family member for user:', userId);
      const { data, error } = await supabase
        .from('family_members')
        .select('*')
        .eq('user_id', userId)
        .single();
      
      if (userIdRef.current !== userId) return;
      if (error) {
        logger.error('Error fetching family member:', error);
        if (error.code === NO_ROWS) setFamilyMember(null);
      } else {
        logger.debug('Family member found:', data);
        setFamilyMember(data);
      }
    } catch (error) {
      logger.error('Error fetching family member:', error);
    } finally {
      if (userIdRef.current === userId) setIsLoading(false);
    }
  };

  const fetchOrCreateFamilyMember = async (userId: string, userDetails: User) => {
    try {
      logger.debug('Checking if family member exists for user:', userId);
      
      // First try to fetch existing family member by user_id
      const { data: existingMember, error: fetchError } = await supabase
        .from('family_members')
        .select('*')
        .eq('user_id', userId)
        .single();
      
      if (userIdRef.current !== userId) return;
      if (!fetchError && existingMember) {
        logger.debug('Existing family member found with user_id:', existingMember);
        setFamilyMember(existingMember);
        setIsLoading(false);
        return;
      }
      
      // No user_id match - check if there's a family member with this email
      const userEmail = userDetails.email;
      if (!userEmail) {
        logger.error('No email found for Google user');
        setFamilyMember(null);
        setIsLoading(false);
        return;
      }
      
      logger.debug('Checking for family member with email:', userEmail);
      const { data: memberByEmail, error: emailError } = await supabase
        .from('family_members')
        .select('*')
        .eq('email', userEmail)
        .maybeSingle();
      
      if (userIdRef.current !== userId) return;
      if (emailError) {
        logger.error('Error looking up family member by email:', emailError);
        setIsLoading(false);
        return;
      }
      
      if (memberByEmail) {
        // Found a family member with matching email - link them!
        logger.debug('Found family member with matching email, linking accounts:', memberByEmail);
        
        const { data: updatedMember, error: updateError } = await supabase
          .from('family_members')
          .update({ user_id: userId })
          .eq('id', memberByEmail.id)
          .select()
          .single();
        
        if (userIdRef.current !== userId) return;
        if (updateError) {
          logger.error('Error linking family member to user:', updateError);
        } else {
          logger.debug('Successfully linked family member to user:', updatedMember);
          setFamilyMember(updatedMember);
        }
      } else {
        // No matching email found - unauthorized access
        logger.error('No family member found with email:', userEmail);
        logger.error('This Google account is not authorized to access this application');
        setFamilyMember(null);
        // Optionally sign the user out since they're not authorized
        await supabase.auth.signOut();
      }
    } catch (error) {
      logger.error('Error in fetchOrCreateFamilyMember:', error);
    } finally {
      if (userIdRef.current === userId) setIsLoading(false);
    }
  };

  const signInWithGoogle = async () => {
    try {
      const { error } = await supabase.auth.signInWithOAuth({
        provider: 'google',
        options: {
          redirectTo: RETURN_ADDRESS,
        },
      });
      if (error) throw error;
    } catch (error) {
      logger.error('Error signing in with Google:', error);
      throw error;
    }
  };

  const signInWithMagicLink = async (email: string) => {
    try {
      const { error } = await supabase.auth.signInWithOtp({
        email,
        options: {
          emailRedirectTo: RETURN_ADDRESS,
        },
      });
      if (error) throw error;
    } catch (error) {
      logger.error('Error signing in with magic link:', error);
      throw error;
    }
  };

  const signOut = async () => {
    logger.debug('Signing out...');
    const accessToken = session?.access_token;

    // Sign out in this browser FIRST, so that it holds even if the network
    // calls below hang or fail
    signingOutRef.current = userIdRef.current;
    applySession(null);
    clearStoredSession();

    try {
      const timeoutPromise = new Promise<never>((_, reject) =>
        setTimeout(() => reject(new Error('Sign out timeout')), 5000)
      );
      const [, serverResult] = await Promise.race([
        Promise.all([
          // Tells this site's other open tabs
          supabase.auth.signOut(),
          // The stored session is gone, so end it on the server by its token
          accessToken ? supabase.auth.admin.signOut(accessToken) : null,
        ]),
        timeoutPromise,
      ]);
      if (serverResult?.error) throw serverResult.error;
      logger.debug('Sign out complete');
    } catch (error) {
      // Log but don't throw - user is already signed out locally
      logger.error('Supabase signOut error (user signed out locally):', error);
    } finally {
      signingOutRef.current = null;
      // A token refresh that was under way may have stored the session again.
      // Someone else may also have signed in by now: leave theirs alone.
      if (userIdRef.current === null) clearStoredSession();
    }
  };

  const isAdmin = !!familyMember?.is_admin;

  const value = {
    session,
    user,
    familyMember,
    isAdmin,
    isLoading,
    signInWithGoogle,
    signInWithMagicLink,
    signOut,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export const useAuth = (): AuthContextType => {
  const context = useContext(AuthContext);
  if (context === undefined) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
};

export default AuthContext; 