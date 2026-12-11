import Link from 'next/link';
import { ShieldOff, ArrowLeft } from 'lucide-react';

export default function UnauthorizedPage() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 px-4">
      <div className="max-w-md w-full bg-white rounded-2xl border border-slate-200 shadow-sm p-8 text-center">
        <div className="mx-auto mb-4 h-12 w-12 rounded-full bg-rose-100 text-rose-600 flex items-center justify-center">
          <ShieldOff className="h-6 w-6" />
        </div>
        <h1 className="text-xl font-bold text-slate-900 mb-2">Administrator Access Required</h1>
        <p className="text-sm text-slate-600 mb-6">
          Your account is signed in with <strong>Staff</strong> permissions. Admin dashboards,
          product pricing, user management, and audit logs are restricted to administrators.
        </p>
        <Link
          href="/inventory"
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-teal-600 hover:bg-teal-700 text-white text-sm font-semibold transition"
        >
          <ArrowLeft className="h-4 w-4" />
          Return to Inventory
        </Link>
      </div>
    </div>
  );
}
