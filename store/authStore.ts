import { create } from 'zustand';
import { supabase } from '@/lib/supabase';
import { Profile, AuthState } from '@/types';
import { registerAndSavePushToken, removePushToken } from '@/services/pushNotificationService';
import * as Linking from 'expo-linking';

const EMAIL_CONFIRMATION_CALLBACK_PATH = 'auth/callback';
type EmailConfirmationPayload = {
  code?: string;
  tokenHash?: string;
  type?: string;
  accessToken?: string;
  refreshToken?: string;
};

function getConfirmationErrorMessage(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error ?? '');
  const normalizedMessage = message.toLowerCase();

  if (normalizedMessage.includes('expired') || normalizedMessage.includes('otp_expired')) {
    return 'This confirmation link has expired. Please request a new confirmation email.';
  }

  if (normalizedMessage.includes('invalid') || normalizedMessage.includes('code verifier')) {
    return 'This confirmation link is invalid or has already been used. Please request a new confirmation email.';
  }

  if (normalizedMessage.includes('network') || normalizedMessage.includes('fetch')) {
    return 'We could not connect to confirm your email. Check your connection and try the link again.';
  }

  return 'We could not confirm your email. Please request a new confirmation email and try again.';
}

interface AuthStore extends AuthState {
  signIn: (email: string, password: string) => Promise<{
    error: string | null;
    errorMessage?: string;
  }>;

  signUp: (
    email: string,
    password: string,
    fullName: string,
    phone?: string
  ) => Promise<{
    error: string | null;
    requiresEmailConfirmation: boolean;
    errorMessage?: string;
  }>;
  completeEmailConfirmation: (payload: EmailConfirmationPayload) => Promise<{ error: string | null }>;
  signOut: () => Promise<void>;
  resetPassword: (email: string) => Promise<{ error: string | null }>;
  updatePassword: (currentPassword: string, newPassword: string) => Promise<{ error: string | null }>;
  fetchProfile: () => Promise<void>;
  setLoading: (loading: boolean) => void;
  canAccessDashboard: boolean;
}

