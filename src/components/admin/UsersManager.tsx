'use client';

import { useState } from 'react';
import type { Profile, UserRole } from '@/types/database';
import {
  CheckCircle2,
  Loader2,
  ShieldCheck,
  UserCheck,
  UserPlus,
  UserX,
  X,
} from 'lucide-react';

export default function UsersManager({
  initialUsers,
  currentUserId,
}: {
  initialUsers: Profile[];
  currentUserId: string;
}) {
  const [users, setUsers] = useState<Profile[]>(initialUsers);
  const [modalOpen, setModalOpen] = useState(false);
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [role, setRole] = useState<UserRole>('staff');
  const [creating, setCreating] = useState(false);
  const [updatingId, setUpdatingId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  async function handleCreateUser(e: React.FormEvent) {
    e.preventDefault();
    setCreating(true);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          fullName: fullName.trim(),
          email: email.trim(),
          password,
          role,
        }),
      });

      const data = (await res.json()) as { user?: Profile; error?: string };
      if (!res.ok || !data.user) {
        setErrorMsg(data.error || 'Failed to create user');
        return;
      }

      setUsers((prev) => [data.user!, ...prev]);
      setSuccessMsg(`Created ${data.user.role.toUpperCase()} account for ${data.user.email}.`);
      setFullName('');
      setEmail('');
      setPassword('');
      setRole('staff');
      setModalOpen(false);
    } finally {
      setCreating(false);
    }
  }

  async function updateUser(id: string, patch: { role?: UserRole; isActive?: boolean }) {
    setUpdatingId(id);
    setErrorMsg(null);
    setSuccessMsg(null);

    try {
      const res = await fetch(`/api/admin/users/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(patch),
      });

      const data = (await res.json()) as { user?: Profile; error?: string };
      if (!res.ok || !data.user) {
        setErrorMsg(data.error || 'Failed to update user');
        return;
      }

      setUsers((prev) => prev.map((u) => (u.id === id ? data.user! : u)));
      setSuccessMsg(`Updated ${data.user.full_name || data.user.email}.`);
    } finally {
      setUpdatingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[#E5E5E5] pb-5">
        <div>
          <p className="text-[11px] font-bold uppercase tracking-[0.16em] text-neutral-500">
            ACCESS CONTROL &amp; OPERATORS
          </p>
          <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight uppercase text-[#0A0A0A] mt-1">
            STAFF &amp; ROLE MANAGEMENT
          </h1>
        </div>

        <button
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-4 py-2.5 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 text-white text-xs font-extrabold uppercase tracking-[0.1em] transition"
        >
          <UserPlus className="h-4 w-4" />
          ADD TEAM MEMBER
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-md border border-[#EF4444] bg-red-50 px-4 py-3 text-xs font-semibold text-red-900">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="rounded-md border border-[#10B981] bg-emerald-50 px-4 py-3 text-xs font-semibold text-emerald-950 flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-[#10B981] shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="bg-white rounded-md border border-[#E5E5E5] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F6F6F6] border-b border-[#E5E5E5] text-[10px] font-extrabold uppercase tracking-[0.12em] text-neutral-500">
                <th className="py-3.5 px-4">Operator</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Joined</th>
                <th className="py-3.5 px-4 text-right">Access Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#E5E5E5] text-sm">
              {users.map((user) => {
                const isSelf = user.id === currentUserId;
                const busy = updatingId === user.id;

                return (
                  <tr key={user.id} className="hover:bg-[#F6F6F6]/60">
                    <td className="py-3.5 px-4">
                      <div className="font-extrabold uppercase tracking-tight text-xs text-[#0A0A0A]">
                        {user.full_name || 'Unnamed User'}{' '}
                        {isSelf && <span className="text-[10px] text-neutral-500">(YOU)</span>}
                      </div>
                      <div className="text-xs font-mono text-neutral-500">{user.email}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <select
                        value={user.role}
                        disabled={isSelf || busy}
                        onChange={(e) =>
                          void updateUser(user.id, { role: e.target.value as UserRole })
                        }
                        className="px-2.5 py-1.5 rounded-sm border border-[#E5E5E5] text-xs font-bold uppercase bg-white disabled:opacity-50"
                      >
                        <option value="staff">STAFF</option>
                        <option value="admin">ADMIN</option>
                      </select>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-sm text-[10px] font-extrabold uppercase tracking-wider ${
                          user.is_active
                            ? 'bg-[#10B981] text-white'
                            : 'bg-[#EF4444] text-white'
                        }`}
                      >
                        {user.role === 'admin' && <ShieldCheck className="h-3 w-3" />}
                        {user.is_active ? 'ACTIVE' : 'DEACTIVATED'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-xs font-mono text-neutral-500">
                      {new Date(user.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        disabled={isSelf || busy}
                        onClick={() =>
                          void updateUser(user.id, { isActive: !user.is_active })
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-sm text-[10px] font-extrabold uppercase tracking-wider border transition disabled:opacity-40 ${
                          user.is_active
                            ? 'border-rose-300 text-[#EF4444] hover:bg-rose-50'
                            : 'border-emerald-300 text-[#10B981] hover:bg-emerald-50'
                        }`}
                      >
                        {user.is_active ? (
                          <>
                            <UserX className="h-3.5 w-3.5" />
                            Deactivate
                          </>
                        ) : (
                          <>
                            <UserCheck className="h-3.5 w-3.5" />
                            Activate
                          </>
                        )}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4">
          <div className="bg-white rounded-md border border-[#E5E5E5] w-full max-w-md">
            <div className="px-6 py-4 border-b border-[#E5E5E5] flex items-center justify-between">
              <h2 className="font-extrabold uppercase tracking-tight text-base text-[#0A0A0A]">
                CREATE TEAM ACCOUNT
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-sm border border-[#E5E5E5] text-neutral-500 hover:text-[#0A0A0A]"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="p-6 space-y-4">
              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                  Full Name *
                </label>
                <input
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jordan Lee"
                  className="w-full px-3 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                  Email Address *
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jordan@company.com"
                  className="w-full px-3 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                  Temporary Password *
                </label>
                <input
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm"
                />
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-wider text-neutral-500 mb-1">
                  Role *
                </label>
                <select
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm font-semibold"
                >
                  <option value="staff">Staff (Inventory, Scanner, Barcodes)</option>
                  <option value="admin">Admin (Full Portal &amp; User Control)</option>
                </select>
              </div>

              <div className="pt-2 border-t border-[#E5E5E5] flex justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-md border border-[#E5E5E5] text-xs font-bold uppercase tracking-wider text-[#0A0A0A]"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creating}
                  className="px-5 py-2 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 disabled:opacity-50 text-white text-xs font-extrabold uppercase tracking-[0.1em] inline-flex items-center gap-2"
                >
                  {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  CREATE ACCOUNT
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
