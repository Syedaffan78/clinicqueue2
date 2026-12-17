'use client';

import { Command } from 'cmdk';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  Activity,
  BarChart3,
  CreditCard,
  LayoutGrid,
  Search,
  Settings,
  Shield,
  Stethoscope,
  Users,
} from 'lucide-react';
import { AnimatedIcon } from '@/components/ui/animated-icon';

interface PaletteItem {
  label: string;
  href: string;
  moduleKey?: string;
}

const ITEMS: Array<PaletteItem & { icon: typeof Activity }> = [
  { label: 'Role Workspace Dashboard', href: '/app/dashboard', icon: LayoutGrid },
  { label: 'OPD Queue & Reception Desk', href: '/app/desk', moduleKey: 'OPD_QUEUE', icon: Activity },
  { label: 'Doctor OPD Queue', href: '/app/doctor', moduleKey: 'OPD_QUEUE', icon: Stethoscope },
  { label: 'Patient Master Registry', href: '/app/patients', moduleKey: 'PATIENT_MASTER', icon: Users },
  { label: 'OPD Billing & Invoices', href: '/app/billing', moduleKey: 'OPD_BILLING', icon: CreditCard },
  { label: 'Queue & Revenue Analytics', href: '/app/analytics', moduleKey: 'OPD_QUEUE', icon: BarChart3 },
  { label: 'Hospital Branding & Shifts', href: '/app/settings', moduleKey: 'SETTINGS', icon: Settings },
];

export function CommandPalette({
  allowedModules,
  isSuperAdmin = false,
}: {
  allowedModules: string[];
  isSuperAdmin?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setOpen((v) => !v);
      } else if (e.key === 'Escape') {
        setOpen(false);
      }
    };
    const onOpen = () => setOpen(true);
    window.addEventListener('keydown', onKey);
    window.addEventListener('open-command-palette', onOpen);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('open-command-palette', onOpen);
    };
  }, []);

  if (!open) return null;

  const visible = isSuperAdmin
    ? [{ label: 'Super Admin Console', href: '/superadmin', icon: Shield }]
    : ITEMS.filter((i) => !i.moduleKey || allowedModules.includes(i.moduleKey));

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-[#1d1d1f]/25 pt-24 backdrop-blur-sm"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-[28px] bg-[#ffffff] p-4"
        onClick={(e) => e.stopPropagation()}
      >
        <Command label="Quick Jump">
          <div className="flex items-center gap-3 border-b border-[#d6d6d6]/60 px-3 pb-3">
            <AnimatedIcon icon={Search} className="h-4 w-4 text-[#707070]" motion="none" />
            <Command.Input
              autoFocus
              placeholder="Jump to module or workflow..."
              className="w-full bg-transparent text-[17px] text-[#1d1d1f] placeholder:text-[#707070] focus:outline-none"
            />
          </div>
          <Command.List className="mt-2 max-h-72 overflow-y-auto">
            <Command.Empty className="px-3 py-6 text-center text-[14px] text-[#707070]">
              No matching module.
            </Command.Empty>
            {visible.map((item) => (
              <Command.Item
                key={item.href}
                onSelect={() => {
                  setOpen(false);
                  router.push(item.href);
                }}
                className="group flex cursor-pointer items-center gap-3 rounded-[16px] px-3 py-3 text-[15px] text-[#1d1d1f] aria-selected:bg-[#f5f5f7]"
              >
                <AnimatedIcon icon={item.icon} className="h-4 w-4 text-[#0071e3]" />
                <span>{item.label}</span>
              </Command.Item>
            ))}
          </Command.List>
        </Command>
      </div>
    </div>
  );
}
