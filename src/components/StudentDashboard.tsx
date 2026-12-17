import { ChangeEvent, FormEvent, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  User,
  BarChart3,
  Table2,
  MessageSquareText,
  LogOut,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  Search,
  ArrowUpDown,
  Award,
  TrendingUp,
  CalendarCheck,
  GraduationCap,
  Camera,
  KeyRound,
  Trash2,
  Calculator,
} from 'lucide-react';
import { apiRequest, ApiError } from '../api';
import { SessionState, StudentProfileData } from '../types';
import { ExamTrendLineChart, SubjectAverageBarChart } from './Charts';
import { SemesterGpaSection } from './SemesterGpaSection';

type StudentSection = 'overview' | 'profile' | 'semesters' | 'charts' | 'marks' | 'remarks';
type SubjectSortKey = 'subjectCode' | 'subjectName' | 'averagePercentage' | 'attendancePercentage';

interface StudentDashboardProps {
  session: SessionState;
  onLogout: () => void;
  onForbidden: () => void;
}

export function StudentDashboard({ session, onLogout, onForbidden }: StudentDashboardProps) {
  const [profile, setProfile] = useState<StudentProfileData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [activeSection, setActiveSection] = useState<StudentSection>('overview');
  const [subjectSearch, setSubjectSearch] = useState('');
  const [sortKey, setSortKey] = useState<SubjectSortKey>('subjectCode');
  const [sortAsc, setSortAsc] = useState(true);

  // Profile photo & password state
  const [profileBanner, setProfileBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [passBusy, setPassBusy] = useState(false);

  useEffect(() => {
    setLoading(true);
    apiRequest<StudentProfileData>('/api/student/profile', { token: session.token })
      .then(setProfile)
      .catch((err) => {
        if (err instanceof ApiError && err.status === 403) {
          onForbidden();
        } else if (err instanceof ApiError && err.status === 401) {
          onLogout();
        } else {
          setError(err instanceof Error ? err.message : 'Unable to load academic profile.');
        }
      })
      .finally(() => setLoading(false));
  }, [session.token]);

  const filteredRows = useMemo(() => {
    if (!profile) return [];
    const q = subjectSearch.trim().toLowerCase();
    const rows = profile.subjectRows.filter(
      (r) => r.subjectCode.toLowerCase().includes(q) || r.subjectName.toLowerCase().includes(q)
    );
    return [...rows].sort((a, b) => {
      const av = a[sortKey] ?? -1;
      const bv = b[sortKey] ?? -1;
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortAsc ? av - bv : bv - av;
      }
      return sortAsc ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
    });
  }, [profile, subjectSearch, sortKey, sortAsc]);

  const subjectChartItems = useMemo(() => {
    if (!profile) return [];
    return profile.subjectRows.map((r) => ({
      label: r.subjectCode,
      value: r.averagePercentage ?? 0,
      isWeak: r.weak,
    }));
  }, [profile]);

  function toggleSort(key: SubjectSortKey) {
    if (sortKey === key) setSortAsc(!sortAsc);
    else {
      setSortKey(key);
      setSortAsc(true);
    }
  }

  function handlePhotoSelect(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setProfileBanner(null);

    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setProfileBanner({ type: 'error', text: 'Please select a PNG, JPG, or WEBP image.' });
      return;
    }
    if (file.size > 1_500_000) {
      setProfileBanner({ type: 'error', text: 'Image must be smaller than 1.5 MB.' });
      return;
    }

    const reader = new FileReader();
    reader.onload = async () => {
      const dataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!dataUrl) return;
      setPhotoBusy(true);
      try {
        const res = await apiRequest<{ photoUrl: string | null; message: string }>('/api/student/photo', {
          method: 'PUT',
          token: session.token,
          body: { photoUrl: dataUrl },
        });
        setProfile((prev) => (prev ? { ...prev, photoUrl: res.photoUrl } : prev));
        setProfileBanner({ type: 'success', text: res.message });
      } catch (err) {
        setProfileBanner({
          type: 'error',
          text: err instanceof Error ? err.message : 'Unable to upload photo.',
        });
      } finally {
        setPhotoBusy(false);
      }
    };
    reader.readAsDataURL(file);
  }

  async function handleRemovePhoto() {
    setProfileBanner(null);
    setPhotoBusy(true);
    try {
      const res = await apiRequest<{ photoUrl: string | null; message: string }>('/api/student/photo', {
        method: 'PUT',
        token: session.token,
        body: { photoUrl: '' },
      });
      setProfile((prev) => (prev ? { ...prev, photoUrl: res.photoUrl } : prev));
      setProfileBanner({ type: 'success', text: res.message });
    } catch (err) {
      setProfileBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to remove photo.',
      });
    } finally {
      setPhotoBusy(false);
    }
  }

  async function handleChangePassword(e: FormEvent) {
    e.preventDefault();
    setProfileBanner(null);

    if (!currentPassword) {
      setProfileBanner({ type: 'error', text: 'Enter your current password.' });
      return;
    }
    if (newPassword.length < 6) {
      setProfileBanner({ type: 'error', text: 'New password must be at least 6 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setProfileBanner({ type: 'error', text: 'New password and confirmation do not match.' });
      return;
    }

    setPassBusy(true);
    try {
      const res = await apiRequest<{ message: string }>('/api/student/password', {
        method: 'PUT',
        token: session.token,
        body: { currentPassword, newPassword },
      });
      setProfileBanner({ type: 'success', text: res.message });
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
    } catch (err) {
      setProfileBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update password.',
      });
    } finally {
      setPassBusy(false);
    }
  }

  const navLinks: { id: StudentSection; label: string; icon: typeof User }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'profile', label: 'Profile', icon: User },
    { id: 'semesters', label: 'Semester & GPA', icon: Calculator },
    { id: 'charts', label: 'Progress Charts', icon: BarChart3 },
    { id: 'marks', label: 'Marks & Attendance', icon: Table2 },
    { id: 'remarks', label: 'Teacher Remarks', icon: MessageSquareText },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Colored Sidebar */}
      <aside className="w-full lg:w-64 bg-gradient-to-b from-blue-900 via-blue-800 to-indigo-900 text-white flex flex-col justify-between shrink-0">
        <div>
          <div className="px-6 py-5 border-b border-white/15">
            <div className="font-display text-base font-bold text-white whitespace-nowrap">
              Student Portal
            </div>
            <div className="text-xs text-blue-200 mt-0.5">Academic Dashboard</div>
          </div>

          <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
            {navLinks.map((item) => {
              const Icon = item.icon;
              const isActive = activeSection === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setProfileBanner(null);
                    setActiveSection(item.id);
                  }}
                  className={`flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                    isActive
                      ? 'bg-white text-blue-900 shadow-sm'
                      : 'text-blue-100 hover:bg-white/10 hover:text-white'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="p-4 border-t border-white/15">
          <div className="text-xs text-blue-200 mb-2">
            Signed in as <span className="font-semibold text-white">{session.user.username}</span>
          </div>
          <button
            onClick={onLogout}
            className="w-full inline-flex items-center justify-center gap-2 px-3 py-2 text-sm font-semibold text-white bg-white/10 border border-white/20 rounded-lg hover:bg-white/20 transition-colors whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            Logout
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-blue-100 px-6 lg:px-8 py-4 flex items-center justify-between gap-4">
          <div className="text-sm font-semibold text-slate-900 truncate">
            Student Academic Dashboard <span className="text-blue-300 mx-1">/</span>{' '}
            <span className="text-blue-700">
              {navLinks.find((l) => l.id === activeSection)?.label}
            </span>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-6xl w-full space-y-6">
          {error && (
            <div className="p-4 rounded-lg bg-red-50 border border-red-200 text-red-700 text-sm">
              {error}
            </div>
          )}

          {loading || !profile ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Loading your academic report...
            </div>
          ) : (
            <>
              {/* OVERVIEW HOME SCREEN ONLY */}
              {activeSection === 'overview' && (
                <div className="space-y-6">
                  {profile.weakSubjects.length > 0 && (
                    <div
                      role="alert"
                      className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 text-red-800"
                    >
                      <AlertTriangle className="w-5 h-5 text-red-700 mt-0.5 shrink-0" />
                      <div className="text-sm">
                        <span className="font-bold">Weak-Subject Alert (Below 40%):</span>{' '}
                        You currently need extra focus in{' '}
                        <span className="font-semibold">{profile.weakSubjects.join(', ')}</span>.
                      </div>
                    </div>
                  )}

                  {/* Welcome Summary Banner */}
                  <section className="bg-gradient-to-r from-blue-700 via-blue-600 to-indigo-700 text-white rounded-xl p-6 lg:p-8 shadow-sm flex flex-wrap items-center gap-5">
                    {profile.photoUrl ? (
                      <img
                        src={profile.photoUrl}
                        alt={profile.name}
                        className="w-16 h-16 rounded-xl object-cover border-2 border-white/40 shrink-0"
                      />
                    ) : (
                      <div className="w-16 h-16 rounded-xl bg-white/15 border border-white/25 flex items-center justify-center shrink-0">
                        <GraduationCap className="w-8 h-8 text-white" />
                      </div>
                    )}
                    <div>
                      <div className="text-xs font-medium text-blue-100 mb-1">Welcome Back</div>
                      <h1 className="font-display text-2xl lg:text-3xl font-bold text-white">
                        {profile.name}
                      </h1>
                      <p className="text-sm text-blue-100 mt-1">
                        USN: <span className="font-mono-data font-semibold text-white">{profile.rollNumber}</span>{' '}
                        <span aria-hidden="true">·</span> Branch: {profile.className}{' '}
                        <span aria-hidden="true">·</span> Semester:{' '}
                        <span className="font-semibold text-white">
                          {profile.semester ? `Semester ${profile.semester}` : 'Not set'}
                        </span>
                      </p>
                    </div>
                  </section>

                  {/* Color-Accented KPI Summary Row */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-gradient-to-br from-blue-50 to-white border border-blue-200 rounded-xl p-5">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold text-blue-800">Overall Percentage</span>
                        <TrendingUp className="w-4 h-4 text-blue-700" />
                      </div>
                      <div className="font-mono-data text-2xl font-bold text-blue-700">
                        {profile.totalMax > 0 ? `${profile.overallPercentage}%` : '—'}
                      </div>
                      <div className="text-xs text-slate-600 mt-1 font-mono-data">
                        {profile.totalMax > 0
                          ? `${profile.totalObtained} / ${profile.totalMax} total marks`
                          : 'No marks recorded yet'}
                      </div>
                    </div>

                    <div
                      className={`rounded-xl p-5 border ${
                        profile.status === 'Fail'
                          ? 'bg-gradient-to-br from-red-50 to-white border-red-200'
                          : 'bg-gradient-to-br from-emerald-50 to-white border-emerald-200'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span
                          className={`text-xs font-semibold ${
                            profile.status === 'Fail' ? 'text-red-800' : 'text-emerald-800'
                          }`}
                        >
                          Grade &amp; Result
                        </span>
                        <Award
                          className={`w-4 h-4 ${
                            profile.status === 'Fail' ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        />
                      </div>
                      <div className="font-mono-data text-2xl font-bold text-slate-900">
                        {profile.grade}
                        {profile.totalMax > 0 && (
                          <span className="ml-2 text-sm font-semibold text-blue-700">
                            · SGPA {profile.sgpa.toFixed(2)}
                          </span>
                        )}
                      </div>
                      <div className="mt-1">
                        {profile.status === 'Pass' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <CheckCircle2 className="w-3.5 h-3.5" /> Pass
                          </span>
                        ) : profile.status === 'Fail' ? (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                            <XCircle className="w-3.5 h-3.5" /> Fail
                          </span>
                        ) : (
                          <span className="text-xs text-slate-500">Pending</span>
                        )}
                      </div>
                    </div>

                    <div className="bg-gradient-to-br from-indigo-50 to-white border border-indigo-200 rounded-xl p-5">
                      <div className="flex items-center justify-between mb-2">
                        <span className="text-xs font-semibold text-indigo-800">Class Rank</span>
                        <Award className="w-4 h-4 text-indigo-700" />
                      </div>
                      <div className="font-mono-data text-2xl font-bold text-indigo-700">
                        {profile.totalMax > 0 ? `#${profile.classRank}` : '—'}
                      </div>
                      <div className="text-xs text-slate-600 mt-1">
                        {profile.totalMax > 0
                          ? `Out of ${profile.totalStudents} students`
                          : 'Marks pending'}
                      </div>
                    </div>

                    <div
                      className={`rounded-xl p-5 border ${
                        profile.overallAttendance < 75
                          ? 'bg-gradient-to-br from-amber-50 to-white border-amber-200'
                          : 'bg-gradient-to-br from-teal-50 to-white border-teal-200'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-2">
                        <span
                          className={`text-xs font-semibold ${
                            profile.overallAttendance < 75 ? 'text-amber-800' : 'text-teal-800'
                          }`}
                        >
                          Overall Attendance
                        </span>
                        <CalendarCheck
                          className={`w-4 h-4 ${
                            profile.overallAttendance < 75 ? 'text-amber-700' : 'text-teal-700'
                          }`}
                        />
                      </div>
                      <div
                        className={`font-mono-data text-2xl font-bold ${
                          profile.hasAttendance && profile.overallAttendance < 75 ? 'text-amber-700' : 'text-teal-700'
                        }`}
                      >
                        {profile.hasAttendance ? `${profile.overallAttendance}%` : '—'}
                      </div>
                      <div className="text-xs text-slate-600 mt-1">
                        {profile.hasAttendance ? 'Minimum target: 75%' : 'Not recorded yet'}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* PROFILE SECTION */}
              {activeSection === 'profile' && (
                <div className="space-y-6">
                  {profileBanner && (
                    <div
                      role="alert"
                      className={`p-3.5 rounded-lg border text-sm flex items-center justify-between gap-3 ${
                        profileBanner.type === 'error'
                          ? 'bg-red-50 border-red-200 text-red-700'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                      }`}
                    >
                      <span>{profileBanner.text}</span>
                      <button
                        onClick={() => setProfileBanner(null)}
                        className="text-xs font-semibold underline shrink-0"
                      >
                        Dismiss
                      </button>
                    </div>
                  )}

                  {/* Student Details & Add Photo */}
                  <section className="bg-white border border-blue-100 rounded-xl p-6 shadow-sm">
                    <h2 className="font-display text-lg font-bold text-slate-900 mb-5">
                      Student Profile
                    </h2>

                    <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6 pb-6 border-b border-slate-200">
                      {profile.photoUrl ? (
                        <img
                          src={profile.photoUrl}
                          alt={profile.name}
                          className="w-24 h-24 rounded-xl object-cover border border-blue-200 shrink-0"
                        />
                      ) : (
                        <div className="w-24 h-24 rounded-xl bg-blue-50 border border-blue-200 flex items-center justify-center text-blue-700 font-display text-2xl font-bold shrink-0">
                          {profile.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}

                      <div className="space-y-2">
                        <div className="text-sm font-semibold text-slate-900">Profile Photo</div>
                        <p className="text-xs text-slate-500">
                          Upload a PNG, JPG, or WEBP photo (max 1.5 MB). Your photo also appears on
                          your teacher&apos;s student list.
                        </p>
                        <div className="flex flex-wrap items-center gap-2.5 pt-1">
                          <label className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 cursor-pointer transition-colors">
                            <Camera className="w-3.5 h-3.5" />
                            <span>{photoBusy ? 'Uploading...' : profile.photoUrl ? 'Change Photo' : 'Add Photo'}</span>
                            <input
                              type="file"
                              accept="image/png,image/jpeg,image/webp"
                              onChange={handlePhotoSelect}
                              disabled={photoBusy}
                              className="hidden"
                            />
                          </label>
                          {profile.photoUrl && (
                            <button
                              type="button"
                              onClick={handleRemovePhoto}
                              disabled={photoBusy}
                              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded-lg hover:bg-red-100 transition-colors"
                            >
                              <Trash2 className="w-3.5 h-3.5" />
                              Remove Photo
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 pt-6">
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                        <div className="text-xs font-medium text-slate-500 mb-1">Name</div>
                        <div className="text-sm font-bold text-slate-900">{profile.name}</div>
                      </div>
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                        <div className="text-xs font-medium text-slate-500 mb-1">USN</div>
                        <div className="font-mono-data text-sm font-bold text-blue-700">
                          {profile.rollNumber}
                        </div>
                      </div>
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                        <div className="text-xs font-medium text-slate-500 mb-1">Branch</div>
                        <div className="text-sm font-bold text-slate-900">{profile.className}</div>
                      </div>
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                        <div className="text-xs font-medium text-slate-500 mb-1">Current Semester</div>
                        <div className="text-sm font-bold text-slate-900">
                          {profile.semester ? `Semester ${profile.semester}` : 'Not set by teacher'}
                        </div>
                      </div>
                      <div className="bg-slate-50 border border-slate-200 rounded-lg p-4">
                        <div className="text-xs font-medium text-slate-500 mb-1">Username</div>
                        <div className="font-mono-data text-sm font-bold text-slate-900">
                          {profile.username}
                        </div>
                      </div>
                    </div>
                  </section>

                  {/* Password Change Form */}
                  <section className="bg-white border border-blue-100 rounded-xl p-6 shadow-sm">
                    <div className="flex items-center gap-2 mb-1">
                      <KeyRound className="w-4 h-4 text-blue-700" />
                      <h2 className="font-display text-base font-bold text-slate-900">
                        Change Password
                      </h2>
                    </div>
                    <p className="text-xs text-slate-500 mb-5">
                      Update your student portal password (minimum 6 characters).
                    </p>

                    <form onSubmit={handleChangePassword} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Current Password
                        </label>
                        <input
                          type="password"
                          value={currentPassword}
                          onChange={(e) => setCurrentPassword(e.target.value)}
                          placeholder="Enter current password"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          New Password
                        </label>
                        <input
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Min 6 characters"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Confirm New Password
                        </label>
                        <input
                          type="password"
                          value={confirmPassword}
                          onChange={(e) => setConfirmPassword(e.target.value)}
                          placeholder="Re-enter new password"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                      <div className="sm:col-span-3">
                        <button
                          type="submit"
                          disabled={passBusy}
                          className="px-5 py-2.5 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors"
                        >
                          {passBusy ? 'Updating...' : 'Update Password'}
                        </button>
                      </div>
                    </form>
                  </section>
                </div>
              )}

              {/* SEMESTER & GPA SECTION */}
              {activeSection === 'semesters' && (
                <SemesterGpaSection
                  mode="student"
                  token={session.token}
                  onForbidden={onForbidden}
                  onUnauthorized={onLogout}
                />
              )}

              {/* PROGRESS CHARTS SECTION */}
              {activeSection === 'charts' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                  <div className="bg-white border border-blue-100 rounded-xl p-6 shadow-sm">
                    <h2 className="font-display text-base font-bold text-slate-900 mb-1">
                      Performance Across Exams
                    </h2>
                    <p className="text-xs text-slate-500 mb-4">
                      Average score progression across teacher-entered tests and assessments.
                    </p>
                    {profile.totalMax === 0 ? (
                      <div className="h-64 flex items-center justify-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
                        No exam marks recorded yet.
                      </div>
                    ) : (
                      <ExamTrendLineChart examTrend={profile.examTrend} />
                    )}
                  </div>

                  <div className="bg-white border border-blue-100 rounded-xl p-6 shadow-sm">
                    <h2 className="font-display text-base font-bold text-slate-900 mb-1">
                      Subject-wise Marks (%)
                    </h2>
                    <p className="text-xs text-slate-500 mb-4">
                      Subjects below 40% are flagged in crimson.
                    </p>
                    {profile.subjectRows.length === 0 || profile.totalMax === 0 ? (
                      <div className="h-64 flex items-center justify-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
                        No subject marks recorded yet.
                      </div>
                    ) : (
                      <SubjectAverageBarChart
                        items={subjectChartItems}
                        datasetLabel="Subject Average (%)"
                      />
                    )}
                  </div>
                </div>
              )}

              {/* MARKS & ATTENDANCE SECTION */}
              {activeSection === 'marks' && (
                <div className="space-y-6">
                  {profile.weakSubjects.length > 0 && (
                    <div
                      role="alert"
                      className="bg-red-50 border border-red-200 rounded-xl p-4 flex items-start gap-3 text-red-800"
                    >
                      <AlertTriangle className="w-5 h-5 text-red-700 mt-0.5 shrink-0" />
                      <div className="text-sm">
                        <span className="font-bold">Weak-Subject Alert (Below 40%):</span>{' '}
                        {profile.weakSubjects.join(', ')}.
                      </div>
                    </div>
                  )}

                  <section className="bg-white border border-blue-100 rounded-xl p-6 shadow-sm">
                    <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                      <div>
                        <h2 className="font-display text-base font-bold text-slate-900">
                          Subject-wise Marks &amp; Attendance
                        </h2>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {(profile.examNames || []).length > 0
                            ? `Scores across ${profile.examNames.join(', ')}.`
                            : 'Scores will appear here once your teacher records tests.'}
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto">
                        <div className="px-3 py-1.5 rounded-lg bg-blue-50 border border-blue-200 font-mono-data text-xs font-bold text-blue-800 whitespace-nowrap">
                          SGPA: {profile.totalMax > 0 ? `${profile.sgpa.toFixed(2)} / 10` : '—'}
                        </div>
                        <div className="relative flex-1 sm:w-64">
                          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                          <input
                            type="text"
                            value={subjectSearch}
                            onChange={(e) => setSubjectSearch(e.target.value)}
                            placeholder="Filter subjects..."
                            className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-blue-50/70 border-b border-blue-100 text-left text-xs font-semibold text-blue-900">
                            <th className="py-3 px-3 cursor-pointer" onClick={() => toggleSort('subjectCode')}>
                              <span className="inline-flex items-center gap-1">
                                Subject <ArrowUpDown className="w-3 h-3" />
                              </span>
                            </th>
                            <th className="py-3 px-2">Credits</th>
                            {(profile.examNames || []).map((examName) => (
                              <th key={examName} className="py-3 px-2 whitespace-nowrap">
                                {examName}
                              </th>
                            ))}
                            <th className="py-3 px-2 cursor-pointer" onClick={() => toggleSort('averagePercentage')}>
                              <span className="inline-flex items-center gap-1">
                                Avg % <ArrowUpDown className="w-3 h-3" />
                              </span>
                            </th>
                            <th className="py-3 px-2">Grade</th>
                            <th className="py-3 px-2">GP</th>
                            <th className="py-3 px-2 cursor-pointer" onClick={() => toggleSort('attendancePercentage')}>
                              <span className="inline-flex items-center gap-1">
                                Attendance <ArrowUpDown className="w-3 h-3" />
                              </span>
                            </th>
                            <th className="py-3 px-3">Status</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredRows.map((row) => (
                            <tr
                              key={row.subjectId}
                              className={`border-b border-slate-100 ${row.weak ? 'bg-red-50/70' : 'hover:bg-blue-50/30'}`}
                            >
                              <td className="py-3 px-3">
                                <span className="font-mono-data text-xs font-semibold text-blue-700 mr-1.5">
                                  {row.subjectCode}
                                </span>
                                <span className="font-medium text-slate-900">{row.subjectName}</span>
                              </td>
                              <td className="py-3 px-2 font-mono-data text-xs text-slate-600">
                                {row.credits ?? 4}
                              </td>
                              {(profile.examNames || []).map((examName) => {
                                const score = row.examScores?.[examName] ?? null;
                                return (
                                  <td key={examName} className="py-3 px-2 font-mono-data whitespace-nowrap">
                                    {score ? `${score.obtained}/${score.max}` : '-'}
                                  </td>
                                );
                              })}
                              <td className={`py-3 px-2 font-mono-data font-semibold ${row.weak ? 'text-red-700' : 'text-blue-700'}`}>
                                {row.averagePercentage !== null ? `${row.averagePercentage}%` : '-'}
                              </td>
                              <td className="py-3 px-2 font-mono-data">{row.grade}</td>
                              <td className="py-3 px-2 font-mono-data text-xs font-semibold text-blue-700">
                                {row.gradePoint !== null && row.gradePoint !== undefined ? row.gradePoint : '-'}
                              </td>
                              <td
                                className={`py-3 px-2 font-mono-data ${
                                  row.attendancePercentage !== null && row.attendancePercentage < 75
                                    ? 'text-amber-700 font-semibold'
                                    : ''
                                }`}
                              >
                                {row.attendancePercentage !== null ? `${row.attendancePercentage}%` : '-'}
                              </td>
                              <td className="py-3 px-3 text-xs">
                                {row.weak ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-red-700">
                                    <AlertTriangle className="w-3.5 h-3.5" /> Weak (&lt;40%)
                                  </span>
                                ) : row.averagePercentage !== null ? (
                                  <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                    <CheckCircle2 className="w-3.5 h-3.5" /> Satisfactory
                                  </span>
                                ) : (
                                  <span className="text-slate-500">Pending</span>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </section>
                </div>
              )}

              {/* TEACHER REMARKS SECTION */}
              {activeSection === 'remarks' && (
                <section className="bg-white border border-blue-100 rounded-xl p-6 shadow-sm">
                  <h2 className="font-display text-base font-bold text-slate-900 mb-3">
                    Teacher Remarks &amp; Feedback
                  </h2>
                  {profile.remarks.length === 0 ? (
                    <p className="text-sm text-slate-500">No remarks have been posted yet.</p>
                  ) : (
                    <div className="divide-y divide-slate-200">
                      {profile.remarks.map((r) => (
                        <div key={r.id} className="py-4">
                          <p className="text-sm text-slate-900 leading-relaxed">{r.message}</p>
                          <p className="text-xs text-blue-700 font-medium mt-1.5">
                            From {r.authorName} <span aria-hidden="true">·</span>{' '}
                            <span className="text-slate-500 font-normal">
                              {r.createdAt.slice(0, 16).replace('T', ' ')}
                            </span>
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </section>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
