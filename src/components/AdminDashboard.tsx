import { FormEvent, useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  UserCog,
  LogOut,
  Plus,
  Trash2,
  ArrowRightLeft,
} from 'lucide-react';
import { apiRequest, ApiError } from '../api';
import { AdminDashboardData, SessionState } from '../types';

type AdminTab = 'overview' | 'teachers' | 'students';

interface AdminDashboardProps {
  session: SessionState;
  activeTab: AdminTab;
  onChangeTab: (tab: AdminTab) => void;
  onLogout: () => void;
  onForbidden: () => void;
}

export function AdminDashboard({
  session,
  activeTab,
  onChangeTab,
  onLogout,
  onForbidden,
}: AdminDashboardProps) {
  const [data, setData] = useState<AdminDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Create teacher / admin form
  const [newRole, setNewRole] = useState<'TEACHER' | 'ADMIN'>('TEACHER');
  const [newUsername, setNewUsername] = useState('');
  const [newFullName, setNewFullName] = useState('');
  const [newPassword, setNewPassword] = useState('');

  // Reassign student modal/inline state
  const [reassignTargetId, setReassignTargetId] = useState<number | null>(null);
  const [reassignTeacherId, setReassignTeacherId] = useState<string>('');

  async function fetchDashboard() {
    try {
      const res = await apiRequest<AdminDashboardData>('/api/admin/dashboard', {
        token: session.token,
      });
      setData(res);
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        onForbidden();
      } else if (err instanceof ApiError && err.status === 401) {
        onLogout();
      } else {
        setBanner({
          type: 'error',
          text: err instanceof Error ? err.message : 'Unable to load admin dashboard.',
        });
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchDashboard();
  }, [session.token]);

  async function handleCreateUser(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    if (newUsername.trim().length < 3) {
      setBanner({ type: 'error', text: 'Username must be at least 3 characters.' });
      return;
    }
    if (newPassword.length < 6) {
      setBanner({ type: 'error', text: 'Password must be at least 6 characters.' });
      return;
    }
    setBusy(true);
    try {
      await apiRequest('/api/admin/users', {
        method: 'POST',
        token: session.token,
        body: {
          role: newRole,
          username: newUsername.trim(),
          fullName: newFullName.trim() || newUsername.trim(),
          password: newPassword,
        },
      });
      setBanner({
        type: 'success',
        text: `Created ${newRole.toLowerCase()} account '${newUsername.trim()}'.`,
      });
      setNewUsername('');
      setNewFullName('');
      setNewPassword('');
      await fetchDashboard();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to create account.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteTeacher(id: string, username: string) {
    setBanner(null);
    setBusy(true);
    try {
      await apiRequest(`/api/admin/teachers/${id}`, {
        method: 'DELETE',
        token: session.token,
      });
      setBanner({ type: 'success', text: `Deleted teacher account '${username}'.` });
      await fetchDashboard();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to delete teacher account.',
      });
    } finally {
      setBusy(false);
    }
  }

  async function handleReassignStudent(studentId: number) {
    if (!reassignTeacherId) return;
    setBanner(null);
    setBusy(true);
    try {
      await apiRequest(`/api/admin/students/${studentId}/reassign`, {
        method: 'PUT',
        token: session.token,
        body: { teacherUserId: reassignTeacherId },
      });
      setBanner({ type: 'success', text: 'Student reassigned to selected teacher.' });
      setReassignTargetId(null);
      setReassignTeacherId('');
      await fetchDashboard();
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to reassign student.',
      });
    } finally {
      setBusy(false);
    }
  }

  const navItems: { id: AdminTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'teachers', label: 'Teachers & Admins', icon: UserCog },
    { id: 'students', label: 'All Students', icon: Users },
  ];

  const activeTitle = navItems.find((n) => n.id === activeTab)?.label || 'Overview';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      <aside className="w-full lg:w-64 bg-gradient-to-b from-blue-900 via-blue-800 to-indigo-900 text-white flex flex-col justify-between shrink-0">
        <div>
          <div className="px-6 py-5 border-b border-white/15">
            <div className="font-display text-base font-bold text-white whitespace-nowrap">
              Academic Tracker
            </div>
            <div className="text-xs text-blue-200 mt-0.5">Administrator Console</div>
          </div>

          <nav className="p-3 flex lg:flex-col gap-1 overflow-x-auto">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  onClick={() => {
                    setBanner(null);
                    onChangeTab(item.id);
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

      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-blue-100 px-6 lg:px-8 py-4 flex items-center justify-between gap-4">
          <div className="text-sm font-semibold text-slate-900 truncate">
            Admin Dashboard <span className="text-blue-300 mx-1">/</span>{' '}
            <span className="text-blue-700">{activeTitle}</span>
          </div>
        </header>

        <main className="flex-1 p-6 lg:p-8 max-w-6xl w-full space-y-6">
          {banner && (
            <div
              role="alert"
              className={`p-3.5 rounded-lg border text-sm flex items-center justify-between gap-3 ${
                banner.type === 'error'
                  ? 'bg-red-50 border-red-200 text-red-700'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              <span>{banner.text}</span>
              <button onClick={() => setBanner(null)} className="text-xs font-semibold underline shrink-0">
                Dismiss
              </button>
            </div>
          )}

          {loading || !data ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Loading institution records...
            </div>
          ) : (
            <>
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-gradient-to-br from-indigo-50 to-white border border-indigo-200 rounded-xl p-5">
                      <div className="text-xs font-semibold text-indigo-800 mb-1">Administrators</div>
                      <div className="font-mono-data text-2xl font-bold text-indigo-700">
                        {data.totalAdmins}
                      </div>
                      <div className="text-xs text-slate-600 mt-1">Active admin accounts</div>
                    </div>

                    <div className="bg-gradient-to-br from-blue-50 to-white border border-blue-200 rounded-xl p-5">
                      <div className="text-xs font-semibold text-blue-800 mb-1">Teachers</div>
                      <div className="font-mono-data text-2xl font-bold text-blue-700">
                        {data.totalTeachers}
                      </div>
                      <div className="text-xs text-slate-600 mt-1">Faculty accounts</div>
                    </div>

                    <div className="bg-gradient-to-br from-teal-50 to-white border border-teal-200 rounded-xl p-5">
                      <div className="text-xs font-semibold text-teal-800 mb-1">Students</div>
                      <div className="font-mono-data text-2xl font-bold text-teal-700">
                        {data.totalStudents}
                      </div>
                      <div className="text-xs text-slate-600 mt-1">Enrolled across classes</div>
                    </div>

                    <div className="bg-gradient-to-br from-slate-50 to-white border border-slate-200 rounded-xl p-5">
                      <div className="text-xs font-semibold text-slate-700 mb-1">Curriculum Subjects</div>
                      <div className="font-mono-data text-2xl font-bold text-slate-900">
                        {data.totalSubjects}
                      </div>
                      <div className="text-xs text-slate-600 mt-1">Configured by faculty</div>
                    </div>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <h2 className="font-display text-base font-bold text-slate-900 mb-4">
                      Faculty Roster Summary
                    </h2>
                    {data.teachers.length === 0 ? (
                      <p className="text-sm text-slate-500">No teacher accounts created yet.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                              <th className="py-2.5 pr-3">Username</th>
                              <th className="py-2.5 pr-3">Name</th>
                              <th className="py-2.5 pr-3">Students</th>
                              <th className="py-2.5">Subjects</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.teachers.map((t) => (
                              <tr key={t.id} className="border-b border-slate-100">
                                <td className="py-2.5 pr-3 font-mono-data text-xs font-semibold text-blue-700">
                                  {t.username}
                                </td>
                                <td className="py-2.5 pr-3 font-medium text-slate-900">{t.fullName}</td>
                                <td className="py-2.5 pr-3 font-mono-data">{t.studentCount}</td>
                                <td className="py-2.5 font-mono-data">{t.subjectCount}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'teachers' && (
                <div className="space-y-6">
                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <h2 className="font-display text-base font-bold text-slate-900 mb-4">
                      Create Teacher or Admin Account
                    </h2>
                    <form onSubmit={handleCreateUser} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 items-end">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Role</label>
                        <select
                          value={newRole}
                          onChange={(e) => setNewRole(e.target.value as 'TEACHER' | 'ADMIN')}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        >
                          <option value="TEACHER">Teacher</option>
                          <option value="ADMIN">Administrator</option>
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Full Name</label>
                        <input
                          type="text"
                          value={newFullName}
                          onChange={(e) => setNewFullName(e.target.value)}
                          placeholder="e.g., Prof. Sharma"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Username</label>
                        <input
                          type="text"
                          value={newUsername}
                          onChange={(e) => setNewUsername(e.target.value)}
                          placeholder="min 3 chars"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Password</label>
                        <input
                          type="password"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="min 6 chars"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="sm:col-span-2 lg:col-span-4">
                        <button
                          type="submit"
                          disabled={busy}
                          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
                        >
                          <Plus className="w-4 h-4" />
                          {busy ? 'Creating...' : 'Create Account'}
                        </button>
                      </div>
                    </form>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <h3 className="font-display text-base font-bold text-slate-900 mb-4">
                      Teacher Accounts ({data.teachers.length})
                    </h3>
                    {data.teachers.length === 0 ? (
                      <p className="text-sm text-slate-500">No teachers registered yet.</p>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                              <th className="py-2.5 pr-3">Username</th>
                              <th className="py-2.5 pr-3">Full Name</th>
                              <th className="py-2.5 pr-3">Students</th>
                              <th className="py-2.5 pr-3">Subjects</th>
                              <th className="py-2.5">Actions</th>
                            </tr>
                          </thead>
                          <tbody>
                            {data.teachers.map((t) => (
                              <tr key={t.id} className="border-b border-slate-100">
                                <td className="py-2.5 pr-3 font-mono-data text-xs font-semibold text-blue-700">
                                  {t.username}
                                </td>
                                <td className="py-2.5 pr-3 font-medium">{t.fullName}</td>
                                <td className="py-2.5 pr-3 font-mono-data">{t.studentCount}</td>
                                <td className="py-2.5 pr-3 font-mono-data">{t.subjectCount}</td>
                                <td className="py-2.5">
                                  <button
                                    type="button"
                                    disabled={busy}
                                    onClick={() => handleDeleteTeacher(t.id, t.username)}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100 disabled:opacity-50"
                                  >
                                    <Trash2 className="w-3 h-3" /> Delete
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {activeTab === 'students' && (
                <div className="bg-white border border-slate-200 rounded-xl p-6">
                  <h2 className="font-display text-base font-bold text-slate-900 mb-4">
                    All Enrolled Students ({data.students.length})
                  </h2>
                  {data.students.length === 0 ? (
                    <p className="text-sm text-slate-500">No student records exist yet.</p>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-blue-50/70 border-b border-blue-100 text-left text-xs font-semibold text-blue-900">
                            <th className="py-3 px-3">USN</th>
                            <th className="py-3 px-3">Name</th>
                            <th className="py-3 px-3">Branch</th>
                            <th className="py-3 px-3">Assigned Teacher</th>
                            <th className="py-3 px-3">Overall %</th>
                            <th className="py-3 px-3">Grade</th>
                            <th className="py-3 px-3">Reassign</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.students.map((stu) => (
                            <tr key={stu.id} className="border-b border-slate-100">
                              <td className="py-3 px-3 font-mono-data text-xs font-semibold">{stu.rollNumber}</td>
                              <td className="py-3 px-3 font-medium text-slate-900">{stu.name}</td>
                              <td className="py-3 px-3 text-slate-600">{stu.className}</td>
                              <td className="py-3 px-3 font-mono-data text-xs text-blue-700">{stu.teacherUsername}</td>
                              <td className="py-3 px-3 font-mono-data">
                                {stu.overallPercentage !== null ? `${stu.overallPercentage}%` : 'Pending'}
                              </td>
                              <td className="py-3 px-3 font-mono-data">{stu.grade}</td>
                              <td className="py-3 px-3">
                                {reassignTargetId === stu.id ? (
                                  <div className="flex items-center gap-2">
                                    <select
                                      value={reassignTeacherId}
                                      onChange={(e) => setReassignTeacherId(e.target.value)}
                                      className="px-2 py-1 text-xs border border-slate-300 rounded bg-white"
                                    >
                                      <option value="">Select teacher...</option>
                                      {data.teachers.map((t) => (
                                        <option key={t.id} value={t.id}>
                                          {t.username}
                                        </option>
                                      ))}
                                    </select>
                                    <button
                                      type="button"
                                      disabled={busy || !reassignTeacherId}
                                      onClick={() => handleReassignStudent(stu.id)}
                                      className="px-2 py-1 text-xs font-semibold text-white bg-blue-700 rounded hover:bg-blue-800 disabled:opacity-50"
                                    >
                                      Save
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setReassignTargetId(null)}
                                      className="px-2 py-1 text-xs text-slate-600 hover:underline"
                                    >
                                      Cancel
                                    </button>
                                  </div>
                                ) : (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setReassignTargetId(stu.id);
                                      setReassignTeacherId(stu.teacherUserId);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-100"
                                  >
                                    <ArrowRightLeft className="w-3 h-3" /> Change Teacher
                                  </button>
                                )}
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
