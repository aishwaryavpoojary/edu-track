import { GraduationCap, ShieldCheck, UserCog } from 'lucide-react';
import { UserRole } from '../types';

interface LandingPageProps {
  onSelectRole: (role: UserRole) => void;
}

export function LandingPage({ onSelectRole }: LandingPageProps) {
  return (
    <div className="min-h-screen bg-gradient-to-br from-blue-50 via-slate-50 to-indigo-50 flex flex-col">
      {/* Clean Header without duplicate Teacher Login button */}
      <header className="bg-gradient-to-r from-blue-800 via-blue-700 to-indigo-700 text-white px-6 lg:px-10 py-4 flex items-center justify-between gap-8 shadow-sm">
        <a
          href="#/"
          className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
        >
          Academic Progress Tracker
        </a>

        <span className="text-xs font-medium text-blue-100 whitespace-nowrap shrink-0">
          College Academic Portal
        </span>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 lg:py-16 flex items-center">
        <section
          id="portal-roles"
          className="w-full bg-white border border-blue-100 rounded-2xl p-8 lg:p-12 shadow-sm"
        >
          <h1
            className="font-display text-3xl lg:text-4xl font-bold text-slate-900 tracking-tight mb-4 max-w-3xl"
            style={{ textWrap: 'balance' }}
          >
            Student Academic Performance and Progress Tracking System
          </h1>
          <p className="text-base text-slate-600 max-w-2xl leading-relaxed mb-10">
            Centralized academic tracking for administrators, faculty, and students. Select your
            portal below to sign in and access your role-specific dashboard.
          </p>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
            {/* Admin Portal Card */}
            <div className="bg-gradient-to-br from-indigo-50/90 to-slate-50/80 border border-indigo-200 rounded-xl p-6 flex flex-col justify-between gap-6">
              <div>
                <div className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-indigo-700 text-white mb-4">
                  <UserCog className="w-5 h-5" />
                </div>
                <div className="text-xs font-semibold text-indigo-700 mb-1">
                  Institution Administration
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900 mb-2">
                  Admin Portal
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Manage teacher and administrator accounts, oversee student class assignments, and
                  monitor institution-wide academic records.
                </p>
              </div>
              <div>
                <button
                  onClick={() => onSelectRole('ADMIN')}
                  className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold text-white bg-indigo-700 rounded-lg hover:bg-indigo-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Login as Admin
                </button>
              </div>
            </div>

            {/* Teacher Portal Card */}
            <div className="bg-gradient-to-br from-blue-50/90 to-indigo-50/60 border border-blue-200 rounded-xl p-6 flex flex-col justify-between gap-6">
              <div>
                <div className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-blue-700 text-white mb-4">
                  <ShieldCheck className="w-5 h-5" />
                </div>
                <div className="text-xs font-semibold text-blue-700 mb-1">
                  Faculty &amp; Class Management
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900 mb-2">
                  Teacher Portal
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  Create and manage student login accounts, enter marks across five exam types,
                  update attendance percentages, post remarks, and monitor class performance.
                </p>
              </div>
              <div>
                <button
                  onClick={() => onSelectRole('TEACHER')}
                  className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Login as Teacher
                </button>
              </div>
            </div>

            {/* Student Portal Card */}
            <div className="bg-gradient-to-br from-teal-50/90 to-sky-50/70 border border-teal-200 rounded-xl p-6 flex flex-col justify-between gap-6">
              <div>
                <div className="inline-flex items-center justify-center w-10 h-10 rounded-lg bg-teal-700 text-white mb-4">
                  <GraduationCap className="w-5 h-5" />
                </div>
                <div className="text-xs font-semibold text-teal-700 mb-1">
                  Read-Only Student Access
                </div>
                <h2 className="font-display text-xl font-bold text-slate-900 mb-2">
                  Student Portal
                </h2>
                <p className="text-sm text-slate-600 leading-relaxed">
                  View your personal profile, subject-wise marks across all exams, attendance,
                  overall grade, class rank, interactive progress charts, and teacher remarks.
                </p>
              </div>
              <div>
                <button
                  onClick={() => onSelectRole('STUDENT')}
                  className="w-full sm:w-auto px-5 py-2.5 text-sm font-semibold text-white bg-teal-700 rounded-lg hover:bg-teal-800 transition-colors whitespace-nowrap shrink-0"
                >
                  Login as Student
                </button>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-blue-100 bg-white/80 px-6 py-4 text-center text-xs text-slate-500">
        Student Academic Performance and Progress Tracking System · College Micro Project
      </footer>
    </div>
  );
}
