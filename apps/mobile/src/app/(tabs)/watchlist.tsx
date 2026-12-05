import { ComingSoon } from '../../components/ComingSoon';

export default function WatchlistScreen() {
  return (
    <ComingSoon
      icon="heart-outline"
      title="Watchlist"
      body="Save a card or a search and set your target price. We check eBay for you around the clock."
      bullets={['Watch a card in any grade, e.g. Charizard PSA 9+', 'Target price in forints or euros', 'Price history of every listing']}
    />
  );
}
