'use client';

import { useState } from 'react';
import { useParams, useRouter } from 'next/navigation';
import { useMutation, useQuery } from '@tanstack/react-query';
import { ArrowRight } from 'lucide-react';
import { AnimatedIcon } from '@/components/ui/animated-icon';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { PhoneInput } from '@/components/ui/phone-input';

export default function PublicBookPage() {
  const { slug } = useParams<{ slug: string }>();
  const router = useRouter();
  const [doctorId, setDoctorId] = useState('');
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [errorMsg, setErrorMsg] = useState('');

  const { data } = useQuery<{
    clinic: { name: string; opdHours: string };
    doctors: Array<{ id: string; name: string; specialty: string }>;
  }>({
    queryKey: ['public-book', slug],
    queryFn: async () => (await fetch(`/api/public/queue?slug=${encodeURIComponent(slug)}`)).json(),
  });

  const activeDocId = doctorId || data?.doctors[0]?.id || '';

  const book = useMutation({
    mutationFn: async () => {
      setErrorMsg('');
      const res = await fetch('/api/public/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ slug, doctorId: activeDocId, patientName, patientPhone }),
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        throw new Error(j?.error || 'Booking failed');
      }
      return res.json();
    },
    onSuccess: (res) => {
      router.push(`/track/${slug}?dt=${res.dateKey}&t=${res.tokenNumber}`);
    },
    onError: (e: Error) => setErrorMsg(e.message),
  });

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f6f5f4] px-4 py-12">
      <Card surface="white" className="w-full max-w-md space-y-5">
        <div>
          <p className="text-[13px] text-[#757575]">QR Self Check-In</p>
          <h1 className="text-[24px] font-bold tracking-[-0.02em] text-[#000000]">
            {data?.clinic?.name ?? 'Book OPD Token'}
          </h1>
        </div>

        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (activeDocId) book.mutate();
          }}
        >
          <select
            value={activeDocId}
            onChange={(e) => setDoctorId(e.target.value)}
            className="min-h-[44px] w-full rounded-[8px] border border-black/15 bg-white px-3.5 text-[15px]"
          >
            {(data?.doctors ?? []).map((d) => (
              <option key={d.id} value={d.id}>
                {d.name} · {d.specialty}
              </option>
            ))}
          </select>

          <PhoneInput
            value={patientPhone}
            onChange={setPatientPhone}
            enableLookup={false}
            placeholder="10-digit WhatsApp / Mobile"
          />

          <Input
            placeholder="Your Full Name"
            value={patientName}
            onChange={(e) => setPatientName(e.target.value)}
            required
          />

          {errorMsg && (
            <p className="rounded-[8px] bg-[#e32d14]/10 px-3 py-2 text-[13px] text-[#e32d14]">
              {errorMsg}
            </p>
          )}

          <Button
            type="submit"
            className="w-full"
            disabled={book.isPending || !activeDocId || patientPhone.length !== 10}
          >
            {book.isPending ? 'Booking…' : 'Get Live Token'}
            <AnimatedIcon icon={ArrowRight} motion="hover-nudge" className="h-4 w-4" />
          </Button>
        </form>
      </Card>
    </div>
  );
}
