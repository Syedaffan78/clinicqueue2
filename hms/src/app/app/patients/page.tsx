'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Users } from 'lucide-react';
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

interface PatientRow {
  id: string;
  mrn: string;
  name: string;
  phone: string;
  preferredLang: string;
  _count: { encounters: number; queueTokens: number; invoices: number };
}

export default function PatientsPage() {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [openNew, setOpenNew] = useState(false);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [allergies, setAllergies] = useState('');

  const { data, isLoading } = useQuery<{ patients: PatientRow[] }>({
    queryKey: ['patients', q],
    queryFn: async () => (await fetch(`/api/patients?q=${encodeURIComponent(q)}`)).json(),
  });

  const savePatient = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/patients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name,
          phone,
          age: age ? Number(age) : undefined,
          allergies,
        }),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      setOpenNew(false);
      setPhone('');
      setName('');
      setAge('');
      setAllergies('');
      qc.invalidateQueries({ queryKey: ['patients'] });
    },
  });

  const handleFound = (p: LookedUpPatient | null) => {
    if (p) {
      setName(p.name);
      if (p.age) setAge(String(p.age));
      if (p.allergies) setAllergies(p.allergies);
    }
  };

  return (
    <AppShell>
      <div className="space-y-6">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[13px] text-[#757575]">Healthcare · Patient Master Index</p>
            <h1 className="text-[32px] font-bold tracking-[-0.02em] text-[#000000]">Patients</h1>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative w-64">
              <Search className="pointer-events-none absolute left-3.5 top-3.5 h-4 w-4 text-[#757575]" />
              <Input
                className="pl-10"
                placeholder="Search name, phone, MRN…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </div>
            <Button onClick={() => setOpenNew(true)}>
              <AnimatedIcon icon={Plus} className="h-4 w-4" />
              Register Patient
            </Button>
          </div>
        </div>

        <Card surface="white">
          {isLoading ? (
            <p className="py-8 text-center text-[14px] text-[#757575]">Loading patients…</p>
          ) : (data?.patients ?? []).length === 0 ? (
            <EmptyState
              icon={Users}
              title="No patient records found yet"
              description={
                q
                  ? `No patient matched "${q}". Try another 10-digit phone number or register a new patient.`
                  : 'Register your first patient or issue an OPD token — records are automatically linked by 10-digit mobile number.'
              }
              actionLabel="Register Patient"
              onAction={() => setOpenNew(true)}
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>MRN</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>Mobile</TableHead>
                  <TableHead className="text-right">History</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(data?.patients ?? []).map((p) => (
                  <TableRow key={p.id}>
                    <TableCell className="text-[13px] font-medium text-[#757575] tabular-nums">{p.mrn}</TableCell>
                    <TableCell className="font-medium">{p.name}</TableCell>
                    <TableCell className="tabular-nums">{p.phone}</TableCell>
                    <TableCell className="text-right">
                      <div className="inline-flex gap-1.5">
                        <Badge variant="neutral">{p._count.queueTokens} visits</Badge>
                        <Badge variant="blue">{p._count.encounters} EMR</Badge>
                        <Badge variant="neutral">{p._count.invoices} bills</Badge>
                      </div>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>

        <Sheet open={openNew} onOpenChange={setOpenNew}>
          <SheetContent>
            <SheetHeader>
              <SheetTitle>Register or Update Patient</SheetTitle>
              <SheetDescription>Enter 10-digit mobile to auto-recall existing patient records.</SheetDescription>
            </SheetHeader>
            <form
              className="space-y-4"
              onSubmit={(e) => {
                e.preventDefault();
                savePatient.mutate();
              }}
            >
              <PhoneInput autoFocus value={phone} onChange={setPhone} onPatientFound={handleFound} />
              <Input placeholder="Full Name" value={name} onChange={(e) => setName(e.target.value)} required />
              <Input type="number" inputMode="numeric" placeholder="Age (optional)" value={age} onChange={(e) => setAge(e.target.value)} />
              <Input placeholder="Known Allergies (optional)" value={allergies} onChange={(e) => setAllergies(e.target.value)} />
              <Button type="submit" className="w-full" disabled={savePatient.isPending || phone.length !== 10}>
                {savePatient.isPending ? 'Saving…' : 'Save Patient Record'}
              </Button>
            </form>
          </SheetContent>
        </Sheet>
      </div>
    </AppShell>
  );
}
