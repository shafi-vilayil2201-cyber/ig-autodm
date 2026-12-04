import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Polichu',
  description: 'Send your link to everyone who comments on your Instagram posts.',
  robots: { index: false, follow: false },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
