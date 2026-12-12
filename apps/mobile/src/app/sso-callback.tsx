import { Redirect } from 'expo-router';

/** Safety net for the sign-in return link (see +native-intent): never a dead end, always home. */
export default function SsoCallback() {
  return <Redirect href="/" />;
}
