'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Pill, Plus } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { AnimatedIcon } from '@/components/ui/animated-icon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

interface PharmacyResponse {
  dispenses: Array<{
    id: string;
    status: 'PENDING' | 'DISPENSED';
    totalAmount: number;
    patient: { name: string; mrn: string };
    prescription: { items: Array<{ drug: string; frequency: string; duration: string }> };
  }>;
  medications: Array<{ id: string; name: string; sku: string; stockQty: number; unitPrice: number }>;
}

export default function PharmacyPage() {
  const qc = useQueryClient();
  const [stockOpen, setStockOpen] = useState(false);
  const [medForm, setMedForm] = useState({ name: '', sku: '', stockQty: 50, unitPrice: 20 });

  const { data } = useQuery<PharmacyResponse>({
    queryKey: ['pharmacy'],
    queryFn: async () => (await fetch('/api/pharmacy')).json(),
  });

  const dispense = useMutation({
    mutationFn: async (dispenseId: string) => {
      const res = await fetch('/api/pharmacy', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dispenseId, totalAmount: 180 }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['pharmacy'] }),
  });

  const addStock = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/pharmacy', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(medForm),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      setStockOpen(false);
      setMedForm({ name: '', sku: '', stockQty: 50, unitPrice: 20 });
      qc.invalidateQueries({ queryKey: ['pharmacy'] });
    },
  });

  return (
    <AppShell>
      <div className="space-y-8 py-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[14px] text-[#707070]">Stock · Medication Dispense</p>
            <h1 className="text-[36px] font-semibold tracking-[-0.02em] text-[#1d1d1f]">Pharmacy</h1>
          </div>
          <Button onClick={() => setStockOpen(true)}>
            <AnimatedIcon icon={Plus} className="h-4 w-4" />
            Add Stock
          </Button>
        </div>

        <Tabs defaultValue="dispense">
          <TabsList>
            <TabsTrigger value="dispense">Dispense Queue</TabsTrigger>
            <TabsTrigger value="stock">Inventory</TabsTrigger>
          </TabsList>

          <TabsContent value="dispense">
            <Card surface="white">
              {(data?.dispenses ?? []).length === 0 ? (
                <EmptyState
                  icon={Pill}
                  title="No prescriptions awaiting dispense right now"
                  description="When a Doctor completes a consultation with medicines, the e-Prescription is routed here automatically."
                />
              ) : (
                <Table>
                  <TableHeader>
                    <TableRow>
                      <TableHead>Patient</TableHead>
                      <TableHead>Items</TableHead>
                      <TableHead>Status</TableHead>
                      <TableHead className="text-right">Action</TableHead>
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {(data?.dispenses ?? []).map((d) => (
                      <TableRow key={d.id}>
                        <TableCell className="font-medium">
                          {d.patient.name} <span className="text-[12px] text-[#707070]">{d.patient.mrn}</span>
                        </TableCell>
                        <TableCell className="text-[13px] text-[#474747]">
                          {d.prescription.items.map((i) => `${i.drug} (${i.frequency})`).join(', ')}
                        </TableCell>
                        <TableCell>
                          <Badge variant={d.status === 'DISPENSED' ? 'blue' : 'ember'}>{d.status}</Badge>
                        </TableCell>
                        <TableCell className="text-right">
                          {d.status === 'PENDING' && (
                            <Button size="sm" onClick={() => dispense.mutate(d.id)}>
                              <AnimatedIcon icon={Check} className="h-3.5 w-3.5" />
                              Dispense
                            </Button>
                          )}
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </Card>
          </TabsContent>

          <TabsContent value="stock">
            <Card surface="white">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>SKU</TableHead>
                    <TableHead>Medication</TableHead>
                    <TableHead className="text-right">In Stock</TableHead>
                    <TableHead className="text-right">Unit Price</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {(data?.medications ?? []).map((m) => (
                    <TableRow key={m.id}>
                      <TableCell className="text-[13px] text-[#707070] tabular-nums">{m.sku}</TableCell>
                      <TableCell className="font-medium">{m.name}</TableCell>
                      <TableCell className="text-right tabular-nums">{m.stockQty}</TableCell>
                      <TableCell className="text-right tabular-nums">₹{m.unitPrice}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </Card>
          </TabsContent>
        </Tabs>

        <Sheet open={stockOpen} onOpenChange={setStockOpen}>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Add Medication Stock</SheetTitle>
              <SheetDescription>Creates or increments batch stock by SKU.</SheetDescription>
            </SheetHeader>
            <div className="space-y-4">
              <Input placeholder="Medication Name" value={medForm.name} onChange={(e) => setMedForm({ ...medForm, name: e.target.value })} />
              <Input placeholder="SKU (e.g. MED-004)" value={medForm.sku} onChange={(e) => setMedForm({ ...medForm, sku: e.target.value })} />
              <Input type="number" placeholder="Quantity" value={medForm.stockQty} onChange={(e) => setMedForm({ ...medForm, stockQty: Number(e.target.value) || 0 })} />
              <Input type="number" placeholder="Unit Price (₹)" value={medForm.unitPrice} onChange={(e) => setMedForm({ ...medForm, unitPrice: Number(e.target.value) || 0 })} />
              <Button className="w-full" onClick={() => addStock.mutate()}>Save Stock</Button>
            </div>
          </SheetContent>
        </Sheet>
      </div>
    </AppShell>
  );
}
