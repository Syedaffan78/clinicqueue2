'use client';

import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  FileText,
  MessageCircle,
  Play,
  RotateCcw,
  SkipForward,
  Users,
  Zap,
} from 'lucide-react';
import Link from 'next/link';
import { AppShell } from '@/components/layout/AppShell';
import { AnimatedIcon } from '@/components/ui/animated-icon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { PhoneInput, type LookedUpPatient } from '@/components/ui/phone-input';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { DEFAULT_SHIFT_TIMINGS, isValidPhone10, padToken, type ShiftTimingsMap } from '@/lib/domain';
import { useQueueStream } from '@/lib/use-queue-stream';

interface QueueResponse {
  clinic: {
    slug: string;
    name: string;
    countryCode: string;
    dailyTokenCap: number;
    opdHours: string;
    shiftTimings?: ShiftTimingsMap;
  };
  dateKey: string;
  shift: string;
  avgMins: number;
  doctors: Array<{
    id: string;
    name: string;
    specialty: string;
    consultationFee: number;
    doctorState: string;
  }>;
  tokens: Array<{
    id: string;
    tokenNumber: number;
    status: 'WAITING' | 'SERVING' | 'DONE' | 'SKIPPED' | 'CANCELLED';
    source: string;
    doctorId: string;
    patient: { id: string; mrn: string; name: string; phone: string; age?: number | null; gender?: string };
    invoice?: {
      id: string;
      invoiceNo: string;
      status: string;
      paymentMethod: string | null;
      total: number;
    } | null;
  }>;
}

interface LastIssuedInfo {
  tokenNumber: number;
  patientName: string;
  invoiceId?: string | null;
  invoiceNo?: string | null;
  whatsappUrl: string;
  autoSent: boolean;
}

const DOC_STATES = [
  { value: 'in', label: 'In OPD' },
  { value: 'break', label: 'Break' },
  { value: 'paused', label: 'Paused' },
  { value: 'out', label: 'Out' },
] as const;

