/**
 * Links the system opens the app with. A share from another app arrives (on iOS) as `tcgradar://dataUrl=…`,
 * which is no screen: start at home, and the share handler in _layout opens the price check.
 */
export function redirectSystemPath({ path }: { path: string; initial: boolean }) {
  try {
    return path.includes('dataUrl=') ? '/' : path;
  } catch {
    return '/';
  }
}
