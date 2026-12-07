import { tr } from '../i18n';
import { useQueryClient } from '@tanstack/react-query';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import * as Notifications from 'expo-notifications';
import { useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { Platform } from 'react-native';
import { useApi } from './api';
import { useAppAuth } from './auth';

// Show alerts as banners while the app is open, too
Notifications.setNotificationHandler({
  handleNotification: async () => ({ shouldShowBanner: true, shouldShowList: true, shouldPlaySound: true, shouldSetBadge: false }),
});

/**
 * Once signed in: ask for permission, register this device's Expo push token with the API,
 * refresh alert lists when a push arrives and open the alert's card when one is tapped.
 * Fails quietly where push is not available (web, emulators, builds without push credentials).
 */
export function usePushNotifications() {
  const { isSignedIn, enabled } = useAppAuth();
  const api = useApi();
  const qc = useQueryClient();
  const router = useRouter();
  const registered = useRef(false);
  const handled = useRef<string | null>(null);

  useEffect(() => {
    if (Platform.OS === 'web' || (enabled && !isSignedIn) || registered.current) return;
    registered.current = true;
    (async () => {
      if (Platform.OS === 'android') {
        await Notifications.setNotificationChannelAsync('deals', {
          name: tr('push.channel'),
          importance: Notifications.AndroidImportance.HIGH,
          vibrationPattern: [0, 200, 120, 200],
          lightColor: '#E2A541',
        });
      }
      if (!Device.isDevice) return;
      let { status } = await Notifications.getPermissionsAsync();
      if (status !== 'granted') status = (await Notifications.requestPermissionsAsync()).status;
      if (status !== 'granted') return;
      const projectId = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
      if (!projectId) return;
      const { data: token } = await Notifications.getExpoPushTokenAsync({ projectId });
      await api('/v1/push-tokens', { method: 'POST', body: JSON.stringify({ token, platform: Platform.OS, deviceLabel: Device.modelName ?? undefined }) });
    })().catch((e) => {
      registered.current = false;
      console.warn('push registration failed', e instanceof Error ? e.message : e);
    });
  }, [isSignedIn, enabled]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (Platform.OS === 'web') return;
    const received = Notifications.addNotificationReceivedListener(() => {
      void qc.invalidateQueries({ queryKey: ['alerts'] });
      void qc.invalidateQueries({ queryKey: ['hot-deals'] });
    });
    // a tapped alert opens its card (the deal list is there); alerts without a card open the Alerts tab
    const open = (r: Notifications.NotificationResponse | null) => {
      if (!r) return;
      void qc.invalidateQueries({ queryKey: ['alerts'] });
      const cardId = (r.notification.request.content.data as { cardId?: unknown } | undefined)?.cardId;
      if (typeof cardId === 'string' && cardId) router.push({ pathname: '/card/[id]', params: { id: cardId } });
      else router.navigate('/alerts');
    };
    const tapped = Notifications.addNotificationResponseReceivedListener(open);
    // the app was closed and started by tapping a push
    void Notifications.getLastNotificationResponseAsync().then((r) => {
      if (r && r.notification.request.identifier !== handled.current) { handled.current = r.notification.request.identifier; open(r); }
    });
    return () => { received.remove(); tapped.remove(); };
  }, [qc, router]);
}
