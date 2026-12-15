import type { Metadata } from 'next';
import { Providers } from '@/components/providers';
import './globals.css';

export const metadata: Metadata = {
  title: 'QueueFlow HMS · Multi-Tenant Hospital ERP',
  description: 'Minimal-clicks OPD Queue, EMR, e-Prescription & Billing SaaS',
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#ffffff] text-[#1d1d1f]">
        <Providers>{children}</Providers>
      </body>
    </html>
  );
}
