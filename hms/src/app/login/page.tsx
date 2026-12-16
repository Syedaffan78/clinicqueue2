'use client';

import { useState } from 'react';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Lock } from 'lucide-react';
import { AnimatedIcon } from '@/components/ui/animated-icon';
import { Button } from '@/components/ui/button';
import { Card, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';

const DEMO_ACCOUNTS = [
  { label: 'Super Admin', email: 'superadmin@queueflow.hms', pass: 'SuperAdmin@1234' },
  { label: 'Hospital Admin', email: 'admin@sanjeevani.hms', pass: 'Demo@1234' },
  { label: 'Doctor', email: 'dr.meera@sanjeevani.hms', pass: 'Demo@1234' },
  { label: 'Reception (Senior)', email: 'desk@sanjeevani.hms', pass: 'Demo@1234' },
  { label: 'Reception (Counter 2)', email: 'desk2@sanjeevani.hms', pass: 'Demo@1234' },
];

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');
    setLoading(true);
    const res = await signIn('credentials', {
      email,
      password,
      redirect: false,
    });
    setLoading(false);
    if (res?.error) {
      setError(
        res.error === 'Configuration'
          ? 'Server/database connection error. Ensure DATABASE_URL is reachable and schema is pushed.'
          : 'Invalid email or password. Please check your credentials.'
      );
      return;
    }
    const me = await fetch('/api/permissions/me').then((r) => r.json()).catch(() => null);
    if (me?.user?.role === 'SUPER_ADMIN') {
      router.push('/superadmin');
    } else {
      router.push('/app/dashboard');
    }
  }

  return (
    <div className="flex min-h-screen items-center justify-center bg-[#f6f5f4] px-4 py-12">
      <div className="w-full max-w-md space-y-5">
        <div className="text-center">
          <div className="mx-auto mb-3 inline-flex h-12 w-12 items-center justify-center rounded-[12px] border border-black/[0.08] bg-[#ffffff]">
            <AnimatedIcon icon={Lock} className="h-5 w-5 text-[#0075de]" />
          </div>
          <h1 className="text-[28px] font-bold tracking-[-0.02em] text-[#000000]">
            Sign in to QueueFlow
          </h1>
          <p className="mt-1 text-[15px] text-[#615d59]">
            Hospital staff and Super Admin workspace
          </p>
        </div>

        <Card surface="white">
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-[#111111]">Email</label>
              <Input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@hospital.hms"
              />
            </div>
            <div>
              <label className="mb-1.5 block text-[13px] font-medium text-[#111111]">Password</label>
              <Input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
              />
            </div>

            {error && (
              <p className="rounded-[8px] bg-[#e32d14]/10 px-3 py-2 text-[13px] font-medium text-[#e32d14]">
                {error}
              </p>
            )}

            <Button type="submit" className="w-full" disabled={loading}>
              {loading ? 'Signing in…' : 'Continue'}
              <AnimatedIcon icon={ArrowRight} motion="hover-nudge" className="h-4 w-4" />
            </Button>
          </form>
        </Card>

        <Card surface="white" className="p-5">
          <CardHeader className="pb-3">
            <CardTitle className="text-[15px]">Quick-Fill Role Accounts</CardTitle>
            <CardDescription className="text-[12px]">
              Select any role to test its tailored ERP workspace
            </CardDescription>
          </CardHeader>
          <div className="grid grid-cols-2 gap-2">
            {DEMO_ACCOUNTS.map((acc) => (
              <button
                key={acc.email}
                type="button"
                onClick={() => {
                  setEmail(acc.email);
                  setPassword(acc.pass);
                }}
                className="rounded-[8px] border border-black/[0.08] bg-[#f6f5f4] px-3 py-2 text-left text-[12px] text-[#111111] transition-colors hover:bg-[#e6f3fe] cursor-pointer"
              >
                <div className="font-semibold">{acc.label}</div>
                <div className="truncate text-[#757575]">{acc.email}</div>
              </button>
            ))}
          </div>
        </Card>
      </div>
    </div>
  );
}