export const useAuthStore = create<AuthStore>((set, get) => ({
  user: null,
  isAuthenticated: false,
  isAdmin: false,
  canAccessDashboard: false,
  isLoading: true,

  setLoading: (loading: boolean) => set({ isLoading: loading }),

  fetchProfile: async () => {
    try {
      const { data: { session } } = await supabase.auth.getSession();

      if (!session?.user) {
        set({ user: null, isAuthenticated: false, isAdmin: false, canAccessDashboard: false, isLoading: false });
        return;
      }

      const { data: profile, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', session.user.id)
        .maybeSingle();

      if (error) {
        //console.error('Error fetching profile:', error);

        if (error.code === 'PGRST303') {
          await supabase.auth.signOut();
        }

        set({
          user: null,
          isAuthenticated: false,
          isAdmin: false,
          canAccessDashboard: false,
          isLoading: false
        });
        return;
      }

      if (profile) {
        set({
          user: profile as Profile,
          isAuthenticated: true,
          isAdmin: profile.role === 'admin',
          canAccessDashboard: ['admin', 'staff'].includes(profile.role),
          isLoading: false,
        });

      } else {
        set({ user: null, isAuthenticated: false, isAdmin: false, canAccessDashboard: false, isLoading: false });
      }
    } catch (error) {
      console.error('Error in fetchProfile:', error);
      set({ user: null, isAuthenticated: false, isAdmin: false, canAccessDashboard: false, isLoading: false });
    }
  },

  signIn: async (email: string, password: string) => {
    try {
      set({ isLoading: true });
      const { error } = await supabase.auth.signInWithPassword({
        email,
        password,
      });

      if (error) {
        set({ isLoading: false });
        return { error: error.message };
      }

      await get().fetchProfile();
      return { error: null };
    } catch (error) {
      set({ isLoading: false });
      return { error: 'An unexpected error occurred', errorMessage: error instanceof Error ? error.message : String(error ?? '') };
    }
  },

  signUp: async (email: string, password: string, fullName: string, phone?: string) => {
    try {
      set({ isLoading: true });
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          // This must match the staging Supabase Auth redirect allow-list.
          emailRedirectTo: Linking.createURL(EMAIL_CONFIRMATION_CALLBACK_PATH, { scheme: 'relovedgold' }),
          data: {
            full_name: fullName,
            phone_number: phone || null,
          },
        },
      });

      if (error) {
        set({ isLoading: false });
        return { error: error.message, requiresEmailConfirmation: false };
      }

      // With Confirm email enabled, Supabase returns a user but deliberately
      // does not return a session. Do not fetch a protected profile yet.
      if (!data.session) {
        set({ isLoading: false });
        return { error: null, requiresEmailConfirmation: true };
      }

      await get().fetchProfile();
      return { error: null, requiresEmailConfirmation: false };
    } catch (error) {
      set({ isLoading: false });
      return { error: 'An unexpected error occurred', requiresEmailConfirmation: false, errorMessage: error instanceof Error ? error.message : String(error ?? '') };
    }
  },

  completeEmailConfirmation: async ({ code, tokenHash, type, accessToken, refreshToken }: EmailConfirmationPayload) => {
    try {
      set({ isLoading: true });
      const verifyType =
        type === 'email' || type === 'signup' ? type : null;

      let result;

      if (code) {
        result = await supabase.auth.exchangeCodeForSession(code);
      } else if (tokenHash && verifyType) {
        result = await supabase.auth.verifyOtp({
          token_hash: tokenHash,
          type: verifyType,
        });
      } else if (accessToken && refreshToken) {
        result = await supabase.auth.setSession({
          access_token: accessToken,
          refresh_token: refreshToken,
        });
      } else {
        result = {
          data: { session: null },
          error: new Error('Missing or unsupported confirmation parameters'),
        };
      }
      const { data, error } = result;

      if (error || !data.session) {
        const { data: existingSession } = await supabase.auth.getSession();
        if (existingSession.session) {
          await get().fetchProfile();
          return { error: null };
        }
        set({ isLoading: false });
        return { error: getConfirmationErrorMessage(error) };
      }

      await get().fetchProfile();
      return { error: null };
    } catch (error) {
      set({ isLoading: false });
      return { error: getConfirmationErrorMessage(error) };
    }
  },

  signOut: async () => {
    try {
      const pushResult = await removePushToken();
      if (!pushResult.success) {
        console.warn('Unable to remove push token during sign-out:', pushResult.error);
      }
      await supabase.auth.signOut();
      set({ user: null, isAuthenticated: false, isAdmin: false, canAccessDashboard: false, isLoading: false });
    } catch (error) {
      console.error('Error signing out:', error);
    }

    set({
      user: null,
      isAuthenticated: false,
      isAdmin: false,
      canAccessDashboard: false,
      isLoading: false,
    });
  },

  resetPassword: async (email: string) => {
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(email);
      return { error: error?.message || null };
    } catch (error) {
      return { error: 'An unexpected error occurred', errorMessage: error instanceof Error ? error.message : String(error ?? '') };
    }
  },

  updatePassword: async (currentPassword: string, newPassword: string,) => {
    try {
      const { data: { user }, } = await supabase.auth.getUser();
      if (!user?.email) {
        return {
          error: 'Unable to verify your account.'
        }
      }
      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: user.email,
        password: currentPassword,
      });

      if (signInError) {
        return {
          error: signInError.message === 'Invalid login credentials'
            ? 'Current password is incorrect.'
            : signInError.message,
        };
      }

      const { error } = await supabase.auth.updateUser({
        password: newPassword,
      });

      if (error) {
        return {
          error: error.message,
        };
      }

      return {
        error: null,
      };
    } catch (err) {
      console.error('Update Password Error:', err);

      return {
        error: 'Unable to update password.',
      };
    }
  },

}));

// Subscribe to auth changes
supabase.auth.onAuthStateChange((event) => {
  if (event === 'SIGNED_IN') {
    // Defer push token registration outside the auth callback.
    setTimeout(() => {
      registerAndSavePushToken().catch((error) => {
        console.error('Push notification registration failed:', error);
      });
    }, 0);
  } else if (event === 'SIGNED_OUT') {
    useAuthStore.setState({
      user: null,
      isAuthenticated: false,
      isAdmin: false,
      canAccessDashboard: false,
      isLoading: false,
    });
  }
});