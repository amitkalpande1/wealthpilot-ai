import type { Metadata } from 'next';
import './globals.css';
import { Providers } from './providers';

export const metadata: Metadata = {
  title: 'WealthPilot AI',
  description: 'Your personal financial operating system',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body className="app-ambient">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
