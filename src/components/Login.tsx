import React, { useState } from 'react';
import { ShieldCheck, Loader2, User as UserIcon, Building2 } from 'lucide-react';
import { signInWithEmailAndPassword, createUserWithEmailAndPassword, sendPasswordResetEmail } from 'firebase/auth';
import { doc, setDoc } from 'firebase/firestore';
import { auth, db } from '../lib/firebase';
import { cn } from '../lib/utils';
import { INDIAN_STATES } from '../lib/constants';

export default function Login() {
  const [isLogin, setIsLogin] = useState(true);
  const [resetMode, setResetMode] = useState(false);
  const [role, setRole] = useState<'citizen' | 'ministry'>('citizen');
  const [stateName, setStateName] = useState(INDIAN_STATES[0]);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError(null);
    setMessage(null);

    try {
      if (resetMode) {
        await sendPasswordResetEmail(auth, email);
        setMessage('Password reset email sent. Please check your inbox.');
        setResetMode(false);
      } else if (isLogin) {
        await signInWithEmailAndPassword(auth, email, password);
      } else {
        if (password.length < 6) {
          throw { code: 'auth/weak-password', message: 'Password should be at least 6 characters.' };
        }
        const userCredential = await createUserWithEmailAndPassword(auth, email, password);
        await setDoc(doc(db, 'users', userCredential.user.uid), {
          user_id: userCredential.user.uid,
          email,
          role,
          ...(role === 'ministry' ? { state: stateName } : {}),
          hero_score: 100,
          reputation: 100,
          created_at: Date.now()
        });
      }
    } catch (err: any) {
      console.error(err);
      if (err.code === 'auth/operation-not-allowed') {
        setError('Email/Password auth is disabled. Please enable it in Firebase Console -> Authentication -> Sign-in method.');
      } else if (err.code === 'auth/invalid-credential') {
        setError('Invalid email or password. Please check your credentials or sign up.');
      } else if (err.code === 'auth/email-already-in-use') {
        setError('This email is already registered. Please sign in instead.');
      } else if (err.code === 'auth/weak-password') {
        setError('Password should be at least 6 characters.');
      } else {
        setError(err.message || 'Authentication failed');
      }
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex flex-col items-center justify-center p-4">
      <div className="bg-white p-8 rounded-2xl shadow-[0_1px_3px_rgba(0,0,0,0.1),0_1px_2px_rgba(0,0,0,0.06)] border border-gray-100 max-w-sm w-full">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="w-12 h-12 bg-blue-50 text-[#1A73E8] rounded-2xl flex items-center justify-center mb-4">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h1 className="text-xl font-extrabold mb-1">Community Hero</h1>
          <p className="text-gray-500 text-xs">Civic reporting and resolution platform.</p>
        </div>

        {error && (
          <div className="mb-4 p-3 bg-red-50 text-red-600 text-sm rounded-lg border border-red-100 text-center">
            {error}
          </div>
        )}
        {message && (
          <div className="mb-4 p-3 bg-green-50 text-green-700 text-sm rounded-lg border border-green-100 text-center">
            {message}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Role selector - only show when signing up */}
          {!resetMode && !isLogin && (
            <div className="flex p-1 bg-gray-100 rounded-lg mb-4">
              <button
                type="button"
                onClick={() => setRole('citizen')}
                className={cn(
                  "flex-1 flex items-center justify-center gap-2 py-2 text-sm font-bold rounded-md transition-colors",
                  role === 'citizen' ? "bg-white shadow-sm text-blue-600" : "text-gray-500 hover:text-gray-700"
                )}
              >
                <UserIcon className="w-4 h-4" />
                Citizen
              </button>
              <button
                type="button"
                onClick={() => setRole('ministry')}
                className={cn(
                  "flex-1 flex items-center justify-center gap-2 py-2 text-sm font-bold rounded-md transition-colors",
                  role === 'ministry' ? "bg-white shadow-sm text-blue-600" : "text-gray-500 hover:text-gray-700"
                )}
              >
                <Building2 className="w-4 h-4" />
                Ministry
              </button>
            </div>
          )}

          {!resetMode && !isLogin && role === 'ministry' && (
            <div>
              <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">State</label>
              <select
                value={stateName}
                onChange={(e) => setStateName(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#1A73E8] focus:border-transparent transition-all bg-white"
              >
                {INDIAN_STATES.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide mb-1">Email</label>
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#1A73E8] focus:border-transparent transition-all"
              placeholder="you@example.com"
            />
          </div>

          {!resetMode && (
            <div>
              <div className="flex items-center justify-between mb-1">
                <label className="block text-xs font-bold text-gray-700 uppercase tracking-wide">Password</label>
                {isLogin && (
                  <button
                    type="button"
                    onClick={() => {
                      setResetMode(true);
                      setError(null);
                      setMessage(null);
                    }}
                    className="text-xs font-bold text-blue-600 hover:text-blue-800"
                  >
                    Forgot?
                  </button>
                )}
              </div>
              <input
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className="w-full px-4 py-3 rounded-xl border border-gray-200 focus:outline-none focus:ring-2 focus:ring-[#1A73E8] focus:border-transparent transition-all"
                placeholder="••••••••"
              />
            </div>
          )}

          <button
            type="submit"
            disabled={loading}
            className="w-full flex items-center justify-center gap-2 bg-[#1A73E8] hover:bg-blue-700 text-white py-3 px-4 rounded-xl font-bold transition-colors shadow-[0_4px_14px_0_rgba(26,115,232,0.39)] disabled:opacity-70 mt-6"
          >
            {loading ? <Loader2 className="w-5 h-5 animate-spin" /> : null}
            {resetMode ? 'Send Reset Link' : isLogin ? 'Sign In' : 'Create Account'}
          </button>
        </form>

        <div className="mt-6 text-center text-sm font-medium text-gray-500">
          {resetMode ? (
            <button onClick={() => setResetMode(false)} className="text-[#1A73E8] hover:underline font-bold">
              Back to login
            </button>
          ) : isLogin ? (
            <>
              Don't have an account?{' '}
              <button onClick={() => setIsLogin(false)} className="text-[#1A73E8] hover:underline font-bold">
                Sign up
              </button>
            </>
          ) : (
            <>
              Already have an account?{' '}
              <button onClick={() => setIsLogin(true)} className="text-[#1A73E8] hover:underline font-bold">
                Sign in
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
