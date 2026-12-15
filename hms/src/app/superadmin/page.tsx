'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Power, RefreshCw } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { AnimatedIcon } from '@/components/ui/animated-icon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { Switch } from '@/components/ui/switch';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { MODULE_CATALOG } from '@/lib/domain';

interface ClinicRow {
  id: string;
  slug: string;
  name: string;
  plan: 'BASIC' | 'PRO' | 'ULTRA';
  status: 'ACTIVE' | 'SUSPENDED';
  renewsAt: string;
  modules: Array<{ moduleKey: string; enabled: boolean }>;
  _count: { doctors: number; patients: number; queueTokens: number; users: number };
}

export default function SuperAdminPage() {
  const qc = useQueryClient();
  const [newOpen, setNewOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: '',
    slug: '',
    plan: 'PRO' as 'BASIC' | 'PRO' | 'ULTRA',
    adminEmail: '',
    adminPassword: '',
    doctorName: '',
  });

  const { data, isLoading, error } = useQuery<{ clinics: ClinicRow[] }>({
    queryKey: ['superadmin-clinics'],
    queryFn: async () => {
      const res = await fetch('/api/superadmin/clinics');
      if (!res.ok) throw new Error('Super Admin access required');
      return res.json();
    },
  });

  const selected = (data?.clinics ?? []).find((c) => c.id === selectedId) ?? null;

  const createMutation = useMutation({
    mutationFn: async () => {
      const res = await fetch('/api/superadmin/clinics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(form),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => {
      setNewOpen(false);
      setForm({ name: '', slug: '', plan: 'PRO', adminEmail: '', adminPassword: '', doctorName: '' });
      qc.invalidateQueries({ queryKey: ['superadmin-clinics'] });
    },
  });

  const patchMutation = useMutation({
    mutationFn: async (payload: Record<string, unknown>) => {
      const res = await fetch('/api/superadmin/clinics', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      if (!res.ok) throw new Error(await res.text());
      return res.json();
    },
    onSuccess: () => qc.invalidateQueries({ queryKey: ['superadmin-clinics'] }),
  });

  return (
    <AppShell>
      <div className="space-y-8 py-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[14px] text-[#707070]">Platform Control Plane · Click any hospital to manage modules</p>
            <h1 className="text-[36px] font-semibold tracking-[-0.02em] text-[#1d1d1f]">Hospitals</h1>
          </div>
          <Button onClick={() => setNewOpen(true)}>
            <AnimatedIcon icon={Plus} className="h-4 w-4" />
            Provision Hospital
          </Button>
        </div>

        <Card surface="white">
          {isLoading ? (
            <p className="py-8 text-center text-[#707070]">Loading hospitals…</p>
          ) : error ? (
            <p className="py-8 text-center text-[#b64400]">Super Admin login required.</p>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Hospital</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Modules</TableHead>
                  <TableHead className="text-right">Renews</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {(data?.clinics ?? []).map((c) => {
                  const enabledCount = c.modules.filter((m) => m.enabled).length;
                  return (
                    <TableRow key={c.id} className="cursor-pointer" onClick={() => setSelectedId(c.id)}>
                      <TableCell>
                        <div className="font-medium">{c.name}</div>
                        <div className="text-[12px] text-[#707070]">{c.slug}</div>
                      </TableCell>
                      <TableCell><Badge variant="blue">{c.plan}</Badge></TableCell>
                      <TableCell><Badge variant={c.status === 'ACTIVE' ? 'neutral' : 'ember'}>{c.status}</Badge></TableCell>
                      <TableCell className="tabular-nums text-[#707070]">{enabledCount} active</TableCell>
                      <TableCell className="text-right tabular-nums text-[#707070]">{c.renewsAt.slice(0, 10)}</TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Card>

        {/* Provision Hospital Dialog */}
        <Dialog open={newOpen} onOpenChange={setNewOpen}>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Provision Hospital</DialogTitle>
              <DialogDescription>Creates tenant ID, default modules for plan, RBAC, and admin login.</DialogDescription>
            </DialogHeader>
            <div className="space-y-3">
              <Input placeholder="Hospital Name" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
              <Input placeholder="slug (e.g. apollo-opd)" value={form.slug} onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })} />
              <select
                value={form.plan}
                onChange={(e) => setForm({ ...form, plan: e.target.value as 'BASIC' | 'PRO' | 'ULTRA' })}
                className="h-11 w-full rounded-[14px] border border-[#d6d6d6] bg-white px-4 text-[15px]"
              >
                <option value="BASIC">Basic (₹3,999/mo)</option>
                <option value="PRO">Pro (₹5,999/mo)</option>
                <option value="ULTRA">Ultra (₹14,999/mo)</option>
              </select>
              <Input placeholder="Admin Email" type="email" value={form.adminEmail} onChange={(e) => setForm({ ...form, adminEmail: e.target.value })} />
              <Input placeholder="Initial Password" type="password" value={form.adminPassword} onChange={(e) => setForm({ ...form, adminPassword: e.target.value })} />
              <Input placeholder="Lead Doctor Name" value={form.doctorName} onChange={(e) => setForm({ ...form, doctorName: e.target.value })} />
              <Button className="w-full" onClick={() => createMutation.mutate()} disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Provisioning…' : 'Create Hospital'}
              </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* Manage Hospital Modules & Subscription Sheet */}
        <Sheet open={Boolean(selected)} onOpenChange={(v) => !v && setSelectedId(null)}>
          <SheetContent>
            {selected && (
              <>
                <SheetHeader>
                  <SheetTitle>{selected.name}</SheetTitle>
                  <SheetDescription>{selected.slug} · {selected.plan} Plan</SheetDescription>
                </SheetHeader>

                <div className="space-y-6">
                  <div className="flex gap-2">
                    <Button
                      variant="subtle"
                      size="sm"
                      className="flex-1"
                      onClick={() => patchMutation.mutate({ clinicId: selected.id, extendDays: 30 })}
                    >
                      <AnimatedIcon icon={RefreshCw} className="h-3.5 w-3.5" />
                      +30 Days
                    </Button>
                    <Button
                      variant={selected.status === 'ACTIVE' ? 'danger' : 'primary'}
                      size="sm"
                      className="flex-1"
                      onClick={() =>
                        patchMutation.mutate({
                          clinicId: selected.id,
                          status: selected.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                        })
                      }
                    >
                      <AnimatedIcon icon={Power} className="h-3.5 w-3.5" />
                      {selected.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                    </Button>
                  </div>

                  <div>
                    <p className="mb-3 text-[12px] font-medium uppercase tracking-wider text-[#707070]">
                      Service Modules
                    </p>
                    <div className="divide-y divide-[#d6d6d6]/40">
                      {MODULE_CATALOG.map((mod) => {
                        const active = selected.modules.some((m) => m.moduleKey === mod.key && m.enabled);
                        return (
                          <div key={mod.key} className="flex items-center justify-between py-3">
                            <div>
                              <div className="text-[14px] font-medium text-[#1d1d1f]">{mod.label}</div>
                              <div className="text-[12px] text-[#707070]">{mod.erpDomain}</div>
                            </div>
                            <Switch
                              checked={active}
                              onCheckedChange={(checked) =>
                                patchMutation.mutate({
                                  clinicId: selected.id,
                                  moduleToggle: { moduleKey: mod.key, enabled: checked },
                                })
                              }
                            />
                          </div>
                        );
                      })}
                    </div>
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
