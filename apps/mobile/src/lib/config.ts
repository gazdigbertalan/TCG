export const API_URL = (process.env.EXPO_PUBLIC_API_URL ?? 'http://localhost:4000').replace(/\/$/, '');
export const CLERK_PUBLISHABLE_KEY = process.env.EXPO_PUBLIC_CLERK_PUBLISHABLE_KEY ?? '';
/** Without a Clerk key the app runs in dev mode: no sign-in screen, anonymous API calls. */
export const AUTH_ENABLED = CLERK_PUBLISHABLE_KEY.length > 0;
