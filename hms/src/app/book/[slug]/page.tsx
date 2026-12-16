'use client';

import { use, useEffect, useState } from 'react';
import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import {
  CheckCircle2,
  Clock,
  CreditCard,
  FileText,
  MapPin,
  MessageCircle,
  Smartphone,
  Ticket,
} from 'lucide-react';
import { AnimatedIcon } from '@/components/ui/animated-icon';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { padToken } from '@/lib/domain';

interface PublicQueue {
  clinic: {
    slug: string;
    name: string;
    tagline?: string;
    address?: string;
    logoUrl?: string;
    brandColor?: string;
    phone: string;
    upiId?: string;
    opdHours: string;
  };
  doctors: Array<{
    id: string;
    name: string;
    specialty: string;
    consultationFee: number;
    doctorState: string;
  }>;
  activeDoctor: {
    id: string;
    name: string;
    specialty: string;
    consultationFee: number;
    doctorState: string;
  } | null;
  dateKey: string;
  shift: string;
  servingToken: number | null;
  waitingCount: number;
  seenToday: number;
  avgWaitMin: number;
}

interface BookingResult {
  tokenNumber: number;
  dateKey: string;
  shift: string;
  doctorName: string;
  invoiceId: string | null;
  invoiceNo: string | null;
  amountPaid: number;
  paymentMethod: string;
  paymentRef: string;
  trackUrl: string;
  invoiceUrl: string | null;
  whatsappUrl: string;
  autoSent: boolean;
}

