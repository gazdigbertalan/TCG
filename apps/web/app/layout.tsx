import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Holo Hunter: find underpriced graded Pokémon cards',
  description: 'Live eBay listings vs. market prices, landed cost to your door in EUR or HUF, and instant push alerts.',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
