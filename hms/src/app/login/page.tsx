'use client';

import { useState } from 'react';
import Link from 'next/link';
import { signIn } from 'next-auth/react';
import { useRouter } from 'next/navigation';
import { ArrowRight, Eye, EyeOff } from 'lucide-react';
import { AnimatedIcon, AnimatedIconSwap } from '@/components/ui/animated-icon';
import { Button } from '@/components/ui/button';
import { ClinicMascot } from '@/components/ui/clinic-mascot';
import { Input } from '@/components/ui/input';
import { isValidEmail } from '@/lib/domain';

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPass, setShowPass] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError('');

    const cleanEmail = email.trim().toLowerCase();
    if (!isValidEmail(cleanEmail)) {
      setError('Enter a valid hospital staff email address.');
      return;
    }
    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }

    setLoading(true);
    const res = await signIn('credentials', {
      email: cleanEmail,
      password,
      redirect: false,
    });
    setLoading(false);

    if (res?.error) {
      setError(
        res.error === 'Configuration'
          ? 'Server connection error. Ensure database is reachable.'
          : 'Invalid email or password.'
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
    <div className="flex min-h-screen flex-col justify-between bg-[var(--color-paper-warmth)] px-4 py-8 text-[var(--color-charcoal)]">
      {/* Minimal Top Bar */}
      <header className="mx-auto flex w-full max-w-[1080px] items-center justify-between">
        <Link
          href="/"
          className="flex items-center gap-2 text-[15px] font-semibold tracking-[-0.015em] text-[var(--color-ink-black)]"
        >
          <span className="flex h-7 w-7 items-center justify-center rounded-lg bg-[var(--color-notion-blue)] text-[12px] font-bold text-white">
            QF
          </span>
          QueueFlow
        </Link>
        <Link
          href="/track"
          className="text-[13px] font-medium text-[var(--color-graphite)] transition hover:text-[var(--color-ink-black)]"
        >
          Live Queue Board →
        </Link>
      </header>

      {/* Centered Apple / Frappe Minimal Sign-In */}
      <main className="mx-auto w-full max-w-[380px] py-12">
        <div className="mb-8 text-center">
          <ClinicMascot mood="wave" size="md" className="mx-auto mb-3" />
          <h1 className="text-[26px] font-semibold tracking-[-0.025em] text-[var(--color-ink-black)]">
            Sign in to QueueFlow
          </h1>
          <p className="mt-1.5 text-[14px] text-[var(--color-graphite)]">
            Direct workspace sign-in for all hospitals &amp; Super Admin
          </p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="login-email"
              className="block text-[13px] font-medium text-[var(--color-charcoal)]"
            >
              Work Email
            </label>
            <Input
              id="login-email"
              type="email"
              autoFocus
              autoComplete="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@hospital.hms"
              className="h-11 bg-[var(--color-pure-white)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="login-password"
              className="block text-[13px] font-medium text-[var(--color-charcoal)]"
            >
              Password
            </label>
            <div className="relative">
              <Input
                id="login-password"
                type={showPass ? 'text' : 'password'}
                autoComplete="current-password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="h-11 bg-[var(--color-pure-white)] pr-10"
              />
              <button
                type="button"
                onClick={() => setShowPass((v) => !v)}
                aria-label={showPass ? 'Hide password' : 'Show password'}
                className="absolute right-2.5 top-2 inline-flex h-7 w-7 items-center justify-center rounded text-[var(--color-stone)] transition hover:text-[var(--color-charcoal)] cursor-pointer"
              >
                <AnimatedIconSwap
                  active={showPass}
                  iconA={Eye}
                  iconB={EyeOff}
                  className="h-4 w-4"
                />
              </button>
            </div>
          </div>

          {error && (
            <p
              role="alert"
              className="rounded-[8px] bg-[#e32d14]/10 px-3 py-2 text-[13px] font-medium text-[var(--color-vermillion)]"
            >
              {error}
            </p>
          )}

          <Button
            type="submit"
            className="h-11 w-full text-[14px] font-semibold"
            disabled={loading}
          >
            {loading ? 'Signing in…' : 'Continue'}
            <AnimatedIcon icon={ArrowRight} motion="hover-nudge" className="h-4 w-4" />
          </Button>
        </form>

        <p className="mt-6 text-center text-[12px] text-[var(--color-stone)]">
          Automatically routes you to your hospital&apos;s OPD workspace.
          <br />
          Forgot password? Ask your Super Admin to reset it.
        </p>
      </main>

      <footer className="text-center text-[12px] text-[var(--color-stone)]">
        QueueFlow HMS · Multi-Hospital OPD
      </footer>
    </div>
  );
}
