'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Building2, Plus, Power, RefreshCw, ShieldCheck, Trash2, Upload, UserPlus } from 'lucide-react';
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
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import {
  DEFAULT_SHIFT_TIMINGS,
  MODULE_CATALOG,
  RECEPTIONIST_PRESETS,
  type ModulePermissionInput,
} from '@/lib/domain';

interface StaffRow {
  id: string;
  name: string;
  email: string;
  role: 'CLINIC_ADMIN' | 'DOCTOR' | 'RECEPTIONIST';
  isActive: boolean;
  userPermissions: Array<{
    moduleKey: string;
    canRead: boolean;
    canCreate: boolean;
    canUpdate: boolean;
    canDelete: boolean;
  }>;
}

interface ClinicRow {
  id: string;
  slug: string;
  name: string;
  phone: string;
  address: string;
  tagline: string;
  logoUrl: string;
  brandColor: string;
  upiId: string;
  plan: 'BASIC' | 'PRO' | 'ULTRA';
  status: 'ACTIVE' | 'SUSPENDED';
  renewsAt: string;
  modules: Array<{ moduleKey: string; enabled: boolean }>;
  doctors: Array<{ id: string; name: string; specialty: string; consultationFee: number; doctorState: string }>;
  users: StaffRow[];
  _count: { doctors: number; patients: number; queueTokens: number; users: number; invoices: number };
}

interface ReceptionistDraft {
  name: string;
  email: string;
  password: string;
  preset: 'SENIOR_RECEPTIONIST' | 'FRONT_DESK' | 'BILLING_DESK';
  showMatrix?: boolean;
  permissions: ModulePermissionInput[];
}

function makeReceptionist(preset: 'SENIOR_RECEPTIONIST' | 'FRONT_DESK' | 'BILLING_DESK' = 'SENIOR_RECEPTIONIST'): ReceptionistDraft {
  return {
    name: '',
    email: '',
    password: '',
    preset,
    permissions: RECEPTIONIST_PRESETS[preset].permissions.map((p) => ({ ...p })),
  };
}

function readLogoFile(file: File, onDone: (dataUrl: string) => void) {
  const reader = new FileReader();
  reader.onload = () => {
    if (typeof reader.result === 'string') onDone(reader.result);
  };
  reader.readAsDataURL(file);
}

