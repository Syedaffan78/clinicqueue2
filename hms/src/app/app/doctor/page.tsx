'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Plus, Stethoscope, Trash2 } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { AnimatedIcon } from '@/components/ui/animated-icon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input, Textarea } from '@/components/ui/input';
import { padToken } from '@/lib/domain';

interface RxItem {
  drug: string;
  dosage: string;
  frequency: string;
  duration: string;
  instructions: string;
}

const COMMON_LABS = ['CBC + ESR', 'Lipid Profile', 'HbA1c', 'LFT', 'Chest X-Ray'];

export default function DoctorConsolePage() {
  const qc = useQueryClient();
  const [bp, setBp] = useState('120/80');
  const [temp, setTemp] = useState('98.6 F');
  const [spo2, setSpo2] = useState('99%');
  const [chiefComplaint, setChiefComplaint] = useState('');
  const [diagnosis, setDiagnosis] = useState('');
  const [soapNotes, setSoapNotes] = useState('');
  const [labTests, setLabTests] = useState<string[]>([]);
  const [fee, setFee] = useState(500);
  const [rx, setRx] = useState<RxItem[]>([
    { drug: 'Tab. Paracetamol 650mg', dosage: '650mg', frequency: '1-0-1', duration: '3 days', instructions: 'After food' },
  ]);

  const { data } = useQuery<{
    tokens: Array<{
      id: string;
      tokenNumber: number;
      status: string;
      doctorId: string;
      patient: { id: string; mrn: string; name: string };
    }>;
  }>({
    queryKey: ['queue', 'Morning'],
    queryFn: async () => (await fetch('/api/queue?shift=Morning')).json(),
    refetchInterval: 3000,
  });

  const serving = (data?.tokens ?? []).find((t) => t.status === 'SERVING') ?? (data?.tokens ?? []).find((t) => t.status === 'WAITING');

  const saveMutation = useMutation({
    mutationFn: async () => {
      if (!serving) throw new Error('No active patient');
      const res = await fetch('/api/encounters', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: serving.patient.id,
          doctorId: serving.doctorId,
          queueTokenId: serving.id,
          vitals: { bp, temp, spo2 },
          chiefComplaint,
          diagnosis,
          soapNotes,
          prescriptionItems: rx.filter((r) => r.drug.trim()),
          labTests,
          consultationFee: fee,
          completeToken: true,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      setChiefComplaint('');
      setDiagnosis('');
      setSoapNotes('');
      setLabTests([]);
      qc.invalidateQueries({ queryKey: ['queue'] });
    },
  });

  return (
    <AppShell>
      <div className="space-y-8 py-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[14px] text-[#707070]">1-Click Consultation · Auto-creates Rx, Lab, Pharmacy &amp; Bill</p>
            <h1 className="text-[36px] font-semibold tracking-[-0.02em] text-[#1d1d1f]">Doctor Console</h1>
          </div>
          {serving && (
            <Badge variant="blue" className="px-4 py-1.5 text-[14px]">
              <AnimatedIcon icon={Stethoscope} motion="pulse" className="h-4 w-4" />
              Token #{padToken(serving.tokenNumber)} · {serving.patient.name} ({serving.patient.mrn})
            </Badge>
          )}
        </div>

        {!serving ? (
          <Card surface="white">
            <EmptyState
              icon={Stethoscope}
              title="There are no patients waiting for consultation right now"
              description="Once Reception issues a token or a patient checks in via QR, click Call Next to begin their consultation."
            />
          </Card>
        ) : (
          <div className="grid gap-6 lg:grid-cols-12">
            <Card surface="white" className="space-y-4 lg:col-span-5">
              <h2 className="text-[18px] font-semibold">Vitals &amp; Clinical Notes</h2>
              <div className="grid grid-cols-3 gap-2">
                <Input value={bp} onChange={(e) => setBp(e.target.value)} placeholder="BP" />
                <Input value={temp} onChange={(e) => setTemp(e.target.value)} placeholder="Temp" />
                <Input value={spo2} onChange={(e) => setSpo2(e.target.value)} placeholder="SpO2" />
              </div>
              <Input placeholder="Chief Complaint" value={chiefComplaint} onChange={(e) => setChiefComplaint(e.target.value)} />
              <Input placeholder="Primary Diagnosis" value={diagnosis} onChange={(e) => setDiagnosis(e.target.value)} />
              <Textarea rows={3} placeholder="SOAP Notes…" value={soapNotes} onChange={(e) => setSoapNotes(e.target.value)} />

              <div>
                <p className="mb-2 text-[12px] font-medium uppercase tracking-wider text-[#707070]">Order Labs (Optional)</p>
                <div className="flex flex-wrap gap-1.5">
                  {COMMON_LABS.map((t) => {
                    const active = labTests.includes(t);
                    return (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setLabTests(active ? labTests.filter((x) => x !== t) : [...labTests, t])}
                        className={`rounded-[999px] px-3 py-1 text-[12px] cursor-pointer ${
                          active ? 'bg-[#1d1d1f] text-white' : 'bg-[#f5f5f7] text-[#474747]'
                        }`}
                      >
                        {t}
                      </button>
                    );
                  })}
                </div>
              </div>
            </Card>

            <Card surface="white" className="space-y-4 lg:col-span-7">
              <div className="flex items-center justify-between">
                <h2 className="text-[18px] font-semibold">e-Prescription</h2>
                <Button
                  variant="subtle"
                  size="sm"
                  onClick={() =>
                    setRx([...rx, { drug: '', dosage: '', frequency: '1-0-1', duration: '5 days', instructions: 'After food' }])
                  }
                >
                  <AnimatedIcon icon={Plus} className="h-3.5 w-3.5" />
                  Add
                </Button>
              </div>

              <div className="space-y-2.5">
                {rx.map((item, idx) => (
                  <div key={idx} className="grid grid-cols-12 items-center gap-2">
                    <Input
                      className="col-span-5"
                      placeholder="Medicine"
                      value={item.drug}
                      onChange={(e) => {
                        const copy = [...rx];
                        copy[idx].drug = e.target.value;
                        setRx(copy);
                      }}
                    />
                    <Input
                      className="col-span-3"
                      placeholder="1-0-1"
                      value={item.frequency}
                      onChange={(e) => {
                        const copy = [...rx];
                        copy[idx].frequency = e.target.value;
                        setRx(copy);
                      }}
                    />
                    <Input
                      className="col-span-3"
                      placeholder="5 days"
                      value={item.duration}
                      onChange={(e) => {
                        const copy = [...rx];
                        copy[idx].duration = e.target.value;
                        setRx(copy);
                      }}
                    />
                    <button
                      type="button"
                      onClick={() => setRx(rx.filter((_, i) => i !== idx))}
                      className="col-span-1 flex h-10 items-center justify-center rounded-full text-[#707070] hover:bg-[#e8e8ed]"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap items-center justify-between gap-4 border-t border-[#d6d6d6]/40 pt-4">
                <div className="flex items-center gap-2">
                  <span className="text-[14px] text-[#707070]">OPD Fee (₹)</span>
                  <Input type="number" className="w-28 tabular-nums" value={fee} onChange={(e) => setFee(Number(e.target.value) || 0)} />
                </div>
                <Button onClick={() => saveMutation.mutate()} disabled={saveMutation.isPending}>
                  <AnimatedIcon icon={Check} className="h-4 w-4" />
                  {saveMutation.isPending ? 'Saving…' : 'Complete Visit'}
                </Button>
              </div>
            </Card>
          </div>
        )}
      </div>
    </AppShell>
  );
}