export default function PublicBookPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = use(params);
  const [doctorId, setDoctorId] = useState('');
  const [shift, setShift] = useState<'Morning' | 'Evening'>('Morning');
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [paymentMethod, setPaymentMethod] = useState<'UPI' | 'CARD'>('UPI');
  const [booked, setBooked] = useState<BookingResult | null>(null);
  const [formError, setFormError] = useState('');

  useEffect(() => {
    try {
      const savedName = localStorage.getItem('opd_patient_name');
      const savedPhone = localStorage.getItem('opd_patient_phone');
      if (savedName) setName(savedName);
      if (savedPhone) setPhone(savedPhone);
    } catch {
      // ignore storage errors
    }
  }, []);

  const { data, isLoading, isError } = useQuery<PublicQueue>({
    queryKey: ['public-queue', slug, doctorId, shift],
    queryFn: async () => {
      const sp = new URLSearchParams({ slug, shift });
      if (doctorId) sp.set('doctorId', doctorId);
      const res = await fetch(`/api/public/queue?${sp.toString()}`);
      if (!res.ok) throw new Error('Unavailable');
      return res.json();
    },
    retry: false,
    refetchInterval: (query) => (query.state.error ? false : 4000),
  });

  const bookMutation = useMutation({
    mutationFn: async () => {
      setFormError('');
      const cleanPhone = phone.replace(/\D/g, '').slice(-10);
      if (cleanPhone.length !== 10) {
        throw new Error('Please enter a valid 10-digit mobile number.');
      }
      const res = await fetch('/api/public/queue', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          slug,
          doctorId: doctorId || data?.activeDoctor?.id,
          patientName: name,
          patientPhone: cleanPhone,
          shift,
          paymentMethod,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error(typeof err?.error === 'string' ? err.error : 'Booking failed');
      }
      return res.json();
    },
    onSuccess: (res: BookingResult) => {
      try {
        localStorage.setItem('opd_patient_name', name);
        localStorage.setItem('opd_patient_phone', phone);
      } catch {
        // ignore storage errors
      }
      setBooked(res);
    },
    onError: (err: Error) => setFormError(err.message),
  });

  const brandColor = data?.clinic?.brandColor || '#0075de';
  const fee = data?.activeDoctor?.consultationFee ?? 500;
  const docState = data?.activeDoctor?.doctorState || 'in';

  if (isError) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-[#f6f5f4] px-4 py-8 text-center">
        <Card surface="white" className="max-w-md space-y-2">
          <h1 className="text-[22px] font-bold text-[#111111]">Hospital Queue Not Found</h1>
          <p className="text-[14px] text-[#615d59]">
            This clinic booking link is invalid or currently unavailable. Please check the QR link or contact the clinic desk.
          </p>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#f6f5f4] px-4 py-8">
      <div className="mx-auto max-w-lg space-y-5">
        <Card surface="white" className="overflow-hidden p-0">
          <div className="h-2 w-full" style={{ backgroundColor: brandColor }} />
          <div className="p-6 text-center space-y-2">
            {data?.clinic?.logoUrl ? (
              <img
                src={data.clinic.logoUrl}
                alt={data.clinic.name}
                className="mx-auto h-14 w-14 rounded-xl border border-black/[0.08] object-contain bg-white p-1"
              />
            ) : null}
            <h1 className="text-[24px] font-bold tracking-[-0.02em] text-[#111111]">
              {data?.clinic.name ?? (isLoading ? 'Loading Hospital…' : 'OPD Queue Booking')}
            </h1>
            {data?.clinic?.tagline ? (
              <p className="text-[13px] font-medium text-[#615d59]">{data.clinic.tagline}</p>
            ) : null}
            {data?.clinic?.address ? (
              <p className="flex items-center justify-center gap-1 text-[12px] text-[#757575]">
                <MapPin className="h-3.5 w-3.5" />
                {data.clinic.address}
              </p>
            ) : null}
            <p className="flex items-center justify-center gap-1 text-[12px] text-[#757575]">
              <Clock className="h-3.5 w-3.5" />
              {data?.clinic.opdHours}
            </p>
          </div>
        </Card>

        {data && (
          <Card surface="white" className="space-y-3">
            <div className="flex items-center justify-between">
              <span className="text-[12px] font-semibold uppercase tracking-wider text-[#707070]">
                Live OPD Status · {data?.shift ?? shift} Shift
              </span>
              <Badge variant={docState === 'in' ? 'success' : 'marigold'}>
                {docState === 'in'
                  ? 'Doctor In OPD'
                  : docState === 'break'
                  ? 'Doctor on Break'
                  : docState === 'paused'
                  ? 'Queue Paused'
                  : 'Shift Ended'}
              </Badge>
            </div>
            <div className="grid grid-cols-3 gap-3 text-center">
              <div className="rounded-xl bg-[#f6f5f4] p-3">
                <div className="text-[11px] font-medium text-[#707070]">Ongoing Token</div>
                <div className="mt-0.5 text-[24px] font-bold tabular-nums" style={{ color: brandColor }}>
                  {data.servingToken ? `#${padToken(data.servingToken)}` : '—'}
                </div>
              </div>
              <div className="rounded-xl bg-[#f6f5f4] p-3">
                <div className="text-[11px] font-medium text-[#707070]">Waiting</div>
                <div className="mt-0.5 text-[24px] font-bold tabular-nums text-[#111111]">
                  {data.waitingCount}
                </div>
              </div>
              <div className="rounded-xl bg-[#f6f5f4] p-3">
                <div className="text-[11px] font-medium text-[#707070]">Est. Wait</div>
                <div className="mt-0.5 text-[24px] font-bold tabular-nums text-[#111111]">
                  {data.waitingCount * data.avgWaitMin}m
                </div>
              </div>
            </div>
          </Card>
        )}

        {booked ? (
          <Card surface="white" className="space-y-5 text-center">
            <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-[#e6f9ef] text-[#0f766e]">
              <CheckCircle2 className="h-6 w-6" />
            </div>
            <div>
              <p className="text-[12px] font-semibold uppercase tracking-wider text-[#757575]">
                Payment Confirmed · Queue Number Assigned
              </p>
              <div className="mt-1 text-[52px] font-bold tracking-tight tabular-nums" style={{ color: brandColor }}>
                #{padToken(booked.tokenNumber)}
              </div>
              <p className="text-[14px] text-[#615d59]">
                {booked.doctorName} · {booked.shift} Shift · {booked.dateKey}
              </p>
              {booked.invoiceNo && (
                <p className="mt-1 text-[13px] font-medium text-[#0f766e]">
                  Invoice {booked.invoiceNo} · ₹{booked.amountPaid} Paid via {booked.paymentMethod}
                </p>
              )}
            </div>

            <div className="grid gap-2.5">
              <Link
                href={booked.trackUrl}
                className={buttonVariants({ className: 'w-full' })}
                style={{ backgroundColor: brandColor }}
              >
                <Ticket className="h-4 w-4" />
                Track Live Queue Position
              </Link>
              {booked.invoiceUrl && (
                <a
                  href={booked.invoiceUrl}
                  target="_blank"
                  rel="noreferrer"
                  className={buttonVariants({ variant: 'subtle', className: 'w-full' })}
                >
                  <FileText className="h-4 w-4" />
                  Download Hospital-Branded Invoice (PDF)
                </a>
              )}
              <a
                href={booked.whatsappUrl}
                target="_blank"
                rel="noreferrer"
                className={buttonVariants({ className: 'w-full bg-[#16a34a] text-white hover:bg-[#15803d]' })}
              >
                <MessageCircle className="h-4 w-4" />
                {booked.autoSent ? 'WhatsApp Sent (Open Copy)' : 'Send Token & Invoice on WhatsApp'}
              </a>
            </div>
          </Card>
        ) : (
          <Card surface="white" className="space-y-4">
            <div className="flex rounded-[10px] border border-black/[0.08] bg-[#f6f5f4] p-1">
              {(['Morning', 'Evening'] as const).map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => setShift(s)}
                  className={`flex-1 rounded-[7px] py-1.5 text-[13px] font-medium transition ${
                    shift === s ? 'bg-white text-[#111111] shadow-sm' : 'text-[#615d59]'
                  }`}
                >
                  {s} Shift
                </button>
              ))}
            </div>

            <form
              className="space-y-3.5"
              onSubmit={(e) => {
                e.preventDefault();
                bookMutation.mutate();
              }}
            >
              {(data?.doctors.length ?? 0) > 1 && (
                <select
                  className="h-11 w-full rounded-[10px] border border-black/[0.12] bg-white px-3 text-[14px]"
                  value={doctorId || data?.activeDoctor?.id || ''}
                  onChange={(e) => setDoctorId(e.target.value)}
                >
                  {(data?.doctors ?? []).map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.name} ({d.specialty}) · ₹{d.consultationFee}
                    </option>
                  ))}
                </select>
              )}

              <Input
                placeholder="Patient Full Name *"
                value={name}
                onChange={(e) => setName(e.target.value)}
                required
              />
              <Input
                type="tel"
                inputMode="numeric"
                placeholder="10-digit WhatsApp number *"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />

              <div className="rounded-xl border border-black/[0.08] bg-[#fafaf9] p-3.5 space-y-2.5">
                <div className="flex items-center justify-between">
                  <span className="text-[13px] font-medium text-[#615d59]">
                    Consultation Fee ({data?.activeDoctor?.name ?? 'Doctor'})
                  </span>
                  <span className="text-[18px] font-bold tabular-nums text-[#111111]">₹{fee}</span>
                </div>

                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('UPI')}
                    className={`flex items-center justify-center gap-2 rounded-lg border py-2 text-[13px] font-medium ${
                      paymentMethod === 'UPI'
                        ? 'border-[#0075de] bg-[#e6f3fe] text-[#0075de]'
                        : 'border-black/[0.1] bg-white text-[#615d59]'
                    }`}
                  >
                    <Smartphone className="h-4 w-4" />
                    UPI Instant Pay
                  </button>
                  <button
                    type="button"
                    onClick={() => setPaymentMethod('CARD')}
                    className={`flex items-center justify-center gap-2 rounded-lg border py-2 text-[13px] font-medium ${
                      paymentMethod === 'CARD'
                        ? 'border-[#0075de] bg-[#e6f3fe] text-[#0075de]'
                        : 'border-black/[0.1] bg-white text-[#615d59]'
                    }`}
                  >
                    <CreditCard className="h-4 w-4" />
                    Debit / Credit Card
                  </button>
                </div>

                {paymentMethod === 'UPI' && data?.clinic?.upiId ? (
                  <p className="text-[11px] text-[#707070]">
                    Hospital UPI: <span className="font-mono font-medium">{data.clinic.upiId}</span>
                  </p>
                ) : null}
              </div>

              {isError && (
                <p className="text-[13px] text-[#b64400]">
                  Hospital queue is currently unavailable. Please check the link or try again shortly.
                </p>
              )}
              {formError && <p className="text-[13px] text-[#b64400]">{formError}</p>}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                style={{ backgroundColor: brandColor }}
                disabled={bookMutation.isPending || !data?.activeDoctor || docState === 'out'}
              >
                <AnimatedIcon icon={Ticket} className="h-4 w-4" />
                {bookMutation.isPending
                  ? 'Processing Payment & Assigning Token…'
                  : !data?.activeDoctor
                  ? 'Queue Unavailable'
                  : docState === 'out'
                  ? 'OPD Shift Ended'
                  : `Pay ₹${fee} & Book Queue Token`}
              </Button>
            </form>
          </Card>
        )}
      </div>
    </div>
  );
}
