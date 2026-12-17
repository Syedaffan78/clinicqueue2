import { NextRequest, NextResponse } from 'next/server';
import { db } from '@/lib/db';
import { computeAvgMins, todayKey } from '@/lib/domain';
import { requireTenantSession } from '@/lib/guard';
import { apiError } from '@/lib/http';

function buildDateRange(days: number, timeZone: string): string[] {
  const result: string[] = [];
  const now = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(now.getTime() - i * 86_400_000);
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).formatToParts(d);
    const y = parts.find((p) => p.type === 'year')?.value;
    const m = parts.find((p) => p.type === 'month')?.value;
    const day = parts.find((p) => p.type === 'day')?.value;
    result.push(y && m && day ? `${y}-${m}-${day}` : d.toISOString().slice(0, 10));
  }
  return result;
}

export async function GET(req: NextRequest) {
  try {
    const { clinicId } = await requireTenantSession('OPD_QUEUE', 'canRead');
    const daysParam = Number(req.nextUrl.searchParams.get('days') || '7');
    const days = [7, 14, 30].includes(daysParam) ? daysParam : 7;

    const clinic = await db.clinic.findUniqueOrThrow({
      where: { id: clinicId },
      select: { id: true, name: true, timezone: true },
    });

    const dateKeys = buildDateRange(days, clinic.timezone);
    const startKey = dateKeys[0] ?? todayKey(clinic.timezone);
    const startDate = new Date(`${startKey}T00:00:00.000Z`);

    const [tokens, invoices, doctors] = await Promise.all([
      db.queueToken.findMany({
        where: { clinicId, dateKey: { in: dateKeys } },
        select: {
          id: true,
          dateKey: true,
          shift: true,
          status: true,
          source: true,
          doctorId: true,
          calledAt: true,
          doneAt: true,
        },
      }),
      db.invoice.findMany({
        where: { clinicId, status: 'PAID', paidAt: { gte: startDate } },
        select: {
          total: true,
          paymentMethod: true,
          paidAt: true,
        },
      }),
      db.doctor.findMany({
        where: { clinicId, isActive: true },
        select: { id: true, name: true, specialty: true, defaultMins: true },
      }),
    ]);

    const totalTokens = tokens.length;
    const completedTokens = tokens.filter((t) => t.status === 'DONE').length;
    const completionRate = totalTokens > 0 ? Math.round((completedTokens / totalTokens) * 100) : 0;
    const avgWaitMins = computeAvgMins(tokens, doctors[0]?.defaultMins ?? 10);
    const totalRevenue = invoices.reduce((sum, inv) => sum + inv.total, 0);

    const dailyMap = new Map<string, { total: number; done: number; revenue: number }>();
    for (const k of dateKeys) {
      dailyMap.set(k, { total: 0, done: 0, revenue: 0 });
    }
    for (const t of tokens) {
      const entry = dailyMap.get(t.dateKey);
      if (entry) {
        entry.total += 1;
        if (t.status === 'DONE') entry.done += 1;
      }
    }
    for (const inv of invoices) {
      if (!inv.paidAt) continue;
      const key = inv.paidAt.toISOString().slice(0, 10);
      const entry = dailyMap.get(key);
      if (entry) entry.revenue += inv.total;
    }

    const dailyTrend = dateKeys.map((k) => {
      const item = dailyMap.get(k) ?? { total: 0, done: 0, revenue: 0 };
      return {
        dateKey: k,
        label: k.slice(5), // MM-DD
        ...item,
      };
    });

    const shiftSplit = {
      Morning: tokens.filter((t) => t.shift === 'Morning').length,
      Evening: tokens.filter((t) => t.shift === 'Evening').length,
    };

    const sourceSplit = {
      DESK: tokens.filter((t) => t.source === 'DESK').length,
      QR: tokens.filter((t) => t.source === 'QR').length,
      WHATSAPP: tokens.filter((t) => t.source === 'WHATSAPP').length,
    };

    const paymentSplit = {
      UPI: invoices.filter((i) => i.paymentMethod === 'UPI').reduce((s, i) => s + i.total, 0),
      CASH: invoices.filter((i) => i.paymentMethod === 'CASH').reduce((s, i) => s + i.total, 0),
      CARD: invoices.filter((i) => i.paymentMethod === 'CARD').reduce((s, i) => s + i.total, 0),
    };

    const doctorBreakdown = doctors.map((doc) => {
      const docTokens = tokens.filter((t) => t.doctorId === doc.id);
      return {
        id: doc.id,
        name: doc.name,
        specialty: doc.specialty,
        totalTokens: docTokens.length,
        completedTokens: docTokens.filter((t) => t.status === 'DONE').length,
      };
    });

    return NextResponse.json({
      clinicName: clinic.name,
      days,
      summary: {
        totalTokens,
        completedTokens,
        completionRate,
        avgWaitMins,
        totalRevenue,
      },
      dailyTrend,
      shiftSplit,
      sourceSplit,
      paymentSplit,
      doctorBreakdown,
    });
  } catch (err) {
    return apiError(err);
  }
}