export default function SuperAdminPage() {
  const qc = useQueryClient();
  const [newOpen, setNewOpen] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [formError, setFormError] = useState('');

  const [form, setForm] = useState({
    name: '',
    slug: '',
    plan: 'PRO' as 'BASIC' | 'PRO' | 'ULTRA',
    phone: '',
    address: '',
    tagline: '',
    logoUrl: '',
    brandColor: '#0075de',
    upiId: '',
    enabledModules: MODULE_CATALOG.map((m) => m.key),
    shiftTimings: DEFAULT_SHIFT_TIMINGS,
    doctorName: '',
    doctorSpecialty: 'General Physician',
    doctorFee: 500,
    doctorDefaultMins: 10,
    doctorEmail: '',
    doctorPassword: '',
  });
  const [receptionists, setReceptionists] = useState<ReceptionistDraft[]>([
    makeReceptionist('SENIOR_RECEPTIONIST'),
  ]);

  const [newRec, setNewRec] = useState<ReceptionistDraft>(makeReceptionist('FRONT_DESK'));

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
      setFormError('');
      const res = await fetch('/api/superadmin/clinics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          doctorFee: Number(form.doctorFee) || 0,
          doctorDefaultMins: Number(form.doctorDefaultMins) || 10,
          receptionists: receptionists.map((r) => ({
            name: r.name,
            email: r.email,
            password: r.password,
            permissions: r.permissions,
          })),
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(typeof body?.error === 'string' ? body.error : 'Check all required hospital & staff fields');
      }
      return res.json();
    },
    onSuccess: () => {
      setNewOpen(false);
      setForm({
        name: '',
        slug: '',
        plan: 'PRO',
        phone: '',
        address: '',
        tagline: '',
        logoUrl: '',
        brandColor: '#0075de',
        upiId: '',
        enabledModules: MODULE_CATALOG.map((m) => m.key),
        shiftTimings: DEFAULT_SHIFT_TIMINGS,
        doctorName: '',
        doctorSpecialty: 'General Physician',
        doctorFee: 500,
        doctorDefaultMins: 10,
        doctorEmail: '',
        doctorPassword: '',
      });
      setReceptionists([makeReceptionist('SENIOR_RECEPTIONIST')]);
      qc.invalidateQueries({ queryKey: ['superadmin-clinics'] });
    },
    onError: (err: Error) => setFormError(err.message),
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

  const updateReceptionistPerm = (
    idx: number,
    moduleKey: string,
    field: 'canRead' | 'canCreate' | 'canUpdate' | 'canDelete',
    val: boolean
  ) => {
    setReceptionists((prev) =>
      prev.map((r, i) =>
        i === idx
          ? {
              ...r,
              permissions: r.permissions.map((p) =>
                p.moduleKey === moduleKey ? { ...p, [field]: val } : p
              ),
            }
          : r
      )
    );
  };

  return (
    <AppShell>
      <div className="space-y-8 py-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[14px] text-[#707070]">
              Super Admin Control Plane · Hospitals, Branding, Staff Credentials & Permissions
            </p>
            <h1 className="text-[36px] font-semibold tracking-[-0.02em] text-[#1d1d1f]">Hospitals</h1>
          </div>
          <Button onClick={() => setNewOpen(true)}>
            <AnimatedIcon icon={Plus} className="h-4 w-4" />
            Add Hospital & Staff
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
                  <TableHead>Hospital & Branding</TableHead>
                  <TableHead>Plan</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Staff</TableHead>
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
                        <div className="flex items-center gap-3">
                          {c.logoUrl ? (
                            <img
                              src={c.logoUrl}
                              alt={c.name}
                              className="h-9 w-9 rounded-lg border border-black/[0.08] object-contain bg-white p-0.5"
                            />
                          ) : (
                            <div
                              className="flex h-9 w-9 items-center justify-center rounded-lg text-white"
                              style={{ backgroundColor: c.brandColor || '#0075de' }}
                            >
                              <Building2 className="h-4 w-4" />
                            </div>
                          )}
                          <div>
                            <div className="font-medium text-[#111111]">{c.name}</div>
                            <div className="text-[12px] text-[#707070]">/book/{c.slug}</div>
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="blue">{c.plan}</Badge>
                      </TableCell>
                      <TableCell>
                        <Badge variant={c.status === 'ACTIVE' ? 'success' : 'ember'}>{c.status}</Badge>
                      </TableCell>
                      <TableCell className="text-[13px] text-[#615d59]">
                        {c._count.doctors} Dr · {c.users.filter((u) => u.role === 'RECEPTIONIST').length} Rec
                      </TableCell>
                      <TableCell className="tabular-nums text-[#615d59]">
                        {enabledCount} / {MODULE_CATALOG.length}
                      </TableCell>
                      <TableCell className="text-right tabular-nums text-[#707070]">
                        {new Date(c.renewsAt).toLocaleDateString()}
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>

      <Dialog open={newOpen} onOpenChange={setNewOpen}>
        <DialogContent className="max-w-3xl max-h-[90vh] overflow-y-auto">
          <DialogHeader>
            <DialogTitle>Add Hospital, Branding, Doctor & Receptionists</DialogTitle>
            <DialogDescription>
              Configure hospital profile, branding logo, 1 doctor, and 1 or more receptionists with aligned permissions. Staff can log in immediately after creation.
            </DialogDescription>
          </DialogHeader>

          <form
            className="space-y-6"
            onSubmit={(e) => {
              e.preventDefault();
              createMutation.mutate();
            }}
          >
            <div className="rounded-xl border border-black/[0.08] bg-[#fafaf9] p-4 space-y-3">
              <p className="text-[12px] font-semibold uppercase tracking-wider text-[#615d59]">
                1. Hospital Profile & Branding
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  placeholder="Hospital Name *"
                  value={form.name}
                  onChange={(e) => {
                    const name = e.target.value;
                    const autoSlug = name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
                    setForm((f) => ({ ...f, name, slug: f.slug ? f.slug : autoSlug }));
                  }}
                  required
                />
                <Input
                  placeholder="URL Slug (e.g. city-care) *"
                  value={form.slug}
                  onChange={(e) => setForm({ ...form, slug: e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, '') })}
                  required
                />
                <Input
                  placeholder="Phone (e.g. +91 98450 11223)"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                />
                <Input
                  placeholder="UPI ID (e.g. hospital@upi)"
                  value={form.upiId}
                  onChange={(e) => setForm({ ...form, upiId: e.target.value })}
                />
                <Input
                  placeholder="Tagline (e.g. 24x7 Multispeciality OPD)"
                  value={form.tagline}
                  onChange={(e) => setForm({ ...form, tagline: e.target.value })}
                />
                <Input
                  placeholder="Hospital Address"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </div>

              <div className="grid gap-3 sm:grid-cols-3 items-center pt-1">
                <div>
                  <label className="text-[11px] font-medium text-[#615d59] block mb-1">Subscription Plan</label>
                  <select
                    className="h-10 w-full rounded-[8px] border border-black/[0.12] bg-white px-3 text-[13px]"
                    value={form.plan}
                    onChange={(e) => setForm({ ...form, plan: e.target.value as 'BASIC' | 'PRO' | 'ULTRA' })}
                  >
                    <option value="BASIC">Basic (₹3,999/mo)</option>
                    <option value="PRO">Pro (₹5,999/mo)</option>
                    <option value="ULTRA">Ultra (₹14,999/mo)</option>
                  </select>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-[#615d59] block mb-1">Brand Accent Color</label>
                  <div className="flex items-center gap-2">
                    <input
                      type="color"
                      value={form.brandColor}
                      onChange={(e) => setForm({ ...form, brandColor: e.target.value })}
                      className="h-10 w-12 cursor-pointer rounded border border-black/[0.12] bg-white p-1"
                    />
                    <Input
                      value={form.brandColor}
                      onChange={(e) => setForm({ ...form, brandColor: e.target.value })}
                      className="font-mono text-[12px]"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-[11px] font-medium text-[#615d59] block mb-1">Hospital Logo (PNG/JPG)</label>
                  <div className="flex items-center gap-2">
                    <label className="flex h-10 flex-1 cursor-pointer items-center justify-center gap-2 rounded-[8px] border border-dashed border-black/[0.2] bg-white px-3 text-[12px] text-[#444]">
                      <Upload className="h-3.5 w-3.5" />
                      <span>{form.logoUrl ? 'Change Logo' : 'Upload Image'}</span>
                      <input
                        type="file"
                        accept="image/png,image/jpeg,image/webp"
                        className="hidden"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) readLogoFile(f, (url) => setForm((p) => ({ ...p, logoUrl: url })));
                        }}
                      />
                    </label>
                    {form.logoUrl ? (
                      <img src={form.logoUrl} alt="Logo preview" className="h-10 w-10 rounded object-contain border bg-white" />
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <label className="text-[11px] font-medium text-[#615d59] block mb-1.5">Enabled OPD Modules</label>
                <div className="flex flex-wrap gap-2">
                  {MODULE_CATALOG.map((m) => {
                    const active = form.enabledModules.includes(m.key);
                    return (
                      <button
                        key={m.key}
                        type="button"
                        onClick={() =>
                          setForm((f) => ({
                            ...f,
                            enabledModules: active
                              ? f.enabledModules.filter((k) => k !== m.key)
                              : [...f.enabledModules, m.key],
                          }))
                        }
                        className={`rounded-full px-3 py-1 text-[12px] font-medium border transition ${
                          active
                            ? 'border-[#0075de] bg-[#e6f3fe] text-[#0075de]'
                            : 'border-black/[0.1] bg-white text-[#707070]'
                        }`}
                      >
                        {m.label}
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>

            <div className="rounded-xl border border-black/[0.08] bg-[#fafaf9] p-4 space-y-3">
              <p className="text-[12px] font-semibold uppercase tracking-wider text-[#615d59]">
                2. Primary Doctor Details & Login Credentials
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                <Input
                  placeholder="Doctor Name *"
                  value={form.doctorName}
                  onChange={(e) => setForm({ ...form, doctorName: e.target.value })}
                  required
                />
                <Input
                  placeholder="Specialty (e.g. General Physician)"
                  value={form.doctorSpecialty}
                  onChange={(e) => setForm({ ...form, doctorSpecialty: e.target.value })}
                />
                <Input
                  type="number"
                  placeholder="OPD Fee (INR)"
                  value={form.doctorFee}
                  onChange={(e) => setForm({ ...form, doctorFee: Number(e.target.value) })}
                />
              </div>
              <div className="grid gap-3 sm:grid-cols-2">
                <Input
                  type="email"
                  placeholder="Doctor Login Email *"
                  value={form.doctorEmail}
                  onChange={(e) => setForm({ ...form, doctorEmail: e.target.value })}
                  required
                />
                <Input
                  type="password"
                  placeholder="Doctor Password (min 6 chars) *"
                  value={form.doctorPassword}
                  onChange={(e) => setForm({ ...form, doctorPassword: e.target.value })}
                  required
                />
              </div>
            </div>

            <div className="rounded-xl border border-black/[0.08] bg-[#fafaf9] p-4 space-y-4">
              <div className="flex items-center justify-between">
                <p className="text-[12px] font-semibold uppercase tracking-wider text-[#615d59]">
                  3. Receptionists & Aligned Permissions ({receptionists.length})
                </p>
                <Button
                  type="button"
                  size="sm"
                  variant="subtle"
                  onClick={() => setReceptionists((prev) => [...prev, makeReceptionist('FRONT_DESK')])}
                >
                  <UserPlus className="h-3.5 w-3.5" />
                  Add Receptionist
                </Button>
              </div>

              {receptionists.map((rec, idx) => (
                <div key={idx} className="rounded-lg border border-black/[0.08] bg-white p-3 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[13px] font-semibold">Receptionist #{idx + 1}</span>
                    {receptionists.length > 1 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => setReceptionists((prev) => prev.filter((_, i) => i !== idx))}
                      >
                        <Trash2 className="h-3.5 w-3.5 text-[#b64400]" />
                      </Button>
                    ) : null}
                  </div>

                  <div className="grid gap-2 sm:grid-cols-3">
                    <Input
                      placeholder="Full Name *"
                      value={rec.name}
                      onChange={(e) =>
                        setReceptionists((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, name: e.target.value } : r))
                        )
                      }
                      required
                    />
                    <Input
                      type="email"
                      placeholder="Login Email *"
                      value={rec.email}
                      onChange={(e) =>
                        setReceptionists((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, email: e.target.value } : r))
                        )
                      }
                      required
                    />
                    <Input
                      type="password"
                      placeholder="Password (min 6) *"
                      value={rec.password}
                      onChange={(e) =>
                        setReceptionists((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, password: e.target.value } : r))
                        )
                      }
                      required
                    />
                  </div>

                  <div className="flex items-center justify-between gap-2">
                    <div className="flex-1">
                      <label className="text-[11px] font-medium text-[#615d59] block mb-1">
                        Permission Profile Preset
                      </label>
                      <select
                        className="h-9 w-full rounded-[8px] border border-black/[0.12] bg-[#fafaf9] px-2.5 text-[12px]"
                        value={rec.preset}
                        onChange={(e) => {
                          const preset = e.target.value as 'SENIOR_RECEPTIONIST' | 'FRONT_DESK' | 'BILLING_DESK';
                          setReceptionists((prev) =>
                            prev.map((r, i) =>
                              i === idx
                                ? {
                                    ...r,
                                    preset,
                                    permissions: RECEPTIONIST_PRESETS[preset].permissions.map((p) => ({ ...p })),
                                  }
                                : r
                            )
                          );
                        }}
                      >
                        {Object.entries(RECEPTIONIST_PRESETS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setReceptionists((prev) =>
                          prev.map((r, i) => (i === idx ? { ...r, showMatrix: !r.showMatrix } : r))
                        )
                      }
                      className="mt-5 text-[12px] font-medium text-[#0075de] hover:underline"
                    >
                      {rec.showMatrix ? 'Hide matrix' : 'Customize'}
                    </button>
                  </div>

                  {rec.showMatrix ? (
                    <div className="overflow-x-auto">
                      <table className="w-full text-[12px]">
                        <thead>
                          <tr className="border-b text-[#707070]">
                            <th className="py-1 text-left font-medium">Module</th>
                            <th className="py-1 text-center font-medium">Read</th>
                            <th className="py-1 text-center font-medium">Create</th>
                            <th className="py-1 text-center font-medium">Update</th>
                            <th className="py-1 text-center font-medium">Delete</th>
                          </tr>
                        </thead>
                        <tbody>
                          {rec.permissions.map((p) => {
                            const modLabel = MODULE_CATALOG.find((m) => m.key === p.moduleKey)?.label ?? p.moduleKey;
                            return (
                              <tr key={p.moduleKey} className="border-b border-black/[0.04]">
                                <td className="py-1.5 text-[#111111]">{modLabel}</td>
                                {(['canRead', 'canCreate', 'canUpdate', 'canDelete'] as const).map((field) => (
                                  <td key={field} className="py-1.5 text-center">
                                    <input
                                      type="checkbox"
                                      checked={p[field]}
                                      onChange={(e) =>
                                        updateReceptionistPerm(idx, p.moduleKey, field, e.target.checked)
                                      }
                                      className="h-4 w-4 accent-[#0075de]"
                                    />
                                  </td>
                                ))}
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  ) : null}
                </div>
              ))}
            </div>

            {formError ? <p className="text-[13px] text-[#b64400]">{formError}</p> : null}

            <div className="flex justify-end gap-2">
              <Button type="button" variant="subtle" onClick={() => setNewOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={createMutation.isPending}>
                {createMutation.isPending ? 'Creating Hospital & Staff…' : 'Create Hospital & Activate Login'}
              </Button>
            </div>
          </form>
        </DialogContent>
      </Dialog>

      <Sheet open={Boolean(selected)} onOpenChange={(o) => !o && setSelectedId(null)}>
        <SheetContent className="sm:max-w-xl overflow-y-auto">
          {selected && (
            <>
              <SheetHeader>
                <div className="flex items-center gap-3">
                  {selected.logoUrl ? (
                    <img
                      src={selected.logoUrl}
                      alt={selected.name}
                      className="h-10 w-10 rounded-lg border object-contain bg-white p-0.5"
                    />
                  ) : null}
                  <div>
                    <SheetTitle>{selected.name}</SheetTitle>
                    <SheetDescription>
                      /book/{selected.slug} · {selected.plan} · {selected._count.patients} patients · {selected._count.queueTokens} tokens
                    </SheetDescription>
                  </div>
                </div>
              </SheetHeader>

              <Tabs defaultValue="subscription" className="mt-6">
                <TabsList className="w-full justify-start">
                  <TabsTrigger value="subscription">Subscription & Modules</TabsTrigger>
                  <TabsTrigger value="staff">Staff & Permissions</TabsTrigger>
                  <TabsTrigger value="branding">Branding</TabsTrigger>
                </TabsList>

                <TabsContent value="subscription" className="mt-4 space-y-5">
                  <div className="flex flex-wrap gap-2">
                    <Button
                      size="sm"
                      variant={selected.status === 'ACTIVE' ? 'danger' : 'primary'}
                      onClick={() =>
                        patchMutation.mutate({
                          clinicId: selected.id,
                          status: selected.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE',
                        })
                      }
                    >
                      <Power className="h-3.5 w-3.5" />
                      {selected.status === 'ACTIVE' ? 'Suspend' : 'Activate'}
                    </Button>
                    <Button
                      size="sm"
                      variant="subtle"
                      onClick={() => patchMutation.mutate({ clinicId: selected.id, extendDays: 30 })}
                    >
                      <RefreshCw className="h-3.5 w-3.5" />
                      Renew +30d
                    </Button>
                    <select
                      aria-label="Subscription plan"
                      className="h-9 rounded-[8px] border border-black/[0.12] px-3 text-[13px]"
                      value={selected.plan}
                      onChange={(e) =>
                        patchMutation.mutate({ clinicId: selected.id, plan: e.target.value })
                      }
                    >
                      <option value="BASIC">BASIC</option>
                      <option value="PRO">PRO</option>
                      <option value="ULTRA">ULTRA</option>
                    </select>
                  </div>

                  <div className="space-y-2.5">
                    <p className="text-[12px] font-medium uppercase tracking-wider text-[#707070]">
                      Enabled OPD Modules
                    </p>
                    {MODULE_CATALOG.map((mod) => {
                      const current = selected.modules.find((m) => m.moduleKey === mod.key);
                      const enabled = current?.enabled ?? false;
                      return (
                        <div
                          key={mod.key}
                          className="flex items-center justify-between rounded-[10px] border border-black/[0.08] bg-white p-3"
                        >
                          <div>
                            <div className="text-[14px] font-medium">{mod.label}</div>
                            <div className="text-[12px] text-[#707070]">{mod.description}</div>
                          </div>
                          <Switch
                            aria-label={`${mod.label} module`}
                            checked={enabled}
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
                </TabsContent>

                <TabsContent value="staff" className="mt-4 space-y-5">
                  <div className="space-y-3">
                    {selected.users.map((u) => (
                      <div key={u.id} className="rounded-[10px] border border-black/[0.08] bg-white p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <div>
                            <div className="text-[14px] font-semibold">{u.name}</div>
                            <div className="text-[12px] text-[#707070]">{u.email}</div>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant={u.role === 'DOCTOR' ? 'blue' : 'neutral'}>{u.role}</Badge>
                            <Switch
                              aria-label={`Toggle ${u.name} active status`}
                              checked={u.isActive}
                              onCheckedChange={(checked) =>
                                patchMutation.mutate({
                                  clinicId: selected.id,
                                  toggleUser: { userId: u.id, isActive: checked },
                                })
                              }
                            />
                          </div>
                        </div>

                        {u.role === 'RECEPTIONIST' ? (
                          <div className="border-t pt-2">
                            <p className="text-[11px] font-medium text-[#615d59] mb-1 flex items-center gap-1">
                              <ShieldCheck className="h-3.5 w-3.5 text-[#0075de]" />
                              Per-Receptionist Permissions
                            </p>
                            <div className="grid grid-cols-2 gap-1.5 text-[11px]">
                              {MODULE_CATALOG.map((m) => {
                                const perm = u.userPermissions.find((p) => p.moduleKey === m.key) ?? {
                                  moduleKey: m.key,
                                  canRead: m.key !== 'SETTINGS',
                                  canCreate: m.key !== 'SETTINGS',
                                  canUpdate: m.key !== 'SETTINGS',
                                  canDelete: false,
                                };
                                return (
                                  <label
                                    key={m.key}
                                    className="flex items-center justify-between rounded border border-black/[0.06] px-2 py-1"
                                  >
                                    <span>{m.label}</span>
                                    <input
                                      type="checkbox"
                                      checked={perm.canRead && perm.canUpdate}
                                      onChange={(e) => {
                                        const on = e.target.checked;
                                        const nextPerms = MODULE_CATALOG.map((mc) => {
                                          const existing = u.userPermissions.find((p) => p.moduleKey === mc.key) ?? {
                                            moduleKey: mc.key,
                                            canRead: mc.key !== 'SETTINGS',
                                            canCreate: mc.key !== 'SETTINGS',
                                            canUpdate: mc.key !== 'SETTINGS',
                                            canDelete: false,
                                          };
                                          return mc.key === m.key
                                            ? {
                                                moduleKey: mc.key,
                                                canRead: on,
                                                canCreate: on,
                                                canUpdate: on,
                                                canDelete: false,
                                              }
                                            : {
                                                moduleKey: mc.key,
                                                canRead: existing.canRead,
                                                canCreate: existing.canCreate,
                                                canUpdate: existing.canUpdate,
                                                canDelete: existing.canDelete,
                                              };
                                        });
                                        patchMutation.mutate({
                                          clinicId: selected.id,
                                          updateUserPermissions: { userId: u.id, permissions: nextPerms },
                                        });
                                      }}
                                      className="h-3.5 w-3.5 accent-[#0075de]"
                                    />
                                  </label>
                                );
                              })}
                            </div>
                          </div>
                        ) : null}
                      </div>
                    ))}
                  </div>

                  <div className="rounded-[10px] border border-black/[0.08] bg-[#fafaf9] p-3 space-y-2.5">
                    <p className="text-[12px] font-semibold">Add Receptionist to {selected.name}</p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Input
                        placeholder="Name"
                        value={newRec.name}
                        onChange={(e) => setNewRec({ ...newRec, name: e.target.value })}
                      />
                      <Input
                        type="email"
                        placeholder="Login Email"
                        value={newRec.email}
                        onChange={(e) => setNewRec({ ...newRec, email: e.target.value })}
                      />
                      <Input
                        type="password"
                        placeholder="Password"
                        value={newRec.password}
                        onChange={(e) => setNewRec({ ...newRec, password: e.target.value })}
                      />
                      <select
                        className="h-10 rounded-[8px] border border-black/[0.12] bg-white px-2 text-[12px]"
                        value={newRec.preset}
                        onChange={(e) => {
                          const preset = e.target.value as 'SENIOR_RECEPTIONIST' | 'FRONT_DESK' | 'BILLING_DESK';
                          setNewRec({
                            ...newRec,
                            preset,
                            permissions: RECEPTIONIST_PRESETS[preset].permissions.map((p) => ({ ...p })),
                          });
                        }}
                      >
                        {Object.entries(RECEPTIONIST_PRESETS).map(([k, v]) => (
                          <option key={k} value={k}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <Button
                      size="sm"
                      disabled={!newRec.name || !newRec.email || newRec.password.length < 6}
                      onClick={() => {
                        patchMutation.mutate({
                          clinicId: selected.id,
                          addReceptionist: {
                            name: newRec.name,
                            email: newRec.email,
                            password: newRec.password,
                            permissions: newRec.permissions,
                          },
                        });
                        setNewRec(makeReceptionist('FRONT_DESK'));
                      }}
                    >
                      <UserPlus className="h-3.5 w-3.5" />
                      Add & Enable Login
                    </Button>
                  </div>
                </TabsContent>

                <TabsContent value="branding" className="mt-4 space-y-3">
                  <p className="text-[12px] text-[#707070]">
                    Upload a new hospital logo or update the invoice & booking accent color.
                  </p>
                  <label className="flex h-12 cursor-pointer items-center justify-center gap-2 rounded-[10px] border border-dashed border-black/[0.2] bg-[#fafaf9] px-4 text-[13px]">
                    <Upload className="h-4 w-4" />
                    <span>Upload Hospital Logo (PNG / JPG)</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      className="hidden"
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        if (f) {
                          readLogoFile(f, (url) =>
                            patchMutation.mutate({ clinicId: selected.id, branding: { logoUrl: url } })
                          );
                        }
                      }}
                    />
                  </label>
                  <div className="flex items-center gap-3">
                    <span className="text-[13px] text-[#615d59]">Brand Color:</span>
                    <input
                      type="color"
                      value={selected.brandColor || '#0075de'}
                      onChange={(e) =>
                        patchMutation.mutate({ clinicId: selected.id, branding: { brandColor: e.target.value } })
                      }
                      className="h-9 w-12 cursor-pointer rounded border"
                    />
                    <span className="font-mono text-[12px]">{selected.brandColor}</span>
                  </div>
                </TabsContent>
              </Tabs>
            </>
          )}
        </SheetContent>
      </Sheet>
    </AppShell>
  );
}
