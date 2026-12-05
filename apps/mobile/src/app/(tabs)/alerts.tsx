import { ComingSoon } from '../../components/ComingSoon';

export default function AlertsScreen() {
  return (
    <ComingSoon
      icon="notifications-outline"
      title="Alerts"
      body="Price drops and underpriced listings on your watchlist will land here and as push notifications."
      bullets={['Instant push when a deal appears', 'Delivered cost to Hungary in every alert', 'Quiet hours, daily digest option']}
    />
  );
}
