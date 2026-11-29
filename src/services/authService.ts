import type { AuthChangeEvent, Session, Subscription, User } from '@supabase/supabase-js';
import { getSupabaseClient, sanitizeSupabaseError } from '../lib/supabase';
import type { PublicSignupRole, ServiceResult } from './types';

const NOT_CONNECTED_ERROR = 'Supabase not connected yet';
const ALLOWED_PUBLIC_SIGNUP_ROLES: readonly PublicSignupRole[] = ['customer', 'business_owner'];

export interface SignUpResultData {
  user: User | null;
  session: Session | null;
}

export const authService = {
  async getSession(): Promise<ServiceResult<Session>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client.auth.getSession();
    return {
      data: data.session ?? null,
      error: error ? sanitizeSupabaseError(error.message) : null,
      connected: true,
    };
  },

  async getCurrentUser(): Promise<ServiceResult<User>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client.auth.getUser();
    return {
      data: data.user ?? null,
      error: error ? sanitizeSupabaseError(error.message) : null,
      connected: true,
    };
  },

  async signInWithEmail(email: string, password: string): Promise<ServiceResult<Session>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client.auth.signInWithPassword({
      email: email.trim(),
      password,
    });

    return {
      data: data.session ?? null,
      error: error ? sanitizeSupabaseError(error.message) : null,
      connected: true,
    };
  },

  async signUpWithEmail(
    email: string,
    password: string,
    metadata: { full_name: string; role: PublicSignupRole }
  ): Promise<ServiceResult<SignUpResultData>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    if (!ALLOWED_PUBLIC_SIGNUP_ROLES.includes(metadata.role)) {
      return {
        data: null,
        error: 'Invalid role selected. Public registration supports Customer or Business Owner only.',
        connected: true,
      };
    }

    const { data, error } = await client.auth.signUp({
      email: email.trim(),
      password,
      options: {
        data: {
          full_name: metadata.full_name.trim(),
          role: metadata.role,
        },
      },
    });

    return {
      data: error ? null : { user: data.user ?? null, session: data.session ?? null },
      error: error ? sanitizeSupabaseError(error.message) : null,
      connected: true,
    };
  },

  async setSessionFromTokens(
    accessToken: string,
    refreshToken: string
  ): Promise<ServiceResult<Session>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { data, error } = await client.auth.setSession({
      access_token: accessToken,
      refresh_token: refreshToken,
    });

    return {
      data: data.session ?? null,
      error: error ? sanitizeSupabaseError(error.message) : null,
      connected: true,
    };
  },

  async signOut(): Promise<ServiceResult<null>> {
    const client = getSupabaseClient();
    if (!client) {
      return { data: null, error: NOT_CONNECTED_ERROR, connected: false };
    }

    const { error } = await client.auth.signOut();
    return {
      data: null,
      error: error ? sanitizeSupabaseError(error.message) : null,
      connected: true,
    };
  },

  onAuthStateChange(
    callback: (event: AuthChangeEvent, session: Session | null) => void
  ): { subscription: Subscription | null; connected: boolean } {
    const client = getSupabaseClient();
    if (!client) {
      return { subscription: null, connected: false };
    }

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange(callback);

    return { subscription, connected: true };
  },
};
