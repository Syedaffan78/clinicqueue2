'use client';

import { useParams, useSearchParams } from 'next/navigation';
import { useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { Activity, Clock } from 'lucide-react';
import { AnimatedIcon } from '@/components/ui/animated-icon';
import { Badge } from '@/components/ui/badge';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { padToken } from '@/lib/domain';

interface PublicQueueData {
  clinic: { slug: string; name: string; phone: string; opdHours: string; logoUrl?: string; brandColor?: string };
  doctors: Array<{ id: string; name: string; specialty: string; doctorState: string }>;
  activeDoctor: { id: string; name: string; specialty: string; doctorState: string } | null;
  dateKey: string;
  servingToken: number | null;
  waitingCount: number;
  seenToday: number;
  avgWaitMin: number;
  tokens: Array<{ t: number; s: string }>;
}

export default function PublicTrackPage() {
  const { slug } = useParams<{ slug: string }>();
  const search = useSearchParams();
  const myToken = Number(search.get('token') || search.get('t') || 0);
  const dt = search.get('dt') || '';
  const shift = search.get('shift') || 'Morning';

  const { data, isLoading, error } = useQuery<PublicQueueData>({
    queryKey: ['public-queue', slug, dt, shift],
    queryFn: async () => {
      const res = await fetch(
        `/api/public/queue?slug=${encodeURIComponent(slug)}&dt=${encodeURIComponent(dt)}&shift=${encodeURIComponent(shift)}`
      );
      if (!res.ok) throw new Error('Queue unavailable');
      return res.json();
    },
    retry: false,
    refetchInterval: (query) => (query.state.error ? false : 4000),
  });

  if (isLoading) {
    return <div className="flex min-h-screen items-center justify-center bg-[#f5f5f7] text-[#707070]">Loading live queue…</div>;
  }

  if (error || !data) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f5f5f7] px-6 text-center">
        <Card surface="white" className="max-w-md">
          <h1 className="text-[24px] font-semibold">Queue not available</h1>
          <p className="mt-2 text-[15px] text-[#707070]">Please check the QR link or contact the clinic desk.</p>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f6f5f4] px-4 py-10">
      <div className="mx-auto max-w-xl space-y-5">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            {data.clinic.logoUrl ? (
              <img
                src={data.clinic.logoUrl}
                alt={data.clinic.name}
                className="h-11 w-11 rounded-xl border border-black/[0.08] object-contain bg-white p-0.5"
              />
            ) : null}
            <div>
              <p className="text-[13px] text-[#757575]">{data.clinic.opdHours}</p>
              <h1 className="text-[28px] font-bold tracking-[-0.02em] text-[#000000]">
                {data.clinic.name}
              </h1>
            </div>
          </div>
          <Link href={`/book/${slug}`} className={buttonVariants({ size: 'sm' })}>
            Book Token
          </Link>
        </div>

        <Card surface="sky" className="text-center">
          <div className="flex items-center justify-center gap-2 text-[12px] font-medium uppercase tracking-wider text-[#615d59]">
            <AnimatedIcon icon={Activity} motion="pulse" className="h-4 w-4 text-[#0075de]" />
            Now Serving · {data.activeDoctor?.name}
          </div>
          <div className="mt-3 text-[76px] font-bold leading-none tracking-[-0.04em] text-[#000000] tabular-nums">
            {data.servingToken ? padToken(data.servingToken) : '—'}
          </div>
          <div className="mt-4 flex items-center justify-center gap-4 text-[14px] text-[#615d59] tabular-nums">
            <span className="inline-flex items-center gap-1">
              <Clock className="h-4 w-4" /> ~{data.avgWaitMin} min/patient
            </span>
            <span>{data.waitingCount} waiting</span>
            <span>{data.seenToday} seen</span>
          </div>
        </Card>

        {myToken > 0 && (
          <Card
            surface="white"
            className={`flex items-center justify-between ${
              data.servingToken === myToken
                ? 'border-2 border-[#0f766e] bg-[#f0fdf4]'
                : data.servingToken && myToken - data.servingToken === 1
                ? 'border-2 border-[#d97706] bg-[#fffbeb]'
                : ''
            }`}
          >
            <div>
              <p className="text-[13px] text-[#757575]">Your Token · {shift} Shift</p>
              <p className="text-[28px] font-bold text-[#0075de] tabular-nums">#{padToken(myToken)}</p>
            </div>
            <Badge
              variant={
                data.servingToken === myToken
                  ? 'success'
                  : data.servingToken && myToken - data.servingToken === 1
                  ? 'marigold'
                  : 'blue'
              }
            >
              {data.servingToken === myToken
                ? 'Your Turn Now — Please Proceed'
                : data.servingToken && myToken - data.servingToken === 1
                ? 'You Are Next'
                : data.servingToken && myToken > data.servingToken
                ? `${myToken - data.servingToken} ahead`
                : data.dateKey}
            </Badge>
          </Card>
        )}

        <Card surface="white">
          <h2 className="mb-3 text-[16px] font-semibold text-[#000000]">Today&apos;s Tokens (Privacy-First)</h2>
          {data.tokens.length === 0 ? (
            <p className="py-4 text-[14px] text-[#615d59]">
              There are no patients in the queue right now. Tap Book Token above to get the first token.
            </p>
          ) : (
            <div className="flex flex-wrap gap-2">
              {data.tokens.map((t) => (
                <span
                  key={t.t}
                  className={`rounded-full px-3.5 py-1.5 text-[14px] font-medium tabular-nums ${
                    t.s === 'SERVING'
                      ? 'bg-[#0075de] text-white'
                      : t.s === 'DONE'
                      ? 'bg-[#f6f5f4] text-[#757575] line-through'
                      : 'bg-black/[0.06] text-[#111111]'
                  }`}
                >
                  {padToken(t.t)}
                </span>
              ))}
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