export default function ReceptionDeskPage() {
  const qc = useQueryClient();
  const [doctorId, setDoctorId] = useState('');
  const [shift, setShift] = useState<'Morning' | 'Evening'>('Morning');
  const [queueFilter, setQueueFilter] = useState<'ACTIVE' | 'DONE'>('ACTIVE');
  const [timingsOpen, setTimingsOpen] = useState(false);
  const [showMoreFields, setShowMoreFields] = useState(false);

  const [patientName, setPatientName] = useState('');
  const [patientPhone, setPatientPhone] = useState('');
  const [gender, setGender] = useState('');
  const [age, setAge] = useState('');
  const [bloodGroup, setBloodGroup] = useState('');
  const [allergies, setAllergies] = useState('');
  const [notes, setNotes] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'CASH' | 'UPI' | 'CARD'>('CASH');
  const [paymentStatus, setPaymentStatus] = useState<'PAID' | 'UNPAID'>('PAID');
  const [discount, setDiscount] = useState('0');

  const [lastIssued, setLastIssued] = useState<LastIssuedInfo | null>(null);
  const [formError, setFormError] = useState<string>('');
  const [shiftDraft, setShiftDraft] = useState<ShiftTimingsMap>(DEFAULT_SHIFT_TIMINGS);

  useQueueStream({ queryKey: ['queue'] });

  const { data } = useQuery<QueueResponse>({
    queryKey: ['queue', shift],
    queryFn: async () => (await fetch(`/api/queue?shift=${shift}`, { cache: 'no-store' })).json(),
    refetchInterval: 15_000,
  });

  useEffect(() => {
    if (data?.clinic?.shiftTimings) {
      setShiftDraft(data.clinic.shiftTimings);
    }
  }, [data?.clinic?.shiftTimings]);

  const activeDocId = doctorId || data?.doctors[0]?.id || '';
  const activeDoc = data?.doctors.find((d) => d.id === activeDocId);
  const docTokens = (data?.tokens ?? []).filter((t) => t.doctorId === activeDocId);
  const serving = docTokens.find((t) => t.status === 'SERVING');
  const waiting = docTokens.filter((t) => t.status === 'WAITING');
  const visibleTokens =
    queueFilter === 'ACTIVE'
      ? docTokens.filter((t) => t.status === 'SERVING' || t.status === 'WAITING' || t.status === 'SKIPPED')
      : docTokens.filter((t) => t.status === 'DONE').slice(-20).reverse();

  const bookMutation = useMutation({
    mutationFn: async () => {
      setFormError('');
      if (!isValidPhone10(patientPhone)) {
        throw new Error('Please enter a valid 10-digit mobile number.');
      }
      if (patientName.trim().length < 2) {
        throw new Error('Patient name must be at least 2 characters.');
      }
      const parsedAge = age ? Number(age) : null;
      if (parsedAge !== null && (!Number.isInteger(parsedAge) || parsedAge < 0 || parsedAge > 120)) {
        throw new Error('Age must be a whole number between 0 and 120.');
      }
      const parsedDiscount = Number(discount) || 0;
      if (parsedDiscount < 0) {
        throw new Error('Discount cannot be negative.');
      }
      const res = await fetch('/api/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          doctorId: activeDocId,
          patientName,
          patientPhone,
          gender,
          age: age ? Number(age) : null,
          bloodGroup,
          allergies,
          notes,
          shift,
          paymentMethod,
          paymentStatus,
          discount: Number(discount) || 0,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(typeof err?.error === 'string' ? err.error : 'Could not issue token');
      }
      return res.json();
    },
    onSuccess: (res) => {
      const waUrl = res.whatsapp?.whatsappUrl ?? '';
      const autoSent = Boolean(res.whatsapp?.autoSent);
      setLastIssued({
        tokenNumber: res.token.tokenNumber,
        patientName: res.token.patient.name,
        invoiceId: res.invoice?.id ?? null,
        invoiceNo: res.invoice?.invoiceNo ?? null,
        whatsappUrl: waUrl,
        autoSent,
      });
      setPatientName('');
      setPatientPhone('');
      setGender('');
      setAge('');
      setBloodGroup('');
      setAllergies('');
      setNotes('');
      setDiscount('0');
      setShowMoreFields(false);
      toast.success(`Token #${padToken(res.token.tokenNumber)} issued for ${res.token.patient.name}`);
      return qc.refetchQueries({ queryKey: ['queue'] });
    },
    onError: (err: Error) => {
      setFormError(err.message);
      toast.error(err.message);
    },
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
    onSuccess: (_data, payload) => {
      qc.setQueryData<QueueResponse>(['queue', shift], (old) => {
        if (!old) return old;
        if (payload.action === 'DOCTOR_STATE') {
          return {
            ...old,
            doctors: old.doctors.map((d) =>
              d.id === payload.doctorId ? { ...d, doctorState: String(payload.doctorState) } : d
            ),
          };
        }
        if (payload.action === 'MARK_DONE' || payload.action === 'SKIP') {
          const nextStatus = payload.action === 'MARK_DONE' ? 'DONE' : 'SKIPPED';
          return {
            ...old,
            tokens: old.tokens.map((t) => (t.id === payload.tokenId ? { ...t, status: nextStatus } : t)),
          };
        }
        if (payload.action === 'RECALL') {
          return {
            ...old,
            tokens: old.tokens.map((t) => (t.id === payload.tokenId ? { ...t, status: 'WAITING' } : t)),
          };
        }
        if (payload.action === 'CALL_NEXT') {
          const docId = payload.doctorId;
          let promoted = false;
          return {
            ...old,
            tokens: old.tokens.map((t) => {
              if (t.doctorId !== docId) return t;
              if (t.status === 'SERVING') return { ...t, status: 'DONE' };
              if (!promoted && t.status === 'WAITING') {
                promoted = true;
                return { ...t, status: 'SERVING' };
              }
              return t;
            }),
          };
        }
        return old;
      });
      return qc.refetchQueries({ queryKey: ['queue'] });
    },
  });

  const timingsMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/settings', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ kind: 'SHIFT_TIMINGS', shiftTimings: shiftDraft }),
      });
      if (!res.ok) throw new Error('Failed to update shift timings');
      return res.json();
    },
    onSuccess: () => {
      setTimingsOpen(false);
      return qc.refetchQueries({ queryKey: ['queue'] });
    },
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement)?.tagName)) return;
      if (e.key.toLowerCase() === 'c' && activeDocId) {
        actionMutation.mutate({ action: 'CALL_NEXT', doctorId: activeDocId, shift });
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [activeDocId, shift, actionMutation]);

  const handlePatientFound = (p: LookedUpPatient | null) => {
    if (p) {
      setPatientName(p.name);
      if (p.gender) setGender(p.gender);
      if (p.age) setAge(String(p.age));
      if (p.bloodGroup) setBloodGroup(p.bloodGroup);
      if (p.allergies) setAllergies(p.allergies);
    }
  };

  return (
    <AppShell>
      <div className="space-y-5">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="text-[13px] text-[#757575] tabular-nums">
              {data?.dateKey ?? 'Today'} · {shift} Shift · Avg {data?.avgMins ?? 10}m
              {data?.clinic?.opdHours ? ` · ${data.clinic.opdHours}` : ''}
            </p>
            <h1 className="text-[30px] font-semibold tracking-[-0.02em] text-[#111111]">
              OPD Reception Desk
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {data?.clinic?.slug && (
              <Link
                href={`/book/${data.clinic.slug}`}
                target="_blank"
                className="inline-flex h-9 items-center gap-1.5 rounded-[10px] border border-black/[0.1] bg-white px-3 text-[13px] font-medium text-[#111111] hover:bg-[#f6f5f4]"
              >
                Online Booking
                <ArrowRight className="h-3.5 w-3.5" />
              </Link>
            )}
            <Button size="sm" variant="subtle" onClick={() => setTimingsOpen(true)}>
              <Clock className="h-3.5 w-3.5" />
              Shift Timings
            </Button>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="flex rounded-[10px] border border-black/[0.08] bg-white p-1">
            {(['Morning', 'Evening'] as const).map((s) => (
              <button
                key={s}
                onClick={() => setShift(s)}
                className={`rounded-[7px] px-3 py-1 text-[13px] font-medium transition ${
                  shift === s ? 'bg-[#0075de] text-white' : 'text-[#615d59] hover:text-[#111111]'
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          {(data?.doctors.length ?? 0) > 1 && (
            <select
              className="h-9 rounded-[10px] border border-black/[0.1] bg-white px-3 text-[13px] font-medium"
              value={activeDocId}
              onChange={(e) => setDoctorId(e.target.value)}
            >
              {(data?.doctors ?? []).map((d) => (
                <option key={d.id} value={d.id}>
                  {d.name} · ₹{d.consultationFee}
                </option>
              ))}
            </select>
          )}

          {activeDoc && (
            <div className="flex items-center gap-1 rounded-[10px] border border-black/[0.08] bg-white p-1">
              <span className="px-2 text-[11px] font-medium text-[#707070]">{activeDoc.name}:</span>
              {DOC_STATES.map((st) => (
                <button
                  key={st.value}
                  onClick={() =>
                    actionMutation.mutate({
                      action: 'DOCTOR_STATE',
                      doctorId: activeDoc.id,
                      doctorState: st.value,
                    })
                  }
                  className={`rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition ${
                    activeDoc.doctorState === st.value
                      ? 'bg-[#111111] text-white'
                      : 'text-[#615d59] hover:bg-[#f6f5f4]'
                  }`}
                >
                  {st.label}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* 1-Click Inline Walk-in + Cash/UPI Invoice Bar */}
        <Card surface="white" className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <Zap className="h-4 w-4 text-[#0075de]" />
              <span className="text-[14px] font-semibold">Quick Offline Walk-in &amp; Invoice</span>
              <span className="text-[12px] text-[#707070]">
                Fee: ₹{activeDoc?.consultationFee ?? 500}
              </span>
            </div>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => setShowMoreFields((v) => !v)}
                className="inline-flex items-center gap-1 text-[12px] font-medium text-[#0075de]"
              >
                {showMoreFields ? <ChevronUp className="h-3.5 w-3.5" /> : <ChevronDown className="h-3.5 w-3.5" />}
                {showMoreFields ? 'Less' : 'Age / Gender / Notes'}
              </button>
            </div>
          </div>

          <form
            className="space-y-3"
            onSubmit={(e) => {
              e.preventDefault();
              bookMutation.mutate();
            }}
          >
            <div className="grid gap-2.5 sm:grid-cols-12 items-start">
              <div className="sm:col-span-3">
                <PhoneInput value={patientPhone} onChange={setPatientPhone} onPatientFound={handlePatientFound} />
              </div>
              <div className="sm:col-span-3">
                <Input
                  placeholder="Patient Name *"
                  value={patientName}
                  onChange={(e) => setPatientName(e.target.value)}
                  required
                />
              </div>
              <div className="sm:col-span-3 flex rounded-[10px] border border-black/[0.1] bg-[#f6f5f4] p-1">
                {(['CASH', 'UPI', 'CARD'] as const).map((pm) => (
                  <button
                    key={pm}
                    type="button"
                    onClick={() => {
                      setPaymentMethod(pm);
                      setPaymentStatus('PAID');
                    }}
                    className={`flex-1 rounded-[7px] py-1.5 text-[12px] font-semibold transition ${
                      paymentMethod === pm && paymentStatus === 'PAID'
                        ? 'bg-white text-[#111111] shadow-sm'
                        : 'text-[#615d59]'
                    }`}
                  >
                    {pm}
                  </button>
                ))}
              </div>
              <div className="sm:col-span-3">
                <Button type="submit" className="w-full" disabled={bookMutation.isPending}>
                  {bookMutation.isPending ? 'Issuing…' : `Book + ${paymentMethod} ₹${activeDoc?.consultationFee ?? 500}`}
                </Button>
              </div>
            </div>

            {showMoreFields && (
              <div className="grid gap-2 sm:grid-cols-5 pt-1 border-t border-black/[0.06]">
                <Input type="number" placeholder="Age" value={age} onChange={(e) => setAge(e.target.value)} />
                <select
                  className="h-10 rounded-[8px] border border-black/[0.12] bg-white px-2 text-[13px]"
                  value={gender}
                  onChange={(e) => setGender(e.target.value)}
                >
                  <option value="">Gender</option>
                  <option value="Male">Male</option>
                  <option value="Female">Female</option>
                  <option value="Other">Other</option>
                </select>
                <Input placeholder="Blood Group" value={bloodGroup} onChange={(e) => setBloodGroup(e.target.value)} />
                <Input placeholder="Allergies" value={allergies} onChange={(e) => setAllergies(e.target.value)} />
                <Input placeholder="Visit Note" value={notes} onChange={(e) => setNotes(e.target.value)} />
              </div>
            )}

            {formError && <p className="text-[12px] text-[#b64400]">{formError}</p>}
          </form>
        </Card>

        {lastIssued && (
          <Card surface="white" className="border-l-4 border-l-[#0f766e] bg-[#f0fdf4]/60">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <p className="text-[14px] font-semibold text-[#111111]">
                  Token #{padToken(lastIssued.tokenNumber)} issued for {lastIssued.patientName}
                  {lastIssued.invoiceNo ? ` · Invoice ${lastIssued.invoiceNo}` : ''}
                </p>
                <p className="text-[12px] text-[#615d59]">
                  {lastIssued.autoSent
                    ? 'WhatsApp tracking & invoice link sent automatically.'
                    : 'WhatsApp link ready with live tracking & branded invoice.'}
                </p>
              </div>
              <div className="flex items-center gap-2">
                {lastIssued.invoiceId && (
                  <a
                    href={`/api/billing/${lastIssued.invoiceId}/pdf`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-[8px] border border-black/[0.12] bg-white px-3 text-[12px] font-medium hover:bg-[#f6f5f4]"
                  >
                    <FileText className="h-3.5 w-3.5" />
                    Invoice PDF
                  </a>
                )}
                {lastIssued.whatsappUrl && (
                  <a
                    href={lastIssued.whatsappUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-1.5 rounded-[8px] bg-[#16a34a] px-3 text-[12px] font-medium text-white hover:bg-[#15803d]"
                  >
                    <MessageCircle className="h-3.5 w-3.5" />
                    WhatsApp Link
                  </a>
                )}
              </div>
            </div>
          </Card>
        )}

        <div className="grid gap-4 lg:grid-cols-12">
          <Card surface="white" className="lg:col-span-4 flex flex-col justify-between gap-4">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-[#707070]">
                Now Serving
              </span>
              <Badge variant={serving ? 'success' : 'neutral'}>
                {serving ? 'IN CONSULTATION' : 'IDLE'}
              </Badge>
            </div>
            {serving ? (
              <div>
                <div className="text-[48px] font-bold tracking-tight tabular-nums text-[#0075de]">
                  #{padToken(serving.tokenNumber)}
                </div>
                <div className="text-[18px] font-semibold text-[#111111]">{serving.patient.name}</div>
                <div className="text-[13px] text-[#707070]">
                  {serving.patient.mrn} · {serving.patient.phone}
                </div>
              </div>
            ) : (
              <div className="py-4 text-[14px] text-[#707070]">
                No patient inside. Click Call Next to start.
              </div>
            )}
            <div className="flex flex-wrap gap-2">
              <Button
                className="flex-1"
                disabled={!activeDocId || waiting.length === 0 || actionMutation.isPending}
                onClick={() => actionMutation.mutate({ action: 'CALL_NEXT', doctorId: activeDocId, shift })}
              >
                <Play className="h-4 w-4" />
                {serving ? 'Done & Call Next (C)' : 'Call Next (C)'}
              </Button>
              {serving && (
                <Button
                  variant="subtle"
                  aria-label="Complete current patient"
                  onClick={() => actionMutation.mutate({ action: 'MARK_DONE', tokenId: serving.id })}
                >
                  <CheckCircle2 className="h-4 w-4" />
                </Button>
              )}
            </div>
          </Card>

          <Card surface="white" className="lg:col-span-8">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-[16px] font-semibold">
                {queueFilter === 'ACTIVE' ? `Active Queue (${waiting.length} waiting)` : 'Completed Today'}
              </h2>
              <div className="flex rounded-[8px] border border-black/[0.08] bg-[#f6f5f4] p-0.5 text-[12px]">
                <button
                  onClick={() => setQueueFilter('ACTIVE')}
                  className={`rounded-[6px] px-2.5 py-1 font-medium ${
                    queueFilter === 'ACTIVE' ? 'bg-white text-[#111111] shadow-sm' : 'text-[#615d59]'
                  }`}
                >
                  Active
                </button>
                <button
                  onClick={() => setQueueFilter('DONE')}
                  className={`rounded-[6px] px-2.5 py-1 font-medium ${
                    queueFilter === 'DONE' ? 'bg-white text-[#111111] shadow-sm' : 'text-[#615d59]'
                  }`}
                >
                  Done
                </button>
              </div>
            </div>

            {visibleTokens.length === 0 ? (
              <EmptyState
                icon={Users}
                illustration="reception"
                title={queueFilter === 'ACTIVE' ? 'Queue is clear' : 'No completed tokens yet'}
                description="Enter phone and name above to issue a walk-in token in 1 click."
              />
            ) : (
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Token</TableHead>
                    <TableHead>Patient</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Invoice</TableHead>
                    <TableHead className="text-right">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {visibleTokens.map((t) => {
                    const waText = encodeURIComponent(
                      `${data?.clinic?.name} · Token #${padToken(t.tokenNumber)} (${shift} Shift). Track live: ${
                        typeof window !== 'undefined' ? window.location.origin : ''
                      }/track/${data?.clinic?.slug}?token=${t.tokenNumber}`
                    );
                    const waHref = `https://wa.me/${data?.clinic?.countryCode ?? '91'}${t.patient.phone}?text=${waText}`;
                    return (
                      <TableRow key={t.id}>
                        <TableCell className="font-mono font-semibold tabular-nums">
                          #{padToken(t.tokenNumber)}
                        </TableCell>
                        <TableCell>
                          <div className="font-medium">{t.patient.name}</div>
                          <div className="text-[11px] text-[#707070]">
                            {t.patient.phone} · {t.source === 'QR' ? 'Online' : 'Desk'}
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge
                            variant={
                              t.status === 'SERVING'
                                ? 'blue'
                                : t.status === 'DONE'
                                ? 'success'
                                : t.status === 'SKIPPED'
                                ? 'marigold'
                                : 'neutral'
                            }
                          >
                            {t.status}
                          </Badge>
                        </TableCell>
                        <TableCell>
                          {t.invoice ? (
                            <a
                              href={`/api/billing/${t.invoice.id}/pdf`}
                              target="_blank"
                              rel="noreferrer"
                              className="inline-flex items-center gap-1 text-[12px] font-medium text-[#0075de] hover:underline"
                            >
                              <FileText className="h-3.5 w-3.5" />
                              ₹{t.invoice.total} ({t.invoice.paymentMethod ?? t.invoice.status})
                            </a>
                          ) : (
                            <span className="text-[12px] text-[#707070]">—</span>
                          )}
                        </TableCell>
                        <TableCell className="text-right space-x-1">
                          {t.status === 'WAITING' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Skip"
                              onClick={() => actionMutation.mutate({ action: 'SKIP', tokenId: t.id })}
                            >
                              <SkipForward className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          {t.status === 'SKIPPED' && (
                            <Button
                              size="sm"
                              variant="ghost"
                              title="Recall"
                              onClick={() => actionMutation.mutate({ action: 'RECALL', tokenId: t.id })}
                            >
                              <RotateCcw className="h-3.5 w-3.5" />
                            </Button>
                          )}
                          <a
                            href={waHref}
                            target="_blank"
                            rel="noreferrer"
                            title="WhatsApp"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-md text-[#16a34a] hover:bg-[#f0fdf4]"
                          >
                            <MessageCircle className="h-3.5 w-3.5" />
                          </a>
                        </TableCell>
                      </TableRow>
                    );
                  })}
                </TableBody>
              </Table>
            )}
          </Card>
        </div>
      </div>

      <Dialog open={timingsOpen} onOpenChange={setTimingsOpen}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Hospital OPD Shift Timings</DialogTitle>
            <DialogDescription>
              Adjust Morning &amp; Evening shift hours shown to patients on the online booking page.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-4">
            {(['Morning', 'Evening'] as const).map((s) => (
              <div key={s} className="rounded-lg border p-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-semibold text-[14px]">{s} Shift</span>
                  <label className="flex items-center gap-2 text-[12px]">
                    <input
                      type="checkbox"
                      checked={shiftDraft[s].enabled}
                      onChange={(e) =>
                        setShiftDraft((prev) => ({
                          ...prev,
                          [s]: { ...prev[s], enabled: e.target.checked },
                        }))
                      }
                    />
                    Active
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[11px] text-[#615d59] block mb-1">Start</label>
                    <Input
                      type="time"
                      value={shiftDraft[s].start}
                      onChange={(e) =>
                        setShiftDraft((prev) => ({
                          ...prev,
                          [s]: { ...prev[s], start: e.target.value },
                        }))
                      }
                    />
                  </div>
                  <div>
                    <label className="text-[11px] text-[#615d59] block mb-1">End</label>
                    <Input
                      type="time"
                      value={shiftDraft[s].end}
                      onChange={(e) =>
                        setShiftDraft((prev) => ({
                          ...prev,
                          [s]: { ...prev[s], end: e.target.value },
                        }))
                      }
                    />
                  </div>
                </div>
              </div>
            ))}
            <div className="flex justify-end gap-2">
              <Button variant="subtle" onClick={() => setTimingsOpen(false)}>
                Cancel
              </Button>
              <Button onClick={() => timingsMutation.mutate()} disabled={timingsMutation.isPending}>
                Save Shift Timings
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </AppShell>
  );
}
