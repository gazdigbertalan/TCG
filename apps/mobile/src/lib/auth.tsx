import { ClerkProvider, useAuth as useClerkAuth, useClerk } from '@clerk/expo';
import { tokenCache } from '@clerk/expo/token-cache';
import { createContext, useContext, type PropsWithChildren } from 'react';
import { AUTH_ENABLED, CLERK_PUBLISHABLE_KEY } from './config';

export interface AppAuth {
  enabled: boolean;
  isLoaded: boolean;
  isSignedIn: boolean;
  getToken: () => Promise<string | null>;
  signOut: () => Promise<void>;
  /** deletes the sign-in account (Clerk) and signs out */
  deleteSignIn: () => Promise<void>;
}

const DevAuth: AppAuth = {
  enabled: false,
  isLoaded: true,
  isSignedIn: true,
  getToken: async () => null,
  signOut: async () => {},
  deleteSignIn: async () => {},
};

const AuthContext = createContext<AppAuth>(DevAuth);

function ClerkBridge({ children }: PropsWithChildren) {
  const { isLoaded, isSignedIn, getToken } = useClerkAuth();
  const clerk = useClerk();
  const value: AppAuth = {
    enabled: true,
    isLoaded,
    isSignedIn: !!isSignedIn,
    getToken: () => getToken(),
    signOut: () => clerk.signOut(),
    deleteSignIn: async () => { await clerk.user?.delete(); await clerk.signOut().catch(() => {}); },
  };
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

/** Wraps the app in Clerk when a publishable key is configured, otherwise in a dev-mode stub. */
export function AuthProvider({ children }: PropsWithChildren) {
  if (!AUTH_ENABLED) return <AuthContext.Provider value={DevAuth}>{children}</AuthContext.Provider>;
  return (
    <ClerkProvider publishableKey={CLERK_PUBLISHABLE_KEY} tokenCache={tokenCache}>
      <ClerkBridge>{children}</ClerkBridge>
    </ClerkProvider>
  );
}

export const useAppAuth = () => useContext(AuthContext);
