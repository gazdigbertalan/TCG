import { Waitlist } from './waitlist';

export default function Home() {
  return (
    <main>
      <nav><span className="logo">Holo Hunter</span><a href="#join" style={{ color: 'inherit' }}>Join the beta</a></nav>
      <Waitlist />
      <footer>
        Prices are estimates based on third-party data, not financial advice. Not affiliated with Nintendo, The Pokémon Company, eBay, PSA or Cardmarket.
      </footer>
    </main>
  );
}
