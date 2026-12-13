'use client';

import { Suspense, useState } from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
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
            if (nextPath.startsWith('/admin') && profile.role !== 'admin') {
              router.replace('/inventory');
            } else {
              router.replace(nextPath);
            }
          } else {
            router.replace(profile.role === 'admin' ? '/admin' : '/inventory');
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
    <div className="min-h-screen flex flex-col justify-between bg-[#F6F6F6] text-[#0A0A0A]">
      {/* Top Editorial Strip */}
      <div className="bg-[#0A0A0A] text-white text-[10px] font-bold uppercase tracking-[0.2em] py-2.5 text-center px-4">
        STOCKPULSE · SERIALIZED INVENTORY &amp; RETAIL OPS
      </div>

      <div className="flex-1 flex items-center justify-center px-4 py-10">
        <div className="w-full max-w-md bg-white border border-[#E5E5E5] rounded-md overflow-hidden">
          <div className="px-7 pt-8 pb-6 border-b border-[#E5E5E5]">
            <div className="flex items-center gap-2.5 mb-4">
              <span className="h-8 w-8 bg-[#0A0A0A] text-white flex items-center justify-center rounded-sm font-extrabold text-xs tracking-tighter">
                SP
              </span>
              <span className="font-extrabold text-lg uppercase tracking-[-0.03em]">
                STOCKPULSE
              </span>
            </div>
            <h1 className="text-2xl font-extrabold uppercase tracking-tight text-[#0A0A0A]">
              {mode === 'signin' ? 'OPERATOR ACCESS' : 'CREATE STAFF ACCOUNT'}
            </h1>
            <p className="text-xs text-neutral-500 mt-1">
              {mode === 'signin'
                ? 'Sign in to scan serialized units, track drops, and print labels.'
                : 'Register a new team profile. Administrators manage role upgrades.'}
            </p>
          </div>

          <div className="p-7 space-y-5">
            <div className="grid grid-cols-2 bg-[#F6F6F6] border border-[#E5E5E5] p-1 rounded-md">
              <button
                type="button"
                onClick={() => {
                  setMode('signin');
                  setErrorMsg(null);
                }}
                className={`py-2 text-xs font-extrabold uppercase tracking-wider rounded-sm transition ${
                  mode === 'signin'
                    ? 'bg-[#0A0A0A] text-white'
                    : 'text-neutral-500 hover:text-[#0A0A0A]'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('signup');
                  setErrorMsg(null);
                }}
                className={`py-2 text-xs font-extrabold uppercase tracking-wider rounded-sm transition ${
                  mode === 'signup'
                    ? 'bg-[#0A0A0A] text-white'
                    : 'text-neutral-500 hover:text-[#0A0A0A]'
                }`}
              >
                Create Account
              </button>
            </div>

            {errorMsg && (
              <div className="rounded-sm bg-red-50 border border-[#EF4444] px-4 py-3 text-xs font-semibold text-red-900 flex items-start gap-2.5">
                <ShieldAlert className="h-4 w-4 mt-0.5 shrink-0 text-[#EF4444]" />
                <span>{errorMsg}</span>
              </div>
            )}

            {infoMsg && (
              <div className="rounded-sm bg-emerald-50 border border-[#10B981] px-4 py-3 text-xs font-semibold text-emerald-950">
                {infoMsg}
              </div>
            )}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === 'signup' && (
                <div>
                  <label className="block text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-500 mb-1.5">
                    Full Name
                  </label>
                  <div className="relative">
                    <User className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Alex Morgan"
                      className="w-full pl-10 pr-3.5 py-2.5 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm font-medium focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                    />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-500 mb-1.5">
                  Email Address
                </label>
                <div className="relative">
                  <Mail className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="email"
                    required
                    autoComplete="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="operator@company.com"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm font-medium focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                  />
                </div>
              </div>

              <div>
                <label className="block text-[10px] font-bold uppercase tracking-[0.14em] text-neutral-500 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <Lock className="h-4 w-4 text-neutral-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    minLength={6}
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full pl-10 pr-10 py-2.5 rounded-md border border-[#E5E5E5] bg-[#F6F6F6] text-sm font-medium focus:outline-none focus:bg-white focus:border-[#0A0A0A]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute right-3 top-1/2 -translate-y-1/2 text-neutral-400 hover:text-[#0A0A0A]"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                  </button>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 px-4 rounded-md bg-[#0A0A0A] hover:bg-neutral-800 disabled:opacity-50 text-white font-extrabold text-xs uppercase tracking-[0.12em] transition flex items-center justify-center gap-2"
              >
                {loading && <Loader2 className="h-4 w-4 animate-spin" />}
                {mode === 'signin' ? 'ENTER WORKSPACE' : 'REGISTER ACCOUNT'}
              </button>
            </form>
          </div>
        </div>
      </div>

      <div className="py-4 text-center text-[10px] font-bold uppercase tracking-[0.15em] text-neutral-400">
        SINGLE-USE QR SERIALIZATION · ROLE-BASED ACCESS CONTROL
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex items-center justify-center bg-[#F6F6F6] text-xs font-extrabold uppercase tracking-widest text-[#0A0A0A]">
          LOADING...
        </div>
      }
    >
      <LoginForm />
    </Suspense>
  );
}
