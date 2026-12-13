'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import TiltCard3D from '@/components/TiltCard3D';
import { Eye, EyeOff, Loader2, Lock, Mail, ShieldAlert, User } from 'lucide-react';

function LoginForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const errorParam = searchParams.get('error');
  const nextPath = searchParams.get('next');

  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(
    errorParam === 'inactive'
      ? 'Your account is currently deactivated. Please contact an administrator.'
      : errorParam === 'auth_callback'
        ? 'Authentication link expired or invalid. Please sign in again.'
        : null
  );
  const [infoMsg, setInfoMsg] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setErrorMsg(null);
    setInfoMsg(null);
    setLoading(true);

    try {
      const supabase = createClient();

      if (mode === 'signin') {
        const { data, error } = await supabase.auth.signInWithPassword({
          email: email.trim(),
          password,
        });

        if (error) {
          setErrorMsg(error.message);
          return;
        }

        if (data.user) {
          const { data: profile, error: profileError } = await supabase
            .from('profiles')
            .select('role, is_active')
            .eq('id', data.user.id)
            .single();

          if (profileError) {
            await supabase.auth.signOut();
            setErrorMsg(
              `Database permission or profile error: ${profileError.message}. Make sure supabase/schema.sql has been executed in Supabase SQL Editor.`
            );
            return;
          }

          if (!profile || !profile.is_active) {
            await supabase.auth.signOut();
            setErrorMsg(
              'Your account is deactivated or missing a profile. Contact an administrator.'
            );
            return;
          }

          if (nextPath && nextPath.startsWith('/')) {
            if (
              (nextPath.startsWith('/admin') ||
                nextPath.startsWith('/dashboard') ||
                nextPath.startsWith('/products')) &&
              profile.role !== 'admin'
            ) {
              router.replace('/inventory');
            } else {
              router.replace(nextPath);
            }
          } else {
            router.replace(profile.role === 'admin' ? '/dashboard' : '/inventory');
          }
          router.refresh();
        }
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {
            emailRedirectTo: `${window.location.origin}/auth/callback`,
            data: {
              full_name: fullName.trim(),
            },
          },
        });

        if (error) {
          setErrorMsg(error.message);
          return;
        }

        if (data.session) {
          router.replace('/inventory');
          router.refresh();
        } else {
          setInfoMsg(
            'Account created! Check your email to confirm your address, then sign in.'
          );
          setMode('signin');
        }
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unexpected authentication error');
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="min-h-screen flex flex-col justify-between text-[#1C1917]">
      <div className="bg-[#FAF7F2]/72 backdrop-blur-md border-b border-[#D8CFC2]/70 text-[#78716C] text-[11px] font-semibold uppercase tracking-[0.18em] py-2.5 text-center px-4">
        StockPulse · Warm Editorial Studio Inventory
      </div>

      <div className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md animate-fade-up">
          <TiltCard3D className="bg-[#FFFDF9]/58 backdrop-blur-md border border-[#D8CFC2]/75 rounded-2xl shadow-[0_8px_30px_rgba(28,25,23,0.06)] overflow-hidden">
            <div className="px-7 pt-8 pb-6 border-b border-[#D8CFC2]/65">
              <div className="flex items-center gap-3 mb-4">
                <span className="h-9 w-9 rounded-xl bg-[#18181B] text-[#FAF8F5] flex items-center justify-center font-bold text-xs tracking-tight">
                  SP
                </span>
                <span className="font-bold text-xl tracking-tight text-[#1C1917]">
                  StockPulse
                </span>
              </div>
              <h1 className="text-2xl font-bold tracking-tight text-[#1C1917]">
                {mode === 'signin' ? 'Welcome back' : 'Create staff account'}
              </h1>
              <p className="text-xs text-[#78716C] mt-1">
                {mode === 'signin'
                  ? 'Sign in to scan single-use labels, manage stock, and print tags.'
                  : 'Register a new team profile. Administrators manage role upgrades.'}
              </p>
            </div>

            <div className="p-7 space-y-5">
              <div className="grid grid-cols-2 bg-[#F3EFE9] border border-[#D8CFC2]/75 p-1 rounded-xl">
                <button
                  suppressHydrationWarning
                  type="button"
                  onClick={() => {
                    setMode('signin');
                    setErrorMsg(null);
                  }}
                  className={`py-2 text-xs font-semibold rounded-lg transition ${
                    mode === 'signin'
                      ? 'bg-[#18181B] text-[#FAF8F5] shadow-xs'
                      : 'text-[#78716C] hover:text-[#1C1917]'
                  }`}
                >
                  Sign In
                </button>
                <button
                  suppressHydrationWarning
                  type="button"
                  onClick={() => {
                    setMode('signup');
                    setErrorMsg(null);
                  }}
                  className={`py-2 text-xs font-semibold rounded-lg transition ${
                    mode === 'signup'
                      ? 'bg-[#18181B] text-[#FAF8F5] shadow-xs'
                      : 'text-[#78716C] hover:text-[#1C1917]'
                  }`}
                >
                  Create Account
                </button>
              </div>

              {errorMsg && (
                <div className="rounded-xl bg-[#FDE8E8] border border-[#B91C1C]/25 px-4 py-3 text-xs font-medium text-[#B91C1C] flex items-start gap-2.5">
                  <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0" />
                  <span>{errorMsg}</span>
                </div>
              )}

              {infoMsg && (
                <div className="rounded-xl bg-[#E6F2EC] border border-[#2F6B4F]/25 px-4 py-3 text-xs font-medium text-[#2F6B4F]">
                  {infoMsg}
                </div>
              )}

              <form onSubmit={handleSubmit} className="space-y-4">
                {mode === 'signup' && (
                  <div>
                    <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1.5">
                      Full Name
                    </label>
                    <div className="relative">
                      <User className="h-4 w-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                      <input
                        suppressHydrationWarning
                        type="text"
                        required
                        value={fullName}
                        onChange={(e) => setFullName(e.target.value)}
                        placeholder="Alex Morgan"
                        className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#D8CFC2]/80 bg-[#FFFDF9]/85 text-sm text-[#1C1917] placeholder:text-[#78716C]/60 focus:outline-none focus:border-[#18181B]"
                      />
                    </div>
                  </div>
                )}

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1.5">
                    Email Address
                  </label>
                  <div className="relative">
                    <Mail className="h-4 w-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      suppressHydrationWarning
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="operator@company.com"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border border-[#D8CFC2]/80 bg-[#FFFDF9]/85 text-sm text-[#1C1917] placeholder:text-[#78716C]/60 focus:outline-none focus:border-[#18181B]"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-semibold uppercase tracking-wider text-[#78716C] mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <Lock className="h-4 w-4 text-[#78716C] absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      suppressHydrationWarning
                      type={showPassword ? 'text' : 'password'}
                      required
                      minLength={6}
                      autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full pl-10 pr-10 py-2.5 rounded-xl border border-[#D8CFC2]/80 bg-[#FFFDF9]/85 text-sm text-[#1C1917] placeholder:text-[#78716C]/60 focus:outline-none focus:border-[#18181B]"
                    />
                    <button
                      suppressHydrationWarning
                      type="button"
                      onClick={() => setShowPassword((prev) => !prev)}
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-[#78716C] hover:text-[#1C1917]"
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                    >
                      {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    </button>
                  </div>
                </div>

                <button
                  suppressHydrationWarning
                  type="submit"
                  disabled={loading}
                  className="w-full py-3 px-4 rounded-xl bg-[#18181B] hover:bg-[#27272A] disabled:opacity-50 text-[#FAF8F5] font-semibold text-xs uppercase tracking-wider shadow-[0_6px_18px_rgba(24,24,27,0.16)] hover:-translate-y-0.5 transition flex items-center justify-center gap-2"
                >
                  {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                  {mode === 'signin' ? 'Sign In to Workspace' : 'Create Account'}
                </button>
              </form>
            </div>
          </TiltCard3D>
        </div>
      </div>

      <div className="py-4 text-center text-[11px] font-medium text-[#78716C]">
        Single-Use QR Serialization · Role-Based Access Control
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center text-xs font-semibold uppercase tracking-widest text-[#78716C]">
          Loading...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
