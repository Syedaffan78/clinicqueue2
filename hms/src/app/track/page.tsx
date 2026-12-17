'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, Building2, Clock, MapPin, Search } from 'lucide-react';
import { AnimatedIcon } from '@/components/ui/animated-icon';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';

interface PublicClinic {
  slug: string;
  name: string;
  tagline: string;
  address: string;
  logoUrl: string;
  opdHours: string;
}

export default function SelectHospitalTrackPage() {
  const [q, setQ] = useState('');

  const { data, isLoading } = useQuery<{ clinics: PublicClinic[] }>({
    queryKey: ['public-clinics', q],
    queryFn: async () => {
      const res = await fetch(`/api/public/clinics?q=${encodeURIComponent(q)}`);
      if (!res.ok) throw new Error('Failed to load hospitals');
      return res.json();
    },
  });

  const clinics = data?.clinics ?? [];

  return (
    <div className="min-h-screen bg-[var(--color-paper-warmth)] text-[var(--color-charcoal)]">
      {/* Apple-style Minimal Header */}
      <header className="sticky top-0 z-40 h-16 border-b border-black/[0.06] bg-[var(--color-pure-white)]/85 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[960px] items-center justify-between gap-3 px-4 sm:px-8">
          <Link
            href="/"
            className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.015em] text-[var(--color-ink-black)]"
          >
            <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--color-notion-blue)] text-[12px] font-bold text-white">
              QF
            </span>
            QueueFlow
          </Link>
          <Link href="/login" className={buttonVariants({ size: 'sm' })}>
            Staff Sign in
          </Link>
        </div>
      </header>

      <main className="mx-auto max-w-[960px] space-y-6 px-4 py-10 sm:px-8">
        <div className="animate-reveal-mask space-y-2 text-center">
          <h1 className="text-[32px] font-semibold tracking-[-0.025em] text-[var(--color-ink-black)] sm:text-[40px]">
            Select Your Hospital
          </h1>
          <p className="text-[15px] text-[var(--color-graphite)]">
            Choose a hospital to view its live OPD queue or book a token.
          </p>
        </div>

        <div className="mx-auto max-w-md">
          <div className="relative">
            <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[var(--color-stone)]" />
            <Input
              className="h-11 bg-[var(--color-pure-white)] pl-10"
              placeholder="Search hospital name or city…"
              value={q}
              onChange={(e) => setQ(e.target.value)}
            />
          </div>
        </div>

        {isLoading ? (
          <div className="grid gap-4 sm:grid-cols-2">
            {Array.from({ length: 4 }).map((_, i) => (
              <Skeleton key={i} className="h-36 rounded-[14px]" />
            ))}
          </div>
        ) : clinics.length === 0 ? (
          <EmptyState
            icon={Building2}
            mood={q ? 'search' : 'calm'}
            title={q ? 'No matching hospitals' : 'No active hospitals found'}
            description={
              q
                ? `No hospital matched "${q}". Try another name or clear your search.`
                : 'Hospitals added by Super Admin will appear here automatically.'
            }
          />
        ) : (
          <div className="grid gap-4 sm:grid-cols-2">
            {clinics.map((c) => (
              <Card
                key={c.slug}
                surface="white"
                className="animate-reveal-mask flex flex-col justify-between p-5 transition-colors hover:border-black/[0.18]"
              >
                <div className="flex items-start gap-3.5">
                  {c.logoUrl ? (
                    <img
                      src={c.logoUrl}
                      alt={c.name}
                      className="h-11 w-11 shrink-0 rounded-xl border border-black/[0.08] bg-white object-contain p-1"
                    />
                  ) : (
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-[var(--color-sky-tint)] text-[14px] font-bold text-[var(--color-notion-blue)]">
                      {c.name.slice(0, 2).toUpperCase()}
                    </span>
                  )}
                  <div className="min-w-0">
                    <h2 className="truncate text-[17px] font-semibold text-[var(--color-ink-black)]">
                      {c.name}
                    </h2>
                    {c.address && (
                      <p className="mt-0.5 flex items-center gap-1 truncate text-[12px] text-[var(--color-stone)]">
                        <MapPin className="h-3 w-3 shrink-0" />
                        {c.address}
                      </p>
                    )}
                    <p className="mt-0.5 flex items-center gap-1 truncate text-[12px] text-[var(--color-stone)]">
                      <Clock className="h-3 w-3 shrink-0" />
                      {c.opdHours}
                    </p>
                  </div>
                </div>

                <div className="mt-5 flex items-center gap-2.5">
                  <Link
                    href={`/track/${c.slug}`}
                    className={buttonVariants({ size: 'sm', className: 'flex-1' })}
                  >
                    Live Queue
                    <AnimatedIcon icon={ArrowRight} motion="hover-nudge" className="h-3.5 w-3.5" />
                  </Link>
                  <Link
                    href={`/book/${c.slug}`}
                    className={buttonVariants({ variant: 'subtle', size: 'sm', className: 'flex-1' })}
                  >
                    Book Token
                  </Link>
                </div>
              </Card>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
