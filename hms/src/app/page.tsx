import Link from 'next/link';
import { ArrowRight, Activity, ShieldCheck, Stethoscope, FileText } from 'lucide-react';
import { AnimatedIcon } from '@/components/ui/animated-icon';
import { buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';

export default function HomePage() {
  return (
    <div className="min-h-screen bg-[#f6f5f4] text-[#111111]">
      <header className="sticky top-0 z-40 h-16 border-b border-black/[0.08] bg-[#ffffff]/90 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-[1440px] items-center justify-between gap-3 px-4 sm:px-10">
          <span className="whitespace-nowrap text-[15px] font-semibold tracking-[-0.015em] text-[#000000] sm:text-[16px]">
            QueueFlow HMS
          </span>
          <div className="flex items-center gap-3 text-[13px] font-medium sm:gap-4 sm:text-[14px]">
            <Link href="/track/sanjeevani-hospital" className="whitespace-nowrap text-black/55 hover:text-black">
              Live Tracker
            </Link>
            <Link href="/book/sanjeevani-hospital" className="hidden whitespace-nowrap text-black/55 hover:text-black sm:inline">
              QR Self-Book
            </Link>
            <Link href="/login" className={buttonVariants({ size: 'sm' })}>
              Hospital Login
            </Link>
          </div>
        </div>
      </header>

      {/* Hero on #f6f5f4 Paper Warmth */}
      <section className="mx-auto max-w-[1120px] px-6 py-20 text-center">
        <h1 className="text-[48px] font-bold leading-[1.06] tracking-[-2.016px] text-[#000000] sm:text-[72px]">
          Where clinics{' '}
          <span className="inline-block rounded-full bg-[#ffb110] px-6 py-1 text-[#000000]">
            run
          </span>{' '}
          together.
        </h1>
        <p className="mx-auto mt-6 max-w-[620px] font-serif text-[18px] leading-[1.56] text-[#615d59]">
          Streamlined Hospital OPD Queue &amp; Booking — Super Admin hospital branding, role-aligned receptionists, online fee checkout, automatic WhatsApp links, and branded cash &amp; online invoices.
        </p>
        <div className="mt-8 flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/login"
            className="inline-flex h-12 items-center gap-2 rounded-[10px] bg-[#0075de] px-6 text-[15px] font-semibold text-white transition hover:bg-[#0062ba]"
          >
            Sign in to Workspace
            <AnimatedIcon icon={ArrowRight} motion="hover-nudge" className="h-4 w-4" />
          </Link>
          <Link
            href="/track/sanjeevani-hospital"
            className="inline-flex h-12 items-center gap-2 rounded-[10px] border border-black/[0.12] bg-white px-6 text-[15px] font-semibold text-[#111111] transition hover:bg-[#f6f5f4]"
          >
            View Live Patient Board
          </Link>
        </div>
      </section>

      {/* Accent & White Feature Grid */}
      <section className="mx-auto max-w-[1440px] px-6 pb-20 sm:px-10">
        <div className="grid gap-5 md:grid-cols-2 lg:grid-cols-4">
          <Card surface="white" className="flex flex-col justify-between">
            <div>
              <AnimatedIcon icon={Activity} className="h-6 w-6 text-[#0075de]" />
              <h2 className="mt-4 text-[22px] font-bold tracking-[-0.242px] text-[#000000]">
                10-Digit Recall
              </h2>
              <p className="mt-2 text-[16px] leading-[1.5] text-[#615d59]">
                Mobile numpad opens automatically; returning patients auto-fill from past DB records.
              </p>
            </div>
            <Link href="/book/sanjeevani-hospital" className="mt-5 text-[14px] font-medium text-[#0075de] hover:underline">
              Try QR check-in →
            </Link>
          </Card>

          <Card surface="marigold" className="flex flex-col justify-between">
            <div>
              <AnimatedIcon icon={Stethoscope} className="h-6 w-6 text-[#000000]" />
              <h2 className="mt-4 text-[22px] font-bold tracking-[-0.242px] text-[#000000]">
                OPD Queue &amp; Shifts
              </h2>
              <p className="mt-2 text-[16px] leading-[1.5] text-[#000000]/80">
                1-click walk-in tokens, doctor availability status, and Morning/Evening shift timings.
              </p>
            </div>
            <Link href="/login" className="mt-5 text-[14px] font-medium text-[#000000] hover:underline">
              Open Console →
            </Link>
          </Card>

          <Card surface="white" className="flex flex-col justify-between">
            <div>
              <AnimatedIcon icon={FileText} className="h-6 w-6 text-[#0075de]" />
              <h2 className="mt-4 text-[22px] font-bold tracking-[-0.242px] text-[#000000]">
                Instant Invoice PDF
              </h2>
              <p className="mt-2 text-[16px] leading-[1.5] text-[#615d59]">
                Itemized hospital PDF invoices with embedded UPI QR codes generated on demand.
              </p>
            </div>
            <Link href="/login" className="mt-5 text-[14px] font-medium text-[#0075de] hover:underline">
              Explore Billing →
            </Link>
          </Card>

          <Card surface="midnight" className="flex flex-col justify-between">
            <div>
              <AnimatedIcon icon={ShieldCheck} className="h-6 w-6 text-[#62aef0]" />
              <h2 className="mt-4 text-[22px] font-bold tracking-[-0.242px] text-[#ffffff]">
                Multi-Tenant RBAC
              </h2>
              <p className="mt-2 text-[16px] leading-[1.5] text-white/75">
                Super Admin toggles service modules per hospital; clinics manage role permissions.
              </p>
            </div>
            <Link href="/superadmin" className="mt-5 text-[14px] font-medium text-[#62aef0] hover:underline">
              Super Admin →
            </Link>
          </Card>
        </div>
      </section>
    </div>
  );
}
