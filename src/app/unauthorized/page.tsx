import Link from 'next/link';
import TiltCard3D from '@/components/TiltCard3D';
import { ArrowLeft, ShieldOff } from 'lucide-react';

export default function UnauthorizedPage() {
  return (
    <div className="min-h-screen flex items-center justify-center px-4">
      <TiltCard3D className="max-w-md w-full bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] p-8 text-center animate-fade-up">
        <div className="mx-auto mb-4 h-12 w-12 rounded-2xl bg-[#FDE8E8] border border-[#B91C1C]/25 text-[#B91C1C] flex items-center justify-center">
          <ShieldOff className="h-5 w-5" />
        </div>
        <h1 className="text-xl font-bold tracking-tight text-[#1C1917] mb-2">
          Admin Access Required
        </h1>
        <p className="text-xs text-[#78716C] mb-6 leading-relaxed">
          Your account is signed in with <strong className="text-[#1C1917]">Staff</strong>{' '}
          permissions. Admin KPIs, product pricing, user management, and audit logs are restricted
          to administrators.
        </p>
        <Link
          href="/inventory"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] text-xs font-semibold shadow-[0_6px_18px_rgba(24,24,27,0.16)] hover:-translate-y-0.5 transition"
        >
          <ArrowLeft className="h-4 w-4" />
          Return to Inventory
        </Link>
      </TiltCard3D>
    </div>
  );
}
