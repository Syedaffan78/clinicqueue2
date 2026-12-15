'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { ArrowRight, CheckCircle2, MessageCircle, Play, Plus, SkipForward, Users } from 'lucide-react';
import Link from 'next/link';
import { AppShell } from '@/components/layout/AppShell';
import { AnimatedIcon } from '@/components/ui/animated-icon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { PhoneInput, type LookedUpPatient } from '@/components/ui/phone-input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { padToken } from '@/lib/domain';

interface QueueResponse {
  clinic: { slug: string; name: string; countryCode: string; dailyTokenCap: number };
  dateKey: string;
  shift: string;
  avgMins: number;
  doctors: Array<{ id: string; name: string; specialty: string; doctorState: string }>;
  tokens: Array<{
    id: string;
    tokenNumber: number;
    status: 'WAITING' | 'SERVING' | 'DONE' | 'SKIPPED' | 'CANCELLED';
    source: string;
    doctorId: string;
    patient: { id: string; mrn: string; name: string; phone: string };
  }>;
}

export default function ReceptionDeskPage() {
  const qc = useQueryClient();
  const [doctorId, setDoctorId] = useState('');
  const [shift, setShift] = useState<'Morning' | 'Evening'>('Morning');
  const [bookOpen, setBookOpen] = useState(false);
  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [lastIssued, setLastIssued] = useState<string>('');
  const [formError, setFormError] = useState<string>('');

  const { data } = useQuery<QueueResponse>({
    queryKey: ['queue', shift],
    queryFn: async () => (await fetch(`/api/queue?shift=${shift}`)).json(),
    refetchInterval: 3000,
  });

  const activeDocId = doctorId || data?.doctors[0]?.id || '';
  const activeDoc = data?.doctors.find((d) => d.id === activeDocId);
  const docTokens = (data?.tokens ?? []).filter((t) => t.doctorId === activeDocId);
  const serving = docTokens.find((t) => t.status === 'SERVING');
  const waiting = docTokens.filter((t) => t.status === 'WAITING');

  const bookMutation = useMutation({
    mutationFn: async () => {
      setFormError('');
      if (patientPhone.length !== 10) {
        throw new Error('Please enter a valid 10-digit mobile number.');
      }
      const res = await fetch('/api/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ doctorId: activeDocId, patientName, patientPhone, shift }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(err?.error || 'Could not issue token');
      }
      return res.json();
    },
    onSuccess: (res) => {
      setLastIssued(`Token #${padToken(res.token.tokenNumber)} issued for ${res.token.patient.name}.`);
      setPatientName('');
      setPatientPhone('');
      setBookOpen(false);
      qc.invalidateQueries({ queryKey: ['queue'] });
    },
    onError: (err: Error) => setFormError(err.message),
  });

  const actionMutation = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const res = await fetch('/api/queue', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['queue'] }),
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key.toLowerCase() === 'c' && activeDocId) {
        actionMutation.mutate({ action: 'CALL_NEXT', doctorId: activeDocId, shift });
      } else if (e.key.toLowerCase() === 'n') {
        e.preventDefault();
        setBookOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeDocId, shift, actionMutation]);

  const handlePatientFound = (p: LookedUpPatient | null) => {
    if (p) setPatientName(p.name);
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[13px] text-[#757575] tabular-nums">
              {data?.dateKey ?? 'Today'} · ~{data?.avgMins ?? 10} min/patient · <kbd className="rounded bg-black/[0.06] px-1.5 py-0.5 text-[11px]">N</kbd> New · <kbd className="rounded bg-black/[0.06] px-1.5 py-0.5 text-[11px]">C</kbd> Call
            </p>
            <h1 className="text-[32px] font-bold tracking-[-0.02em] text-[#000000]">OPD Queue</h1>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {data?.clinic && (
              <Link href={`/track/${data.clinic.slug}`} target="_blank">
                <Button variant="ghost" size="sm">
                  Public Board
                  <AnimatedIcon icon={ArrowRight} motion="hover-nudge" className="h-3.5 w-3.5" />
                </Button>
              </Link>
            )}
            <select
              value={shift}
              onChange={(e) => setShift(e.target.value as 'Morning' | 'Evening')}
              className="min-h-[36px] rounded-[8px] border border-black/15 bg-white px-3 text-[13px]"
            >
              <option value="Morning">Morning</option>
              <option value="Evening">Evening</option>
            </select>
            <Button onClick={() => setBookOpen(true)} disabled={!activeDocId}>
              <AnimatedIcon icon={Plus} className="h-4 w-4" />
              New Token
            </Button>
          </div>
        </div>

        {lastIssued && (
          <div className="flex items-center justify-between rounded-[12px] border border-emerald-600/25 bg-emerald-600/10 px-4 py-3 text-[14px] font-medium text-emerald-800">
            <span className="flex items-center gap-2">
              <CheckCircle2 className="h-4 w-4" /> {lastIssued}
            </span>
            <button type="button" onClick={() => setLastIssued('')} className="text-[12px] underline cursor-pointer">
              Dismiss
            </button>
          </div>
        )}

        {/* Doctor Selector */}
        <div className="flex flex-wrap gap-2">
          {(data?.doctors ?? []).map((d) => (
            <button
              key={d.id}
              type="button"
              onClick={() => setDoctorId(d.id)}
              className={`min-h-[36px] rounded-[8px] px-3.5 py-1.5 text-[13px] font-medium transition-colors cursor-pointer ${
                d.id === activeDocId
                  ? 'bg-[#0075de] text-white'
                  : 'border border-black/[0.08] bg-[#ffffff] text-[#111111] hover:bg-[#e6f3fe]'
              }`}
            >
              {d.name}
            </button>
          ))}
        </div>

        {/* Now Serving Card */}
        <Card surface="sky" className="flex flex-wrap items-center justify-between gap-6">
          <div>
            <p className="text-[12px] font-medium uppercase tracking-wider text-[#615d59]">
              Now Serving · {activeDoc?.name ?? 'Select Doctor'}
            </p>
            <div className="mt-2 flex items-baseline gap-5">
              <span className="text-[64px] font-bold leading-none tracking-[-0.03em] text-[#000000] tabular-nums">
                {serving ? padToken(serving.tokenNumber) : '—'}
              </span>
              {serving ? (
                <div>
                  <div className="text-[20px] font-semibold text-[#000000]">{serving.patient.name}</div>
                  <div className="text-[13px] text-[#615d59] tabular-nums">{serving.patient.mrn}</div>
                </div>
              ) : (
                <p className="text-[14px] text-[#615d59]">
                  {waiting.length > 0 ? `${waiting.length} waiting — click Call Next` : 'No patient currently in consultation'}
                </p>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <Button
              onClick={() => actionMutation.mutate({ action: 'CALL_NEXT', doctorId: activeDocId, shift })}
              disabled={!activeDocId || waiting.length === 0}
            >
              <AnimatedIcon icon={Play} className="h-4 w-4" />
              Call Next ({waiting.length})
            </Button>
            {serving && (
              <Button
                variant="subtle"
                onClick={() => actionMutation.mutate({ action: 'MARK_DONE', tokenId: serving.id })}
              >
                <AnimatedIcon icon={CheckCircle2} className="h-4 w-4" />
                Mark Done
              </Button>
            )}
          </div>
        </Card>

        {/* Queue Table or Meaningful Empty State */}
        <Card surface="white">
          {docTokens.length === 0 ? (
            <EmptyState
              icon={Users}
              title="There are no patients in the queue right now"
              description="Issue a walk-in token using a 10-digit mobile number, or share your QR check-in link with patients."
              actionLabel="Issue First Token"
              onAction={() => setBookOpen(true)}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Token</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {docTokens.map((t) => {
                  const waUrl = `https://wa.me/${data?.clinic.countryCode ?? '91'}${t.patient.phone}?text=${encodeURIComponent(
                    `Token ${padToken(t.tokenNumber)} at ${data?.clinic.name}. Track live: ${window.location.origin}/track/${data?.clinic.slug}?dt=${data?.dateKey}&t=${t.tokenNumber}`
                  )}`;
                  return (
                    <TableRow key={t.id}>
                      <TableCell className="text-[17px] font-bold tabular-nums">#{padToken(t.tokenNumber)}</TableCell>
                      <TableCell>
                        <div className="font-medium">{t.patient.name}</div>
                        <div className="text-[12px] text-[#757575] tabular-nums">{t.patient.mrn} · {t.patient.phone}</div>
                      </TableCell>
                      <TableCell>
                        <Badge variant={t.status === 'SERVING' ? 'blue' : t.status === 'SKIPPED' ? 'ember' : t.status === 'DONE' ? 'success' : 'neutral'}>
                          {t.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <div className="inline-flex gap-2">
                          <a href={waUrl} target="_blank" rel="noreferrer">
                            <Button variant="subtle" size="sm" aria-label="Share on WhatsApp">
                              <AnimatedIcon icon={MessageCircle} className="h-3.5 w-3.5" />
                            </Button>
                          </a>
                          {t.status === 'WAITING' && (
                            <Button
                              variant="subtle"
                              size="sm"
                              aria-label="Skip token"
                              onClick={() => actionMutation.mutate({ action: 'SKIP', tokenId: t.id })}
                            >
                              <AnimatedIcon icon={SkipForward} className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Card>

        {/* Quick-Entry Slide-Over with 10-Digit Numpad & Auto-Recall */}
        <Sheet open={bookOpen} onOpenChange={setBookOpen}>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Issue OPD Token</SheetTitle>
              <SheetDescription>
                Enter a 10-digit mobile number — returning patients auto-fill from past records.
              </SheetDescription>
            </SheetHeader>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                if (activeDocId) bookMutation.mutate();
              }}
            >
              <PhoneInput
                autoFocus
                value={patientPhone}
                onChange={setPatientPhone}
                onPatientFound={handlePatientFound}
              />
              <div>
                <label className="mb-1.5 block text-[13px] font-medium text-[#111111]">Patient Full Name</label>
                <Input
                  placeholder="Enter patient name"
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  required
                />
              </div>
              {formError && (
                <p className="rounded-[8px] bg-[#e32d14]/10 px-3 py-2 text-[13px] text-[#e32d14]">
                  {formError}
                </p>
              )}
              <Button
                type="submit"
                className="w-full"
                disabled={bookMutation.isPending || patientPhone.length !== 10}
              >
                {bookMutation.isPending ? 'Issuing Token…' : 'Issue Next Token'}
              </Button>
            </form>
          </SheetContent>
        </Sheet>
      </div>
    </AppShell>
  );
}
