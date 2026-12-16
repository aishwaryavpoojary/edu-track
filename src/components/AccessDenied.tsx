import { ShieldAlert, ArrowLeft, LogOut } from 'lucide-react';
import { UserRole } from '../types';

interface AccessDeniedProps {
  role: UserRole | null;
  onReturnDashboard: () => void;
  onLogout: () => void;
}

export function AccessDenied({ role, onReturnDashboard, onLogout }: AccessDeniedProps) {
  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 py-4 flex items-center justify-between gap-8">
        <span className="font-display text-lg font-bold text-slate-900 whitespace-nowrap shrink-0">
          Academic Progress Tracker
        </span>
        <button
          onClick={onLogout}
          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100 transition-colors whitespace-nowrap shrink-0"
        >
          <LogOut className="w-4 h-4" />
          Logout
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-md bg-white border border-slate-200 rounded-xl p-8 text-center">
          <div className="mx-auto mb-4 w-12 h-12 rounded-lg bg-red-50 border border-red-200 flex items-center justify-center text-red-700">
            <ShieldAlert className="w-6 h-6" />
          </div>
          <h1 className="font-display text-2xl font-bold text-slate-900 mb-2">
            Access Denied
          </h1>
          <p className="text-sm text-slate-600 mb-6 leading-relaxed">
            {role === 'STUDENT'
              ? 'Student accounts have read-only access to their own academic records and cannot open Teacher or Administrator pages.'
              : role === 'TEACHER'
                ? 'Teacher accounts can only manage their assigned class records and cannot access Administrator tools.'
                : 'You do not have permission to view the requested page.'}
          </p>
          <div className="flex items-center justify-center gap-3">
            <button
              onClick={onReturnDashboard}
              className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
            >
              <ArrowLeft className="w-4 h-4" />
              Return to My Dashboard
            </button>
          </div>
        </div>
      </main>
    </div>
  );
}
