'use client';
import { useState } from 'react';

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000';
type Plan = 'free' | 'pro' | 'dealer';

const PLANS: { id: Plan; name: string; price: string; note?: string; features: string[] }[] = [
  { id: 'free', name: 'Free', price: '€0', features: ['Card search & market prices', '3 watched cards', 'Daily alert digest'] },
  { id: 'pro', name: 'Pro', price: '€7', note: 'Early bird €4/mo for life', features: ['30 watched cards or searches', 'Checks every 15 minutes', 'Instant push alerts', 'Landed cost in EUR/HUF (shipping, VAT, customs)', 'Full price history'] },
  { id: 'dealer', name: 'Dealer', price: '€19', features: ['200+ watches, checks every 5 min', 'Live underpriced-deals feed', 'Profit calculator incl. fees', 'CSV export'] },
];

export function Waitlist() {
  const [email, setEmail] = useState('');
  const [plan, setPlan] = useState<Plan | undefined>();
  const [state, setState] = useState<'idle' | 'sending' | 'ok' | 'error'>('idle');

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setState('sending');
    try {
      const res = await fetch(`${API_URL}/v1/waitlist`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ email, planInterest: plan, source: new URLSearchParams(location.search).get('ref') ?? 'landing' }),
      });
      setState(res.ok ? 'ok' : 'error');
    } catch {
      setState('error');
    }
  }

  const form = (
    <form className="wl" onSubmit={submit} id="join">
      <input type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} aria-label="Email" />
      <button type="submit" disabled={state === 'sending'}>{state === 'sending' ? 'Joining…' : 'Join the beta'}</button>
    </form>
  );

  return (
    <>
      <section className="hero">
        <span className="badge">iOS & Android · beta soon</span>
        <h1>Find underpriced graded Pokémon cards before anyone else.</h1>
        <p className="lead">Holo Hunter watches eBay around the clock, compares every listing with real market prices, adds shipping, VAT and customs to your door, and pings your phone when there&apos;s a deal.</p>
        {form}
        {state === 'ok' && <p className="ok">You&apos;re on the list. We&apos;ll email you when the beta opens.</p>}
        {state === 'error' && <p className="err">Something went wrong. Please try again.</p>}
      </section>

      <div className="grid">
        <div className="card"><h3>PSA / BGS / CGC filters</h3><p>Search &quot;Charizard 4/102, PSA 8+&quot; across eBay US, UK and DE in one go.</p></div>
        <div className="card"><h3>Underpriced or overpriced?</h3><p>Every listing is compared with Cardmarket, TCGplayer and graded sales data, with the difference shown in € and %.</p></div>
        <div className="card"><h3>True landed cost</h3><p>That &quot;cheap&quot; US listing plus shipping, 27% import VAT and fees, shown in EUR or HUF before you buy.</p></div>
        <div className="card"><h3>Instant push alerts</h3><p>Set a target price or let us flag underpriced listings. Your phone buzzes within minutes.</p></div>
      </div>

      <section className="plans">
        <h2>Pricing</h2>
        <p className="lead" style={{ fontSize: 16 }}>Pick the plan you&apos;d use. It helps us build the right thing.</p>
        <div className="grid">
          {PLANS.map((p) => (
            <div key={p.id} className={`card ${plan === p.id ? 'selected' : ''}`}>
              <strong>{p.name}</strong>
              <div className="price">{p.price}<small>/month</small></div>
              {p.note && <span className="badge">{p.note}</span>}
              <ul>{p.features.map((f) => <li key={f}>{f}</li>)}</ul>
              <button className={plan === p.id ? '' : 'ghost'} onClick={() => { setPlan(p.id); document.getElementById('join')?.scrollIntoView({ behavior: 'smooth' }); }}>
                {plan === p.id ? 'Selected' : `I'd use ${p.name}`}
              </button>
            </div>
          ))}
        </div>
      </section>
    </>
  );
}
