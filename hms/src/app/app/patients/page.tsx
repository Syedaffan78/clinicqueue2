'use client';

import { Fragment, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Search, Trash2, Users } from 'lucide-react';
import { toast } from 'sonner';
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
import { isValidPhone10 } from '@/lib/domain';

interface PatientRow {
  id: string;
  mrn: string;
  name: string;
  phone: string;
  preferredLang: string;
  _count: { queueTokens: number; invoices: number };
}

export default function PatientsPage() {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const [openNew, setOpenNew] = useState(false);
  const [phone, setPhone] = useState('');
  const [name, setName] = useState('');
  const [age, setAge] = useState('');
  const [allergies, setAllergies] = useState('');
  const [formError, setFormError] = useState('');
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);

  const { data, isLoading } = useQuery<{ patients: PatientRow[] }>({
    queryKey: ['patients', q],
    queryFn: async () => (await fetch(`/api/patients?q=${encodeURIComponent(q)}`)).json(),
  });

  const savePatient = useMutation({
    mutationFn: async () => {
      setFormError('');
      if (!isValidPhone10(phone)) {
        throw new Error('Please enter a valid 10-digit mobile number.');
      }
      if (name.trim().length < 2) {
        throw new Error('Full name must be at least 2 characters.');
      }
      const parsedAge = age ? Number(age) : undefined;
      if (parsedAge !== undefined && (!Number.isInteger(parsedAge) || parsedAge < 0 || parsedAge > 120)) {
        throw new Error('Age must be between 0 and 120.');
      }
      const res = await fetch('/api/patients', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim(),
          phone,
          age: parsedAge,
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
      setFormError('');
      qc.invalidateQueries({ queryKey: ['patients'] });
      toast.success('Patient record saved');
    },
    onError: (err: Error) => {
      setFormError(err.message);
      toast.error(err.message);
    },
  });

  const deletePatient = useMutation({
    mutationFn: async (id: string) => {
      const res = await fetch(`/api/patients?id=${encodeURIComponent(id)}`, { method: 'DELETE' });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body?.error || 'Could not delete patient');
      }
      return res.json();
    },
    onSuccess: () => {
      setConfirmDeleteId(null);
      qc.invalidateQueries({ queryKey: ['patients'] });
      toast.success('Patient deleted');
    },
    onError: (err: Error) => toast.error(err.message),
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
              illustration={q ? 'mascot' : 'reception'}
              mood={q ? 'search' : 'calm'}
              title={q ? 'No matching patients' : 'No patient records found yet'}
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
                  <TableHead className="text-right">Actions</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(data?.patients ?? []).map((p) => {
                  const isConfirming = confirmDeleteId === p.id;
                  return (
                    <Fragment key={p.id}>
                      <TableRow>
                        <TableCell className="text-[13px] font-medium text-[#757575] tabular-nums">{p.mrn}</TableCell>
                        <TableCell className="font-medium">{p.name}</TableCell>
                        <TableCell className="tabular-nums">{p.phone}</TableCell>
                        <TableCell className="text-right">
                          <div className="inline-flex gap-1.5">
                            <Badge variant="blue">{p._count.queueTokens} {p._count.queueTokens === 1 ? 'visit' : 'visits'}</Badge>
                            <Badge variant="neutral">{p._count.invoices} {p._count.invoices === 1 ? 'bill' : 'bills'}</Badge>
                          </div>
                        </TableCell>
                        <TableCell className="text-right">
                          <Button
                            type="button"
                            variant="subtle"
                            size="sm"
                            aria-label={`Delete ${p.name}`}
                            onClick={() => setConfirmDeleteId(isConfirming ? null : p.id)}
                            className="h-8 px-2.5 text-[var(--color-vermillion)] hover:bg-[#e32d14]/10"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </Button>
                        </TableCell>
                      </TableRow>
                      {isConfirming && (
                        <TableRow className="animate-reveal-mask bg-[#e32d14]/5">
                          <TableCell colSpan={5} className="py-2.5">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[13px]">
                              <span className="font-medium text-[var(--color-charcoal)]">
                                Delete <strong>{p.name}</strong> ({p.mrn}) and their visit history?
                              </span>
                              <div className="flex items-center gap-2">
                                <Button
                                  type="button"
                                  variant="subtle"
                                  size="sm"
                                  onClick={() => setConfirmDeleteId(null)}
                                >
                                  Cancel
                                </Button>
                                <Button
                                  type="button"
                                  size="sm"
                                  disabled={deletePatient.isPending}
                                  onClick={() => deletePatient.mutate(p.id)}
                                  className="bg-[var(--color-vermillion)] text-white hover:bg-[#c8230e]"
                                >
                                  {deletePatient.isPending ? 'Deleting…' : 'Confirm Delete'}
                                </Button>
                              </div>
                            </div>
                          </TableCell>
                        </TableRow>
                      )}
                    </Fragment>
                  );
                })}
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
              <Input type="number" inputMode="numeric" min={0} max={120} placeholder="Age (optional)" value={age} onChange={(e) => setAge(e.target.value)} />
              <Input placeholder="Known Allergies (optional)" value={allergies} onChange={(e) => setAllergies(e.target.value)} />
              {formError && (
                <p role="alert" className="rounded-[8px] bg-[#e32d14]/10 px-3 py-2 text-[13px] font-medium text-[var(--color-vermillion)]">
                  {formError}
                </p>
              )}
              <Button type="submit" className="w-full" disabled={savePatient.isPending || !isValidPhone10(phone)}>
                {savePatient.isPending ? 'Saving…' : 'Save Patient Record'}
              </Button>
            </form>
          </SheetContent>
        </Sheet>
      </div>
    </AppShell>
  );
}
