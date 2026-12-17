'use client';

import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Play, Stethoscope } from 'lucide-react';
import { AppShell } from '@/components/layout/AppShell';
import { AnimatedIcon } from '@/components/ui/animated-icon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { EmptyState } from '@/components/ui/empty-state';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { padToken } from '@/lib/domain';
import { useQueueStream } from '@/lib/use-queue-stream';

interface DoctorQueueResponse {
  dateKey: string;
  shift: string;
  doctors: Array<{ id: string; name: string; specialty: string; doctorState: string }>;
  tokens: Array<{
    id: string;
    tokenNumber: number;
    status: string;
    doctorId: string;
    notes?: string;
    patient: { id: string; mrn: string; name: string; phone: string; age?: number | null; gender?: string };
  }>;
}

const DOC_STATES = [
  { value: 'in', label: 'In OPD' },
  { value: 'break', label: 'Break' },
  { value: 'paused', label: 'Paused' },
  { value: 'out', label: 'Out' },
] as const;

export default function DoctorOpdConsolePage() {
  const qc = useQueryClient();
  const [shift, setShift] = useState<'Morning' | 'Evening'>('Morning');

  useQueueStream({ queryKey: ['queue'] });

  const { data } = useQuery<DoctorQueueResponse>({
    queryKey: ['queue', shift],
    queryFn: async () => (await fetch(`/api/queue?shift=${shift}`, { cache: 'no-store' })).json(),
    refetchInterval: 15_000,
  });

  const doctor = data?.doctors?.[0];
  const tokens = (data?.tokens ?? []).filter((t) => !doctor || t.doctorId === doctor.id);
  const serving = tokens.find((t) => t.status === 'SERVING');
  const waiting = tokens.filter((t) => t.status === 'WAITING');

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
      qc.setQueryData<DoctorQueueResponse>(['queue', shift], (old) => {
        if (!old) return old;
        if (payload.action === 'DOCTOR_STATE') {
          return {
            ...old,
            doctors: old.doctors.map((d) =>
              d.id === payload.doctorId ? { ...d, doctorState: String(payload.doctorState) } : d
            ),
          };
        }
        if (payload.action === 'MARK_DONE') {
          return {
            ...old,
            tokens: old.tokens.map((t) => (t.id === payload.tokenId ? { ...t, status: 'DONE' } : t)),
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

  return (
    <AppShell>
      <div className="space-y-6 py-4">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <p className="text-[14px] text-[#707070]">
              {data?.dateKey ?? 'Today'} · {shift} Shift · Doctor OPD Queue
            </p>
            <h1 className="text-[32px] font-semibold tracking-[-0.02em] text-[#1d1d1f]">
              {doctor ? doctor.name : 'Doctor OPD'}
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="flex rounded-[10px] border border-black/[0.08] bg-white p-1">
              {(['Morning', 'Evening'] as const).map((s) => (
                <button
                  key={s}
                  onClick={() => setShift(s)}
                  className={`rounded-[7px] px-3 py-1.5 text-[13px] font-medium transition ${
                    shift === s ? 'bg-[#0075de] text-white' : 'text-[#615d59]'
                  }`}
                >
                  {s}
                </button>
              ))}
            </div>

            {doctor && (
              <div className="flex items-center gap-1 rounded-[10px] border border-black/[0.08] bg-white p-1">
                {DOC_STATES.map((st) => (
                  <button
                    key={st.value}
                    onClick={() =>
                      actionMutation.mutate({
                        action: 'DOCTOR_STATE',
                        doctorId: doctor.id,
                        doctorState: st.value,
                      })
                    }
                    className={`rounded-[6px] px-2.5 py-1 text-[12px] font-medium transition ${
                      doctor.doctorState === st.value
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
        </div>

        <Card surface="white" className="flex flex-wrap items-center justify-between gap-4">
          {serving ? (
            <div>
              <span className="text-[12px] font-semibold uppercase tracking-wider text-[#0075de]">
                Currently Inside
              </span>
              <div className="mt-1 flex items-baseline gap-3">
                <span className="text-[36px] font-bold tabular-nums text-[#111111]">
                  #{padToken(serving.tokenNumber)}
                </span>
                <span className="text-[18px] font-semibold">{serving.patient.name}</span>
                <span className="text-[13px] text-[#707070]">
                  {serving.patient.mrn}
                  {serving.patient.age ? ` · ${serving.patient.age}y` : ''}
                  {serving.patient.gender ? ` · ${serving.patient.gender}` : ''}
                </span>
              </div>
              {serving.notes ? (
                <p className="mt-1 text-[13px] text-[#615d59]">Note: {serving.notes}</p>
              ) : null}
            </div>
          ) : (
            <div className="flex items-center gap-3 text-[#707070]">
              <AnimatedIcon icon={Stethoscope} className="h-5 w-5" />
              <span>No patient currently inside. {waiting.length} waiting in queue.</span>
            </div>
          )}

          <div className="flex items-center gap-2">
            {serving && (
              <Button
                variant="subtle"
                onClick={() => actionMutation.mutate({ action: 'MARK_DONE', tokenId: serving.id })}
              >
                <CheckCircle2 className="h-4 w-4" />
                Complete Current
              </Button>
            )}
            {doctor && (
              <Button
                disabled={waiting.length === 0 || actionMutation.isPending}
                onClick={() => actionMutation.mutate({ action: 'CALL_NEXT', doctorId: doctor.id, shift })}
              >
                <Play className="h-4 w-4" />
                {serving ? `Done & Call Next (${waiting.length})` : `Call Next (${waiting.length})`}
              </Button>
            )}
          </div>
        </Card>

        <Card surface="white">
          <h2 className="mb-3 text-[16px] font-semibold">Waiting &amp; Completed Today</h2>
          {tokens.length === 0 ? (
            <EmptyState
              icon={Stethoscope}
              illustration="doctor"
              title="No OPD tokens for this shift yet"
              description="Tokens booked at reception or online will appear here in real time."
            />
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Token</TableHead>
                  <TableHead>Patient</TableHead>
                  <TableHead>Details</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {tokens.map((t) => (
                  <TableRow key={t.id}>
                    <TableCell className="font-mono font-semibold tabular-nums">
                      #{padToken(t.tokenNumber)}
                    </TableCell>
                    <TableCell className="font-medium">{t.patient.name}</TableCell>
                    <TableCell className="text-[12px] text-[#707070]">
                      {t.patient.mrn} · {t.patient.phone}
                      {t.notes ? ` · ${t.notes}` : ''}
                    </TableCell>
                    <TableCell>
                      <Badge
                        variant={
                          t.status === 'SERVING'
                            ? 'blue'
                            : t.status === 'DONE'
                            ? 'success'
                            : 'neutral'
                        }
                      >
                        {t.status}
                      </Badge>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </Card>
      </div>
    </AppShell>
  );
}
