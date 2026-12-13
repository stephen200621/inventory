import Link from 'next/link';
import { ArrowLeft, ShieldOff } from 'lucide-react';

export default function UnauthorizedPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#F6F6F6] px-4">
      <div className="max-w-md w-full bg-white rounded-md border border-[#E5E5E5] p-8 text-center">
        <div className="mx-auto mb-4 h-12 w-12 rounded-sm bg-[#0A0A0A] text-white flex items-center justify-center">
          <ShieldOff className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-extrabold uppercase tracking-tight text-[#0A0A0A] mb-2">
          ADMIN ACCESS REQUIRED
        </h1>
        <p className="text-xs text-neutral-600 mb-6 leading-relaxed">
          Your account is signed in with <strong>STAFF</strong> permissions. Admin KPIs, product
          pricing, user management, and audit logs are restricted to administrators.
        </p>
        <Link
          href="/inventory"
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-extrabold uppercase tracking-[0.1em] transition"
        >
          <ArrowLeft className="h-4 w-4" />
          RETURN TO INVENTORY
        </Link>
      </div>
    </div>
  );
}
