'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { FlaskConical, Plus } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { AnimatedIcon } from '@/components/ui/animated-icon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input, Textarea } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';

interface LabOrderRow {
  id: string;
  testName: string;
  status: 'ORDERED' | 'SAMPLE_COLLECTED' | 'COMPLETED';
  resultSummary: string;
  fee: number;
  patient: { name: string; mrn: string };
  doctor: { name: string };
}

export default function LabPage() {
  const qc = useQueryClient();
  const [newOpen, setNewOpen] = useState(false);
  const [selected, setSelected] = useState<LabOrderRow | null>(null);
  const [resultText, setResultText] = useState('');
  const [form, setForm] = useState({ patientId: '', doctorId: '', testName: 'CBC + ESR', fee: 350 });

  const { data } = useQuery<{
    orders: LabOrderRow[];
    patients: Array<{ id: string; name: string; mrn: string }>;
    doctors: Array<{ id: string; name: string }>;
  }>({
    queryKey: ['lab-orders'],
    queryFn: async () => (await fetch('/api/lab')).json(),
  });

  const createOrder = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/lab', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          patientId: form.patientId || data?.patients[0]?.id,
          doctorId: form.doctorId || data?.doctors[0]?.id,
          testName: form.testName,
          fee: form.fee,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      setNewOpen(false);
      qc.invalidateQueries({ queryKey: ['lab-orders'] });
    },
  });

  const updateOrder = useMutation({
    mutationFn: async (payload: { orderId: string; status: string; resultSummary?: string }) => {
      const res = await fetch('/api/lab', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      setSelected(null);
      qc.invalidateQueries({ queryKey: ['lab-orders'] });
    },
  });

  return (
    <AppShell>
      <div className="space-y-8 py-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[14px] text-[#707070]">Healthcare · Lab Test</p>
            <h1 className="text-[36px] font-semibold tracking-[-0.02em] text-[#1d1d1f]">Lab Orders</h1>
          </div>
          <Button onClick={() => setNewOpen(true)}>
            <AnimatedIcon icon={Plus} className="h-4 w-4" />
            New Lab Order
          </Button>
        </div>

        <Card surface="white">
          {(data?.orders ?? []).length === 0 ? (
            <EmptyState
              icon={FlaskConical}
              title="No pending lab orders right now"
              description="Lab tests ordered during a Doctor consultation appear here automatically, or you can create a direct lab order."
              actionLabel="New Lab Order"
              onAction={() => setNewOpen(true)}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Patient</TableHead>
                  <TableHead>Test</TableHead>
                  <TableHead>Ordered By</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead className="text-right">Fee</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(data?.orders ?? []).map((o) => (
                  <TableRow
                    key={o.id}
                    className="cursor-pointer"
                    onClick={() => {
                      setSelected(o);
                      setResultText(o.resultSummary);
                    }}
                  >
                    <TableCell className="font-medium">
                      {o.patient.name} <span className="text-[12px] text-[#707070]">{o.patient.mrn}</span>
                    </TableCell>
                    <TableCell>{o.testName}</TableCell>
                    <TableCell className="text-[#707070]">{o.doctor.name}</TableCell>
                    <TableCell>
                      <Badge variant={o.status === 'COMPLETED' ? 'blue' : 'neutral'}>{o.status}</Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">₹{o.fee}</TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>

        <Sheet open={newOpen} onOpenChange={setNewOpen}>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>New Lab Order</SheetTitle>
              <SheetDescription>Assign a diagnostic test to a patient.</SheetDescription>
            </SheetHeader>
            <div className="space-y-4">
              <select
                value={form.patientId || data?.patients[0]?.id || ''}
                onChange={(e) => setForm({ ...form, patientId: e.target.value })}
                className="h-11 w-full rounded-[14px] border border-[#d6d6d6] bg-white px-4 text-[15px]"
              >
                {(data?.patients ?? []).map((p) => (
                  <option key={p.id} value={p.id}>{p.name} ({p.mrn})</option>
                ))}
              </select>
              <Input placeholder="Test Name" value={form.testName} onChange={(e) => setForm({ ...form, testName: e.target.value })} />
              <Input type="number" placeholder="Fee (₹)" value={form.fee} onChange={(e) => setForm({ ...form, fee: Number(e.target.value) || 0 })} />
              <Button className="w-full" onClick={() => createOrder.mutate()} disabled={createOrder.isPending}>
                Create Order
              </Button>
            </div>
          </SheetContent>
        </Sheet>

        <Sheet open={Boolean(selected)} onOpenChange={(v) => !v && setSelected(null)}>
          <SheetContent>
            {selected && (
              <>
                <SheetHeader>
                  <SheetTitle>{selected.testName}</SheetTitle>
                  <SheetDescription>{selected.patient.name} · {selected.patient.mrn}</SheetDescription>
                </SheetHeader>
                <div className="space-y-4">
                  <Textarea
                    rows={5}
                    placeholder="Enter lab findings / result summary…"
                    value={resultText}
                    onChange={(e) => setResultText(e.target.value)}
                  />
                  <div className="flex gap-2">
                    <Button
                      variant="subtle"
                      className="flex-1"
                      onClick={() => updateOrder.mutate({ orderId: selected.id, status: 'SAMPLE_COLLECTED' })}
                    >
                      Mark Sample Collected
                    </Button>
                    <Button
                      className="flex-1"
                      onClick={() =>
                        updateOrder.mutate({ orderId: selected.id, status: 'COMPLETED', resultSummary: resultText })
                      }
                    >
                      Complete Report
                    </Button>
                  </div>
                </div>
              </>
            )}
          </SheetContent>
        </Sheet>
      </div>
    </AppShell>
  );
}
