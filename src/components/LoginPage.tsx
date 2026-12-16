import { FormEvent, useEffect, useState } from 'react';
import { ArrowLeft, AlertCircle, Lock, User } from 'lucide-react';
import { apiRequest, ApiError } from '../api';
import { SessionState, UserRole } from '../types';

interface LoginPageProps {
  role: UserRole;
  onBack: () => void;
  onSwitchRole: (role: UserRole) => void;
  onLoginSuccess: (session: SessionState) => void;
}

interface BootstrapResponse {
  supabaseConfigured?: boolean;
  needsAdminSetup: boolean;
  needsTeacherSetup: boolean;
  error?: string;
}

export function LoginPage({ role, onBack, onSwitchRole, onLoginSuccess }: LoginPageProps) {
  const [authMode, setAuthMode] = useState<'signin' | 'register'>('signin');
  const [allowAdminRegister, setAllowAdminRegister] = useState(false);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [checkingSetup, setCheckingSetup] = useState(role === 'TEACHER' || role === 'ADMIN');
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    setError('');
    setPassword('');
    setConfirmPassword('');
    setUsername('');
    setAllowAdminRegister(false);

    if (role === 'TEACHER' || role === 'ADMIN') {
      setCheckingSetup(true);
      apiRequest<BootstrapResponse>('/api/auth/bootstrap-status')
        .then((res) => {
          if (role === 'ADMIN') {
            setAllowAdminRegister(Boolean(res.needsAdminSetup));
            setAuthMode(res.needsAdminSetup ? 'register' : 'signin');
          } else {
            setAuthMode(res.needsTeacherSetup ? 'register' : 'signin');
          }
        })
        .catch((err) => {
          setAuthMode('signin');
          if (err instanceof ApiError && err.status === 503) {
            setError(err.message);
          }
        })
        .finally(() => setCheckingSetup(false));
    } else {
      setAuthMode('signin');
      setCheckingSetup(false);
    }
  }, [role]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setError('');

    const cleanUser = username.trim();
    if (!cleanUser) {
      setError('Username is required.');
      return;
    }
    if (!password) {
      setError('Password is required.');
      return;
    }

    const canRegister = role === 'TEACHER' || (role === 'ADMIN' && allowAdminRegister);

    if (canRegister && authMode === 'register') {
      if (cleanUser.length < 3) {
        setError(`${role === 'ADMIN' ? 'Admin' : 'Teacher'} username must be at least 3 characters.`);
        return;
      }
      if (password.length < 6) {
        setError('Password must be at least 6 characters.');
        return;
      }
      if (password !== confirmPassword) {
        setError('Passwords do not match.');
        return;
      }

      setSubmitting(true);
      try {
        const endpoint = role === 'ADMIN' ? '/api/auth/register-admin' : '/api/auth/register-teacher';
        const res = await apiRequest<SessionState>(endpoint, {
          method: 'POST',
          body: { username: cleanUser, password },
        });
        onLoginSuccess(res);
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Unable to create account.');
      } finally {
        setSubmitting(false);
      }
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiRequest<SessionState>('/api/auth/login', {
        method: 'POST',
        body: { username: cleanUser, password, expectedRole: role },
      });
      onLoginSuccess(res);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Login failed. Please check your credentials.');
    } finally {
      setSubmitting(false);
    }
  }

  const isAdmin = role === 'ADMIN';
  const isTeacher = role === 'TEACHER';
  const showRegisterToggle = isTeacher || (isAdmin && allowAdminRegister);
  const isRegistering = showRegisterToggle && authMode === 'register';

  const roleAccentText = isAdmin
    ? 'text-indigo-700'
    : isTeacher
      ? 'text-blue-700'
      : 'text-teal-700';

  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-slate-50 to-indigo-50 flex flex-col">
      <header className="bg-gradient-to-r from-blue-800 via-blue-700 to-indigo-700 text-white px-6 lg:px-10 py-4 flex items-center justify-between gap-8 shadow-sm">
        <button
          onClick={onBack}
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          Academic Progress Tracker
        </button>

        <button
          onClick={onBack}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-blue-900 bg-white rounded-lg hover:bg-blue-50 transition-colors whitespace-nowrap shrink-0"
        >
          <ArrowLeft className="w-4 h-4" />
          Back to Role Selection
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-blue-100 rounded-2xl p-8 shadow-sm">
          <div className="mb-5">
            <p className={`text-xs font-semibold mb-1 ${roleAccentText}`}>
              {isAdmin
                ? 'Institution Administration Portal'
                : isTeacher
                  ? 'Faculty Administration Portal'
                  : 'Student Read-Only Portal'}
            </p>
            <h1 className="font-display text-2xl font-bold text-slate-900">
              {isAdmin
                ? isRegistering
                  ? 'Create Admin Account'
                  : 'Admin Sign In'
                : isTeacher
                  ? isRegistering
                    ? 'Create Teacher Account'
                    : 'Teacher Sign In'
                  : 'Student Login'}
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              {isAdmin
                ? isRegistering
                  ? 'Set up the initial administrator account for your institution.'
                  : 'Sign in with your administrator credentials to manage faculty and students.'
                : isTeacher
                  ? isRegistering
                    ? 'Create your own teacher username and password to manage your class and students.'
                    : 'Sign in with your teacher username and password to access your students.'
                  : 'Sign in with the username and password set by your teacher.'}
            </p>
          </div>

          {showRegisterToggle && !checkingSetup && (
            <div className="grid grid-cols-2 gap-1.5 bg-slate-100 p-1 rounded-lg mb-5">
              <button
                type="button"
                onClick={() => {
                  setAuthMode('signin');
                  setError('');
                  setConfirmPassword('');
                }}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  authMode === 'signin'
                    ? 'bg-white text-blue-800 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                onClick={() => {
                  setAuthMode('register');
                  setError('');
                }}
                className={`py-2 text-xs font-semibold rounded-md transition-colors ${
                  authMode === 'register'
                    ? 'bg-white text-blue-800 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                Create Account
              </button>
            </div>
          )}

          {error && (
            <div
              role="alert"
              className="mb-5 p-3.5 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm flex items-start gap-2.5"
            >
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          {checkingSetup ? (
            <div className="py-8 text-center text-sm text-slate-500">Loading portal...</div>
          ) : (
            <form onSubmit={handleSubmit} className="space-y-4" noValidate>
              <div>
                <label htmlFor="login-username" className="block text-sm font-semibold text-slate-800 mb-1.5">
                  Username
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    id="login-username"
                    type="text"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    placeholder={
                      isAdmin
                        ? 'Enter admin username'
                        : isTeacher
                          ? isRegistering
                            ? 'Choose a username (e.g., prof_sharma)'
                            : 'Enter your teacher username'
                          : 'Enter student username'
                    }
                    autoComplete="username"
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="login-password" className="block text-sm font-semibold text-slate-800 mb-1.5">
                  {isRegistering ? 'Create Password (min 6 characters)' : 'Password'}
                </label>
                <div className="relative">
                  <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                  <input
                    id="login-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={isRegistering ? 'Create password' : 'Enter password'}
                    autoComplete={isRegistering ? 'new-password' : 'current-password'}
                    className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                  />
                </div>
              </div>

              {isRegistering && (
                <div>
                  <label htmlFor="login-confirm" className="block text-sm font-semibold text-slate-800 mb-1.5">
                    Confirm Password
                  </label>
                  <div className="relative">
                    <Lock className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
                    <input
                      id="login-confirm"
                      type="password"
                      value={confirmPassword}
                      onChange={(e) => setConfirmPassword(e.target.value)}
                      placeholder="Re-enter password"
                      autoComplete="new-password"
                      className="w-full pl-9 pr-3 py-2.5 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600 focus:border-blue-600"
                    />
                  </div>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-2.5 px-4 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
              >
                {submitting
                  ? 'Authenticating...'
                  : isAdmin
                    ? isRegistering
                      ? 'Create Admin Account & Sign In'
                      : 'Sign In as Admin'
                    : isTeacher
                      ? isRegistering
                        ? 'Create Teacher Account & Sign In'
                        : 'Sign In as Teacher'
                      : 'Sign In as Student'}
              </button>
            </form>
          )}

          <div className="mt-6 pt-5 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
            <span>Switch portal:</span>
            <div className="flex items-center gap-3">
              {role !== 'ADMIN' && (
                <button
                  type="button"
                  onClick={() => onSwitchRole('ADMIN')}
                  className="font-semibold text-indigo-700 hover:underline whitespace-nowrap shrink-0"
                >
                  Admin
                </button>
              )}
              {role !== 'TEACHER' && (
                <button
                  type="button"
                  onClick={() => onSwitchRole('TEACHER')}
                  className="font-semibold text-blue-700 hover:underline whitespace-nowrap shrink-0"
                >
                  Teacher
                </button>
              )}
              {role !== 'STUDENT' && (
                <button
                  type="button"
                  onClick={() => onSwitchRole('STUDENT')}
                  className="font-semibold text-teal-700 hover:underline whitespace-nowrap shrink-0"
                >
                  Student
                </button>
              )}
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
