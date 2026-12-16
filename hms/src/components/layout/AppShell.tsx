'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { usePathname } from 'next/navigation';
import { signOut } from 'next-auth/react';
import { useQuery } from '@tanstack/react-query';
import {
  Activity,
  Command as CommandIcon,
  CreditCard,
  LayoutGrid,
  LogOut,
  Menu,
  Settings,
  Shield,
  Stethoscope,
  Users,
} from 'lucide-react';
import { AnimatedIcon } from '@/components/ui/animated-icon';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Sheet, SheetContent, SheetHeader, SheetTitle } from '@/components/ui/sheet';
import { CommandPalette } from '@/components/layout/CommandPalette';
import { cn } from '@/lib/utils';

interface MeResponse {
  user: { name: string; email: string; role: string; clinicId: string | null; clinicSlug: string | null };
  clinic: { name: string; slug: string; plan: string; logoUrl?: string; brandColor?: string } | null;
  permissions: Array<{ moduleKey: string; canRead: boolean }>;
}

const NAV_LINKS = [
  { href: '/app/dashboard', label: 'Workspace', moduleKey: null, icon: LayoutGrid },
  { href: '/app/desk', label: 'Queue Desk', moduleKey: 'OPD_QUEUE', icon: Activity },
  { href: '/app/doctor', label: 'Doctor OPD', moduleKey: 'OPD_QUEUE', icon: Stethoscope },
  { href: '/app/patients', label: 'Patients', moduleKey: 'PATIENT_MASTER', icon: Users },
  { href: '/app/billing', label: 'Billing', moduleKey: 'OPD_BILLING', icon: CreditCard },
  { href: '/app/settings', label: 'Settings', moduleKey: 'SETTINGS', icon: Settings },
];

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [mobileOpen, setMobileOpen] = useState(false);
  const { data } = useQuery<MeResponse>({
    queryKey: ['me-permissions'],
    queryFn: async () => {
      const res = await fetch('/api/permissions/me');
      if (!res.ok) throw new Error('Unauthorized');
      return res.json();
    },
  });

  const allowedModules = (data?.permissions ?? [])
    .filter((p) => p.canRead)
    .map((p) => p.moduleKey);

  const isSuperAdmin = data?.user.role === 'SUPER_ADMIN';

  useEffect(() => {
    const mq = window.matchMedia('(min-width: 768px)');
    const handleChange = () => {
      if (mq.matches) setMobileOpen(false);
    };
    handleChange();
    mq.addEventListener('change', handleChange);
    return () => mq.removeEventListener('change', handleChange);
  }, []);

  return (
    <div className="min-h-screen bg-[#f6f5f4] text-[#111111]">
      <CommandPalette allowedModules={allowedModules} isSuperAdmin={isSuperAdmin} />

      <header className="sticky top-0 z-40 h-16 border-b border-black/[0.08] bg-[#ffffff]/90 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between px-4 sm:px-8">
          <div className="flex items-center gap-3 sm:gap-6">
            <Button
              variant="subtle"
              size="icon"
              className="md:hidden h-9 w-9"
              aria-label="Open navigation menu"
              onClick={() => setMobileOpen(true)}
            >
              <Menu className="h-4 w-4" />
            </Button>
            <Link
              href={isSuperAdmin ? '/superadmin' : '/app/dashboard'}
              className="flex items-center gap-2.5 text-[15px] font-semibold tracking-[-0.015em] text-[#000000]"
            >
              {data?.clinic?.logoUrl ? (
                <img
                  src={data.clinic.logoUrl}
                  alt={data.clinic.name}
                  className="h-8 w-8 rounded-lg object-contain border border-black/[0.08] bg-white p-0.5"
                />
              ) : null}
              <span>{data?.clinic?.name ?? 'QueueFlow OPD'}</span>
            </Link>

            <nav className="hidden items-center gap-1 md:flex">
              {isSuperAdmin ? (
                <Link
                  href="/superadmin"
                  className={cn(
                    'group inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[14px] font-medium transition-colors',
                    pathname.startsWith('/superadmin')
                      ? 'bg-[#e6f3fe] text-[#0075de]'
                      : 'text-black/55 hover:text-black'
                  )}
                >
                  <AnimatedIcon icon={Shield} className="h-4 w-4" />
                  Super Admin
                </Link>
              ) : (
                NAV_LINKS.filter((l) => !l.moduleKey || allowedModules.includes(l.moduleKey)).map((l) => {
                  const active = pathname.startsWith(l.href);
                  return (
                    <Link
                      key={l.href}
                      href={l.href}
                      className={cn(
                        'group inline-flex items-center gap-1.5 rounded-[8px] px-3 py-1.5 text-[14px] font-medium transition-colors',
                        active
                          ? 'bg-[#e6f3fe] text-[#0075de]'
                          : 'text-black/55 hover:text-black'
                      )}
                    >
                      <AnimatedIcon icon={l.icon} className="h-4 w-4" />
                      {l.label}
                    </Link>
                  );
                })
              )}
            </nav>
          </div>

          <div className="flex items-center gap-2.5">
            {data?.clinic && (
              <Badge variant="marigold" className="hidden sm:inline-flex">
                {data.clinic.plan}
              </Badge>
            )}
            {data?.user.role && (
              <Badge variant="neutral" className="hidden sm:inline-flex">
                {data.user.role.replace('_', ' ')}
              </Badge>
            )}
            <button
              type="button"
              aria-label="Open command palette"
              onClick={() => window.dispatchEvent(new CustomEvent('open-command-palette'))}
              className="hidden items-center gap-1 rounded-[8px] border border-black/[0.08] bg-[#f6f5f4] px-2.5 py-1 text-[12px] text-[#615d59] hover:bg-[#e6f3fe] hover:text-[#0075de] cursor-pointer lg:inline-flex"
            >
              <CommandIcon className="h-3 w-3" />K
            </button>
            <Button
              variant="subtle"
              size="sm"
              onClick={() => signOut({ callbackUrl: '/login' })}
            >
              <AnimatedIcon icon={LogOut} className="h-3.5 w-3.5" />
              Sign out
            </Button>
          </div>
        </div>
      </header>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent className="max-w-xs">
          <SheetHeader>
            <SheetTitle>{data?.clinic?.name ?? 'QueueFlow HMS'}</SheetTitle>
          </SheetHeader>
          <nav className="flex flex-col gap-1.5">
            {isSuperAdmin ? (
              <Link
                href="/superadmin"
                onClick={() => setMobileOpen(false)}
                className="flex min-h-[44px] items-center gap-3 rounded-[8px] bg-[#e6f3fe] px-3.5 text-[15px] font-medium text-[#0075de]"
              >
                <Shield className="h-4 w-4" />
                Super Admin
              </Link>
            ) : (
              NAV_LINKS.filter((l) => !l.moduleKey || allowedModules.includes(l.moduleKey)).map((l) => {
                const active = pathname.startsWith(l.href);
                const Icon = l.icon;
                return (
                  <Link
                    key={l.href}
                    href={l.href}
                    onClick={() => setMobileOpen(false)}
                    className={cn(
                      'flex min-h-[44px] items-center gap-3 rounded-[8px] px-3.5 text-[15px] font-medium transition-colors',
                      active ? 'bg-[#e6f3fe] text-[#0075de]' : 'text-[#111111] hover:bg-[#f6f5f4]'
                    )}
                  >
                    <Icon className="h-4 w-4" />
                    {l.label}
                  </Link>
                );
              })
            )}
          </nav>
        </SheetContent>
      </Sheet>

      <main className="mx-auto max-w-[1440px] px-4 py-8 sm:px-8">{children}</main>
    </div>
  );
}
