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

const AuthContext = createContext<AuthContextType | undefined>(undefined);

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [familyMember, setFamilyMember] = useState<FamilyMember | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  // The latest signed-in user, readable from requests that are still running
  const userIdRef = useRef<string | null>(null);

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

    // Listen for auth changes
    const { data: { subscription } } = supabase.auth.onAuthStateChange(
      async (event, session) => {
        logger.debug('Auth state change event:', event, 'Has session:', !!session);
        applySession(event === 'SIGNED_OUT' ? null : session);
        
        if (event === 'SIGNED_OUT') {
          logger.debug('User signed out, clearing all state');
          setIsLoading(false);
          return;
        }
        
        if (session?.user) {
          // This could be a new sign-in or a session refresh
          if (event === 'SIGNED_IN') {
            logger.debug('User signed in, checking/creating family member record');
            await fetchOrCreateFamilyMember(session.user.id, session.user);
          } else if (event === 'TOKEN_REFRESHED') {
            logger.debug('Token refreshed, fetching family member');
            await fetchFamilyMember(session.user.id);
          } else {
            await fetchFamilyMember(session.user.id);
          }
        } else {
          setIsLoading(false);
        }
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
          redirectTo: window.location.origin,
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
          emailRedirectTo: window.location.origin,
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
    
    // Clear local state FIRST - this ensures user is "logged out" locally
    // even if the Supabase call hangs or fails
    logger.debug('Clearing auth state...');
    applySession(null);
    
    // Clear localStorage immediately
    const keys = Object.keys(localStorage);
    keys.forEach(key => {
      if (key.includes('supabase')) {
        logger.debug('Clearing localStorage key:', key);
        localStorage.removeItem(key);
      }
    });
    
    // Try to sign out from Supabase with a timeout
    // If this fails or hangs, user is still signed out locally
    try {
      const timeoutPromise = new Promise((_, reject) => 
        setTimeout(() => reject(new Error('Sign out timeout')), 5000)
      );
      
      await Promise.race([
        supabase.auth.signOut(),
        timeoutPromise
      ]);
      
      logger.debug('Sign out complete');
    } catch (error) {
      // Log but don't throw - user is already signed out locally
      logger.error('Supabase signOut error (user signed out locally):', error);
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