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
    <div className="space-y-6 animate-fade-up">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 border-b border-[#D8CFC2]/70 pb-5">
        <div>
          <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-[#B45309]">
            Access Control &amp; Operators
          </p>
          <h1 className="font-display text-2xl sm:text-3xl font-bold tracking-tight text-[#1C1917] mt-1">
            Staff &amp; Role Management
          </h1>
        </div>

        <button suppressHydrationWarning
          type="button"
          onClick={() => {
            setErrorMsg(null);
            setModalOpen(true);
          }}
          className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] shadow-[0_6px_18px_rgba(24,24,27,0.16)] transition-all hover:-translate-y-0.5 text-xs font-semibold uppercase tracking-[0.12em]"
        >
          <UserPlus className="h-4 w-4" />
          Add Team Member
        </button>
      </div>

      {errorMsg && (
        <div className="rounded-xl border border-[#B91C1C]/25 bg-[#FDE8E8] px-4 py-3 text-xs font-medium text-[#B91C1C]">
          {errorMsg}
        </div>
      )}

      {successMsg && (
        <div className="rounded-xl border border-[#2F6B4F]/25 bg-[#E6F2EC] px-4 py-3 text-xs font-medium text-[#2F6B4F] flex items-center gap-2">
          <CheckCircle2 className="h-4 w-4 text-[#2F6B4F] shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      <div className="bg-[#FFFDF9]/58 backdrop-blur-md rounded-2xl border border-[#D8CFC2]/75 shadow-[0_8px_30px_rgba(28,25,23,0.05)] overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="bg-[#F3EFE9]/80 border-b border-[#D8CFC2]/70 text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78716C]">
                <th className="py-3.5 px-4">Operator</th>
                <th className="py-3.5 px-4">Role</th>
                <th className="py-3.5 px-4">Status</th>
                <th className="py-3.5 px-4">Joined</th>
                <th className="py-3.5 px-4 text-right">Access Control</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#D8CFC2]/45 text-sm">
              {users.map((user) => {
                const isSelf = user.id === currentUserId;
                const busy = updatingId === user.id;

                return (
                  <tr key={user.id} className="hover:bg-[#F3EFE9]/50 transition-colors">
                    <td className="py-3.5 px-4">
                      <div className="font-semibold text-xs text-[#1C1917]">
                        {user.full_name || 'Unnamed User'}{' '}
                        {isSelf && <span className="text-[10px] font-bold text-[#B45309]">(YOU)</span>}
                      </div>
                      <div className="text-xs font-mono text-[#78716C]">{user.email}</div>
                    </td>
                    <td className="py-3.5 px-4">
                      <select suppressHydrationWarning
                        value={user.role}
                        disabled={isSelf || busy}
                        onChange={(e) =>
                          void updateUser(user.id, { role: e.target.value as UserRole })
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-[#D8CFC2]/85 text-xs font-semibold uppercase bg-[#FFFDF9] text-[#1C1917] disabled:opacity-50 focus:outline-none focus:border-[#18181B]"
                      >
                        <option value="staff">STAFF</option>
                        <option value="admin">ADMIN</option>
                      </select>
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wider ${
                          user.is_active
                            ? 'bg-[#E6F2EC] text-[#2F6B4F] border border-[#2F6B4F]/20'
                            : 'bg-[#FDE8E8] text-[#B91C1C] border border-[#B91C1C]/20'
                        }`}
                      >
                        {user.role === 'admin' && <ShieldCheck className="h-3 w-3" />}
                        {user.is_active ? 'Active' : 'Deactivated'}
                      </span>
                    </td>
                    <td suppressHydrationWarning className="py-3.5 px-4 text-xs font-mono text-[#78716C]">
                      {new Date(user.created_at).toLocaleDateString()}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button suppressHydrationWarning
                        type="button"
                        disabled={isSelf || busy}
                        onClick={() =>
                          void updateUser(user.id, { isActive: !user.is_active })
                        }
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-[10px] font-bold uppercase tracking-wider border transition disabled:opacity-40 ${
                          user.is_active
                            ? 'border-[#B91C1C]/25 bg-[#FDE8E8]/80 text-[#B91C1C] hover:bg-[#FDE8E8]'
                            : 'border-[#2F6B4F]/25 bg-[#E6F2EC]/80 text-[#2F6B4F] hover:bg-[#E6F2EC]'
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
        <div className="fixed inset-0 z-50 bg-[#1C1917]/35 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="relative bg-[#FAF7F2]/95 backdrop-blur-xl rounded-2xl border border-[#D8CFC2]/90 shadow-[0_24px_64px_rgba(28,25,23,0.18)] w-full max-w-md text-[#1C1917]">
            <div className="px-6 py-4 border-b border-[#D8CFC2]/70 flex items-center justify-between rounded-t-2xl">
              <h2 className="font-display font-bold tracking-tight text-lg text-[#1C1917]">
                Create Team Account
              </h2>
              <button suppressHydrationWarning
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg border border-[#D8CFC2]/80 bg-[#FFFDF9] text-[#78716C] hover:text-[#1C1917] transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <form onSubmit={handleCreateUser} className="p-6 space-y-4">
              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78716C] mb-1">
                  Full Name *
                </label>
                <input suppressHydrationWarning
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Jordan Lee"
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CFC2]/85 bg-[#FFFDF9] text-sm text-[#1C1917] focus:outline-none focus:border-[#18181B]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78716C] mb-1">
                  Email Address *
                </label>
                <input suppressHydrationWarning
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="jordan@company.com"
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CFC2]/85 bg-[#FFFDF9] text-sm text-[#1C1917] focus:outline-none focus:border-[#18181B]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78716C] mb-1">
                  Temporary Password *
                </label>
                <input suppressHydrationWarning
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Minimum 6 characters"
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CFC2]/85 bg-[#FFFDF9] text-sm text-[#1C1917] focus:outline-none focus:border-[#18181B]"
                />
              </div>

              <div>
                <label className="block text-[10px] font-semibold uppercase tracking-[0.14em] text-[#78716C] mb-1">
                  Role *
                </label>
                <select suppressHydrationWarning
                  value={role}
                  onChange={(e) => setRole(e.target.value as UserRole)}
                  className="w-full px-3 py-2 rounded-xl border border-[#D8CFC2]/85 bg-[#FFFDF9] text-sm font-medium text-[#1C1917] focus:outline-none focus:border-[#18181B]"
                >
                  <option value="staff">Staff (Inventory, Scanner, Barcodes)</option>
                  <option value="admin">Admin (Full Portal &amp; User Control)</option>
                </select>
              </div>

              <div className="pt-2 border-t border-[#D8CFC2]/70 flex justify-end gap-2">
                <button suppressHydrationWarning
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-full border border-[#D8CFC2]/85 bg-[#FFFDF9] text-xs font-semibold uppercase tracking-wider text-[#78716C] hover:text-[#1C1917] transition-colors"
                >
                  Cancel
                </button>
                <button suppressHydrationWarning
                  type="submit"
                  disabled={creating}
                  className="px-6 py-2 rounded-full bg-[#18181B] hover:bg-[#27272A] text-[#FAF8F5] shadow-[0_6px_18px_rgba(24,24,27,0.16)] transition-all disabled:opacity-50 text-xs font-semibold uppercase tracking-[0.12em] inline-flex items-center gap-2"
                >
                  {creating && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Create Account
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
