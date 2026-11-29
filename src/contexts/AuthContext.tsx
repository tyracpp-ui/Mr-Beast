import type { Session, User } from '@supabase/supabase-js';
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { isDemoIdentity, requestDemoSignIn, type DemoRoleKey } from '../lib/demo';
import { isSupabaseConfigured } from '../lib/supabase';
import {
  authService,
  profileService,
  type PublicSignupRole,
  type ServiceResult,
  type SignUpResultData,
  type UserProfile,
  type UserRole,
} from '../services';

export interface AuthContextValue {
  user: User | null;
  session: Session | null;
  profile: UserProfile | null;
  role: UserRole | null;
  isAuthenticated: boolean;
  isDemoSession: boolean;
  isLoading: boolean;
  isProfileLoading: boolean;
  isSupabaseReady: boolean;
  profileError: string | null;
  signIn: (email: string, password: string) => Promise<ServiceResult<Session>>;
  signInDemo: (params: {
    role: DemoRoleKey;
    adminPasscode?: string;
  }) => Promise<ServiceResult<Session> & { code?: string }>;
  signUp: (params: {
    email: string;
    password: string;
    fullName: string;
    role: PublicSignupRole;
  }) => Promise<ServiceResult<SignUpResultData>>;
  signOut: () => Promise<ServiceResult<null>>;
  refreshProfile: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

interface AuthProviderProps {
  children: ReactNode;
}

export function AuthProvider({ children }: AuthProviderProps) {
  const [session, setSession] = useState<Session | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loadedProfileUserId, setLoadedProfileUserId] = useState<string | null>(null);
  const [demoSessionUserId, setDemoSessionUserId] = useState<string | null>(null);
  const [isSessionLoading, setIsSessionLoading] = useState<boolean>(isSupabaseConfigured);
  const [isProfileLoading, setIsProfileLoading] = useState<boolean>(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const loadProfile = useCallback(async (userId: string) => {
    setIsProfileLoading(true);
    setProfileError(null);
    const result = await profileService.getProfileById(userId);
    if (result.error) {
      setProfile(null);
      setProfileError(result.error);
    } else {
      setProfile(result.data);
      setProfileError(null);
    }
    setLoadedProfileUserId(userId);
    setIsProfileLoading(false);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured) {
      setSession(null);
      setProfile(null);
      setLoadedProfileUserId(null);
      setDemoSessionUserId(null);
      setProfileError(null);
      setIsSessionLoading(false);
      setIsProfileLoading(false);
      return;
    }

    let isActive = true;

    const initializeAuth = async () => {
      const result = await authService.getSession();
      if (!isActive) return;
      setSession(result.data);
      setIsSessionLoading(false);
    };

    void initializeAuth();

    const { subscription } = authService.onAuthStateChange((_event, nextSession) => {
      if (!isActive) return;
      setSession(nextSession);
      if (!nextSession?.user?.id) {
        setDemoSessionUserId(null);
      }
      setIsSessionLoading(false);
    });

    return () => {
      isActive = false;
      subscription?.unsubscribe();
    };
  }, []);

  const userId = session?.user?.id ?? null;

  useEffect(() => {
    if (!isSupabaseConfigured || !userId) {
      setProfile(null);
      setLoadedProfileUserId(null);
      setProfileError(null);
      setIsProfileLoading(false);
      return;
    }

    void loadProfile(userId);
  }, [userId, loadProfile]);

  const signIn = useCallback(async (email: string, password: string) => {
    setDemoSessionUserId(null);
    return authService.signInWithEmail(email, password);
  }, []);

  const signInDemo = useCallback(
    async (params: {
      role: DemoRoleKey;
      adminPasscode?: string;
    }): Promise<ServiceResult<Session> & { code?: string }> => {
      const response = await requestDemoSignIn(params);
      if (!response.ok || !response.access_token || !response.refresh_token) {
        return {
          data: null,
          error: response.error || 'Demo sign-in is unavailable.',
          connected: isSupabaseConfigured,
          code: response.code,
        };
      }

      const sessionResult = await authService.setSessionFromTokens(
        response.access_token,
        response.refresh_token
      );
      if (!sessionResult.error && sessionResult.data) {
        setDemoSessionUserId(sessionResult.data.user.id);
        setSession(sessionResult.data);
      }
      return sessionResult;
    },
    []
  );

  const signUp = useCallback(
    async (params: {
      email: string;
      password: string;
      fullName: string;
      role: PublicSignupRole;
    }) => {
      setDemoSessionUserId(null);
      return authService.signUpWithEmail(params.email, params.password, {
        full_name: params.fullName,
        role: params.role,
      });
    },
    []
  );

  const signOut = useCallback(async () => {
    const result = await authService.signOut();
    if (!result.error) {
      setSession(null);
      setProfile(null);
      setLoadedProfileUserId(null);
      setDemoSessionUserId(null);
      setProfileError(null);
    }
    return result;
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!userId) return;
    await loadProfile(userId);
  }, [userId, loadProfile]);

  const isProfilePending = Boolean(userId) && loadedProfileUserId !== userId;
  const isDemoSession = useMemo(
    () =>
      Boolean(session?.user) &&
      (session?.user?.id === demoSessionUserId ||
        isDemoIdentity(session?.user ?? null, profile)),
    [session?.user, demoSessionUserId, profile]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      user: session?.user ?? null,
      session,
      profile,
      role: profile?.role ?? null,
      isAuthenticated: Boolean(session?.user),
      isDemoSession,
      isLoading: isSessionLoading || isProfileLoading || isProfilePending,
      isProfileLoading: isProfileLoading || isProfilePending,
      isSupabaseReady: isSupabaseConfigured,
      profileError,
      signIn,
      signInDemo,
      signUp,
      signOut,
      refreshProfile,
    }),
    [
      session,
      profile,
      isDemoSession,
      isSessionLoading,
      isProfileLoading,
      isProfilePending,
      profileError,
      signIn,
      signInDemo,
      signUp,
      signOut,
      refreshProfile,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
