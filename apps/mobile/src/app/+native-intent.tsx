/**
 * Links the system opens the app with.
 * - A share from another app arrives (on iOS) as `tcgradar://dataUrl=…`, which is no screen: start at home, and the
 *   share handler in _layout opens the price check.
 * - Signing in with Google / Apple returns through `tcgradar:///sso-callback?created_session_id=…`. The sign-in
 *   screen finishes the session itself; the router must not try to open it as a screen (that showed "Unmatched
 *   Route"), so it goes home.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    if (path.includes('dataUrl=') || path.includes('sso-callback')) return '/';
    return path;
  } catch {
    return '/';
  }
}
