import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  LayoutDashboard,
  Users,
  ClipboardEdit,
  CalendarCheck,
  MessageSquareText,
  BookOpen,
  LogOut,
  Search,
  ArrowUpDown,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  KeyRound,
  Pencil,
  Trash2,
  Plus,
  Eye,
  EyeOff,
  UserCircle2,
  Calculator,
} from 'lucide-react';
import { apiRequest, ApiError } from '../api';
import { RemarkItem, SessionState, StudentSummary, TeacherDashboardData } from '../types';
import { SubjectAverageBarChart } from './Charts';
import { SemesterGpaSection } from './SemesterGpaSection';
import { calculateSgpa, marksToGradeInfo, round2 } from '../utils/gpa';

type TeacherTab = 'overview' | 'students' | 'marks' | 'semesters' | 'attendance' | 'subjects' | 'remarks';
type SortKey = 'rollNumber' | 'name' | 'className' | 'overallPercentage' | 'overallAttendance' | 'grade';

interface TeacherDashboardProps {
  session: SessionState;
  activeTab: TeacherTab;
  onChangeTab: (tab: TeacherTab) => void;
  onLogout: () => void;
  onForbidden: () => void;
}

export function TeacherDashboard({
  session,
  activeTab,
  onChangeTab,
  onLogout,
  onForbidden,
}: TeacherDashboardProps) {
  const [data, setData] = useState<TeacherDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);

  // Student form state
  const [editingStudent, setEditingStudent] = useState<StudentSummary | null>(null);
  const [stuName, setStuName] = useState('');
  const [stuRoll, setStuRoll] = useState('');
  const [stuClass, setStuClass] = useState('');
  const [stuSemester, setStuSemester] = useState('');
  const [stuUsername, setStuUsername] = useState('');
  const [stuPassword, setStuPassword] = useState('');

  // Inline password reset, profile preview, password reveal, & delete confirmation modals
  const [passwordTarget, setPasswordTarget] = useState<StudentSummary | null>(null);
  const [newResetPassword, setNewResetPassword] = useState('');
  const [deleteTarget, setDeleteTarget] = useState<StudentSummary | null>(null);
  const [viewingStudentId, setViewingStudentId] = useState<number | null>(null);
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({});

  // Table search & sort
  const [searchQuery, setSearchQuery] = useState('');
  const [sortKey, setSortKey] = useState<SortKey>('rollNumber');
  const [sortAsc, setSortAsc] = useState(true);

  // Marks form
  const [marksStudentId, setMarksStudentId] = useState<number>(0);
  const [marksSubjectId, setMarksSubjectId] = useState<number>(0);
  const [marksExam, setMarksExam] = useState<string>('');
  const [marksValue, setMarksValue] = useState<string>('');
  const [marksMax, setMarksMax] = useState<string>('');

  // Attendance form
  const [attStudentId, setAttStudentId] = useState<number>(0);
  const [attSubjectId, setAttSubjectId] = useState<number>(0);
  const [attValue, setAttValue] = useState<string>('');

  // Subjects form
  const [subjCode, setSubjCode] = useState('');
  const [subjName, setSubjName] = useState('');
  const [subjCredits, setSubjCredits] = useState('');

  // Remarks form
  const [remarkStudentId, setRemarkStudentId] = useState<number>(0);
  const [remarkText, setRemarkText] = useState('');
  const [remarksList, setRemarksList] = useState<RemarkItem[]>([]);
  const [saving, setSaving] = useState(false);

  async function fetchDashboard() {
    try {
      const res = await apiRequest<TeacherDashboardData>('/api/teacher/dashboard', {
        token: session.token,
      });
      setData(res);
      if (res.students.length > 0) {
        setMarksStudentId((prev) => (res.students.some((s) => s.id === prev) ? prev : res.students[0].id));
        setAttStudentId((prev) => (res.students.some((s) => s.id === prev) ? prev : res.students[0].id));
        setRemarkStudentId((prev) => (res.students.some((s) => s.id === prev) ? prev : res.students[0].id));
      }
      if (res.subjects.length > 0) {
        setMarksSubjectId((prev) => (res.subjects.some((s) => s.id === prev) ? prev : res.subjects[0].id));
        setAttSubjectId((prev) => (res.subjects.some((s) => s.id === prev) ? prev : res.subjects[0].id));
      }
    } catch (err) {
      if (err instanceof ApiError && err.status === 403) {
        onForbidden();
      } else if (err instanceof ApiError && err.status === 401) {
        onLogout();
      } else {
        setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Failed to load dashboard.' });
      }
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchDashboard();
  }, [session.token]);

  useEffect(() => {
    if (!remarkStudentId) {
      setRemarksList([]);
      return;
    }
    apiRequest<RemarkItem[]>(`/api/teacher/students/${remarkStudentId}/remarks`, {
      token: session.token,
    })
      .then(setRemarksList)
      .catch(() => setRemarksList([]));
  }, [remarkStudentId, session.token]);

  const filteredStudents = useMemo(() => {
    if (!data) return [];
    const q = searchQuery.trim().toLowerCase();
    const list = data.students.filter(
      (s) =>
        s.name.toLowerCase().includes(q) ||
        s.rollNumber.toLowerCase().includes(q) ||
        s.className.toLowerCase().includes(q) ||
        s.username.toLowerCase().includes(q)
    );
    return [...list].sort((a, b) => {
      const av = a[sortKey];
      const bv = b[sortKey];
      if (typeof av === 'number' && typeof bv === 'number') {
        return sortAsc ? av - bv : bv - av;
      }
      return sortAsc ? String(av).localeCompare(String(bv)) : String(bv).localeCompare(String(av));
    });
  }, [data, searchQuery, sortKey, sortAsc]);

  const classSubjectAverages = useMemo(() => {
    if (!data) return [];
    return data.subjects.map((sub) => {
      let sum = 0;
      let count = 0;
      for (const st of data.students) {
        const row = st.subjectRows.find((r) => r.subjectId === sub.id);
        if (row && row.averagePercentage !== null) {
          sum += row.averagePercentage;
          count++;
        }
      }
      const avg = count > 0 ? Math.round((sum / count) * 100) / 100 : 0;
      return { label: sub.code, value: avg, isWeak: count > 0 && avg < 40 };
    });
  }, [data]);

  const selectedMarksStudent = useMemo(
    () => data?.students.find((s) => s.id === marksStudentId) || null,
    [data, marksStudentId]
  );

  const liveMarksPreview = useMemo(() => {
    if (!selectedMarksStudent || !data) return null;
    const maxVal = Number(marksMax);
    const obtVal = Number(marksValue);
    const examName = marksExam.trim();
    const hasPendingInput =
      marksSubjectId > 0 &&
      marksMax !== '' &&
      marksValue !== '' &&
      !Number.isNaN(maxVal) &&
      maxVal > 0 &&
      !Number.isNaN(obtVal) &&
      obtVal >= 0 &&
      obtVal <= maxVal;

    const rows = selectedMarksStudent.subjectRows
      .map((row) => {
        const credits = Number(row.credits ?? 0);
        const mergedScores: Record<string, { obtained: number; max: number }> = {};
        for (const [k, v] of Object.entries(row.examScores || {})) {
          if (v) mergedScores[k] = { ...v };
        }
        if (hasPendingInput && row.subjectId === marksSubjectId) {
          const keyName = examName || '__pending__';
          const existingKey = Object.keys(mergedScores).find(
            (k) => k.toLowerCase() === keyName.toLowerCase()
          );
          mergedScores[existingKey || keyName] = { obtained: obtVal, max: maxVal };
        }
        let subjObt = 0;
        let subjMax = 0;
        for (const v of Object.values(mergedScores)) {
          subjObt += v.obtained;
          subjMax += v.max;
        }
        if (subjMax <= 0 || credits <= 0) return null;
        const pct = round2((subjObt / subjMax) * 100);
        const gpa = marksToGradeInfo(pct);
        return { credits, gradePoint: gpa.gradePoint };
      })
      .filter((r): r is { credits: number; gradePoint: number } => r !== null);

    const summary = calculateSgpa(rows);
    const pendingSubjectPct = hasPendingInput ? round2((obtVal / maxVal) * 100) : null;
    const pendingSubjectGpa = pendingSubjectPct !== null ? marksToGradeInfo(pendingSubjectPct) : null;

    return {
      hasPendingInput,
      previewSgpa: summary.sgpa,
      previewCredits: summary.totalCredits,
      pendingSubjectPct,
      pendingSubjectGpa,
    };
  }, [selectedMarksStudent, data, marksSubjectId, marksExam, marksMax, marksValue]);

  const selectedAttStudent = useMemo(
    () => data?.students.find((s) => s.id === attStudentId) || null,
    [data, attStudentId]
  );

  function toggleSort(key: SortKey) {
    if (sortKey === key) setSortAsc(!sortAsc);
    else {
      setSortKey(key);
      setSortAsc(true);
    }
  }

  function startEdit(stu: StudentSummary) {
    setEditingStudent(stu);
    setStuName(stu.name);
    setStuRoll(stu.rollNumber);
    setStuClass(stu.className);
    setStuSemester(stu.semester ? String(stu.semester) : '');
    setBanner(null);
  }

  function cancelEdit() {
    setEditingStudent(null);
    setStuName('');
    setStuRoll('');
    setStuClass('');
    setStuSemester('');
    setStuUsername('');
    setStuPassword('');
  }

  async function handleSaveStudent(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    const semNum = Number(stuSemester);
    if (!stuName.trim() || !stuRoll.trim() || !stuClass.trim()) {
      setBanner({ type: 'error', text: 'Full name, roll number, and branch/class are required.' });
      return;
    }
    if (stuSemester === '' || !Number.isInteger(semNum) || semNum < 1 || semNum > 12) {
      setBanner({ type: 'error', text: 'Select the student current semester (1–12).' });
      return;
    }

    setSaving(true);
    try {
      if (editingStudent) {
        await apiRequest(`/api/teacher/students/${editingStudent.id}`, {
          method: 'PUT',
          token: session.token,
          body: {
            name: stuName.trim(),
            rollNumber: stuRoll.trim(),
            className: stuClass.trim(),
            semester: semNum,
          },
        });
        setBanner({ type: 'success', text: `Updated record for ${stuName.trim()}.` });
      } else {
        if (!stuUsername.trim()) {
          setBanner({ type: 'error', text: 'Login username is required.' });
          return;
        }
        if (stuPassword.length < 6) {
          setBanner({ type: 'error', text: 'Initial password must be at least 6 characters.' });
          return;
        }
        await apiRequest('/api/teacher/students', {
          method: 'POST',
          token: session.token,
          body: {
            name: stuName.trim(),
            rollNumber: stuRoll.trim(),
            className: stuClass.trim(),
            semester: semNum,
            username: stuUsername.trim(),
            password: stuPassword,
          },
        });
        setBanner({ type: 'success', text: `Created account for ${stuName.trim()}.` });
      }
      cancelEdit();
      await fetchDashboard();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save student.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleResetPassword(e: FormEvent) {
    e.preventDefault();
    if (!passwordTarget) return;
    if (newResetPassword.length < 6) {
      setBanner({ type: 'error', text: 'New password must be at least 6 characters.' });
      return;
    }
    try {
      await apiRequest(`/api/teacher/students/${passwordTarget.id}/password`, {
        method: 'PUT',
        token: session.token,
        body: { newPassword: newResetPassword },
      });
      setBanner({ type: 'success', text: `Password updated for ${passwordTarget.name}.` });
      setPasswordTarget(null);
      setNewResetPassword('');
      await fetchDashboard();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to reset password.' });
    }
  }

  async function confirmDeleteStudent() {
    if (!deleteTarget) return;
    try {
      await apiRequest(`/api/teacher/students/${deleteTarget.id}`, {
        method: 'DELETE',
        token: session.token,
      });
      setBanner({ type: 'success', text: `Deleted student account ${deleteTarget.name}.` });
      setDeleteTarget(null);
      await fetchDashboard();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to delete student.' });
    }
  }

  async function handleSaveMarks(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    const examName = marksExam.trim();
    const val = Number(marksValue);
    const maxVal = Number(marksMax);
    if (!marksStudentId || !marksSubjectId) {
      setBanner({ type: 'error', text: 'Select both a student and a subject.' });
      return;
    }
    if (!examName || examName.length > 60) {
      setBanner({ type: 'error', text: 'Enter a test name (max 60 characters).' });
      return;
    }
    if (marksMax === '' || Number.isNaN(maxVal) || maxVal <= 0) {
      setBanner({ type: 'error', text: 'Enter a valid max marks value greater than 0.' });
      return;
    }
    if (marksValue === '' || Number.isNaN(val) || val < 0 || val > maxVal) {
      setBanner({ type: 'error', text: `Marks obtained must be between 0 and ${maxVal}.` });
      return;
    }
    setSaving(true);
    try {
      const res = await apiRequest<{ message: string; sgpa?: number }>('/api/teacher/marks', {
        method: 'POST',
        token: session.token,
        body: {
          studentId: marksStudentId,
          subjectId: marksSubjectId,
          examType: examName,
          marksObtained: val,
          maxMarks: maxVal,
        },
      });
      const sgpaNote = typeof res.sgpa === 'number' ? ` · Auto-calculated SGPA: ${res.sgpa.toFixed(2)}` : '';
      setBanner({ type: 'success', text: `Saved ${examName} marks and recalculated overall percentage${sgpaNote}.` });
      setMarksValue('');
      await fetchDashboard();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to save marks.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteMark(studentId: number, subjectId: number, examType: string) {
    setBanner(null);
    try {
      const res = await apiRequest<{ message: string; sgpa?: number }>('/api/teacher/marks', {
        method: 'DELETE',
        token: session.token,
        body: { studentId, subjectId, examType },
      });
      const sgpaNote = typeof res.sgpa === 'number' ? ` · Updated SGPA: ${res.sgpa.toFixed(2)}` : '';
      setBanner({ type: 'success', text: `Removed '${examType}' mark${sgpaNote}.` });
      await fetchDashboard();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to remove mark.' });
    }
  }

  async function handleSaveAttendance(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    const val = Number(attValue);
    if (!attStudentId || !attSubjectId) {
      setBanner({ type: 'error', text: 'Select both a student and a subject.' });
      return;
    }
    if (attValue === '' || Number.isNaN(val) || val < 0 || val > 100) {
      setBanner({ type: 'error', text: 'Attendance percentage must be between 0 and 100.' });
      return;
    }
    setSaving(true);
    try {
      await apiRequest('/api/teacher/attendance', {
        method: 'POST',
        token: session.token,
        body: { studentId: attStudentId, subjectId: attSubjectId, percentage: val },
      });
      setBanner({ type: 'success', text: 'Attendance percentage updated.' });
      setAttValue('');
      await fetchDashboard();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to update attendance.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleAddSubject(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    const credits = Number(subjCredits);
    if (!subjCode.trim() || !subjName.trim()) {
      setBanner({ type: 'error', text: 'Subject code and subject name are required.' });
      return;
    }
    if (subjCredits === '' || Number.isNaN(credits) || credits <= 0 || credits > 20) {
      setBanner({ type: 'error', text: 'Credits must be between 0.5 and 20.' });
      return;
    }
    setSaving(true);
    try {
      await apiRequest('/api/teacher/subjects', {
        method: 'POST',
        token: session.token,
        body: { code: subjCode.trim(), name: subjName.trim(), credits },
      });
      setBanner({ type: 'success', text: `Added subject ${subjCode.trim().toUpperCase()}.` });
      setSubjCode('');
      setSubjName('');
      setSubjCredits('');
      await fetchDashboard();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to add subject.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteSubject(id: number) {
    try {
      await apiRequest(`/api/teacher/subjects/${id}`, {
        method: 'DELETE',
        token: session.token,
      });
      setBanner({ type: 'success', text: 'Subject removed.' });
      await fetchDashboard();
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to remove subject.' });
    }
  }

  async function handleAddRemark(e: FormEvent) {
    e.preventDefault();
    setBanner(null);
    if (!remarkStudentId || !remarkText.trim()) {
      setBanner({ type: 'error', text: 'Select a student and enter a remark.' });
      return;
    }
    setSaving(true);
    try {
      await apiRequest('/api/teacher/remarks', {
        method: 'POST',
        token: session.token,
        body: { studentId: remarkStudentId, message: remarkText.trim() },
      });
      setRemarkText('');
      setBanner({ type: 'success', text: 'Remark posted to student profile.' });
      const updated = await apiRequest<RemarkItem[]>(`/api/teacher/students/${remarkStudentId}/remarks`, {
        token: session.token,
      });
      setRemarksList(updated);
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to post remark.' });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRemark(id: number) {
    try {
      await apiRequest(`/api/teacher/remarks/${id}`, { method: 'DELETE', token: session.token });
      setRemarksList((prev) => prev.filter((r) => r.id !== id));
      setBanner({ type: 'success', text: 'Remark deleted.' });
    } catch (err) {
      setBanner({ type: 'error', text: err instanceof Error ? err.message : 'Unable to delete remark.' });
    }
  }

  const navItems: { id: TeacherTab; label: string; icon: typeof LayoutDashboard }[] = [
    { id: 'overview', label: 'Overview', icon: LayoutDashboard },
    { id: 'students', label: 'Students & Accounts', icon: Users },
    { id: 'marks', label: 'Marks Entry', icon: ClipboardEdit },
    { id: 'semesters', label: 'Semester & GPA', icon: Calculator },
    { id: 'attendance', label: 'Attendance', icon: CalendarCheck },
    { id: 'subjects', label: 'Subjects', icon: BookOpen },
    { id: 'remarks', label: 'Remarks', icon: MessageSquareText },
  ];

  const activeTitle = navItems.find((n) => n.id === activeTab)?.label || 'Overview';

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Colored Sidebar */}
      <aside className="w-full lg:w-64 bg-gradient-to-b from-blue-900 via-blue-800 to-indigo-900 text-white flex flex-col justify-between shrink-0">
        <div>
          <div className="px-6 py-5 border-b border-white/15">
            <div className="font-display text-base font-bold text-white whitespace-nowrap">
              Academic Tracker
            </div>
            <div className="text-xs text-blue-200 mt-0.5">Faculty Console</div>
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

      {/* Main Content */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="bg-white border-b border-blue-100 px-6 lg:px-8 py-4 flex items-center justify-between gap-4">
          <div className="text-sm font-semibold text-slate-900 truncate">
            Teacher Dashboard <span className="text-blue-300 mx-1">/</span>{' '}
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
              <button
                onClick={() => setBanner(null)}
                className="text-xs font-semibold underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {loading || !data ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
              Loading academic records...
            </div>
          ) : (
            <>
              {/* OVERVIEW TAB */}
              {activeTab === 'overview' && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                    <div className="bg-gradient-to-br from-blue-50 to-white border border-blue-200 rounded-xl p-5">
                      <div className="text-xs font-semibold text-blue-800 mb-1">Total Students</div>
                      <div className="font-mono-data text-2xl font-bold text-blue-700">
                        {data.totalStudents}
                      </div>
                      <div className="text-xs text-slate-600 mt-1">Active student accounts</div>
                    </div>

                    <div className="bg-gradient-to-br from-teal-50 to-white border border-teal-200 rounded-xl p-5">
                      <div className="text-xs font-semibold text-teal-800 mb-1">Class Average</div>
                      <div className="font-mono-data text-2xl font-bold text-teal-700">
                        {data.students.some((s) => s.totalMax > 0) ? `${data.classAverage}%` : '—'}
                      </div>
                      <div className="text-xs text-slate-600 mt-1">
                        {data.students.some((s) => s.totalMax > 0)
                          ? 'Mean across scored exams'
                          : 'No marks recorded yet'}
                      </div>
                    </div>

                    <div className="bg-gradient-to-br from-indigo-50 to-white border border-indigo-200 rounded-xl p-5">
                      <div className="text-xs font-semibold text-indigo-800 mb-1">Top Performer</div>
                      <div className="font-display text-lg font-bold text-indigo-900 truncate">
                        {data.topPerformer ? data.topPerformer.name : 'No marks yet'}
                      </div>
                      <div className="text-xs text-slate-600 mt-1 font-mono-data">
                        {data.topPerformer
                          ? `${data.topPerformer.rollNumber} · ${data.topPerformer.overallPercentage}% (${data.topPerformer.grade})`
                          : 'Enter marks to rank students'}
                      </div>
                    </div>

                    <div className="bg-gradient-to-br from-red-50 to-white border border-red-200 rounded-xl p-5">
                      <div className="text-xs font-semibold text-red-800 mb-1">Needing Attention</div>
                      <div className="font-mono-data text-2xl font-bold text-red-700">
                        {data.attentionCount}
                      </div>
                      <div className="text-xs text-slate-600 mt-1">Score &lt;40% or Attendance &lt;75%</div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                    <div className="bg-white border border-slate-200 rounded-xl p-6">
                      <h2 className="font-display text-base font-bold text-slate-900 mb-1">
                        Class Average by Subject
                      </h2>
                      <p className="text-xs text-slate-500 mb-4">
                        Subjects below 40% are highlighted in crimson.
                      </p>
                      {data.subjects.length === 0 || !data.students.some((s) => s.totalMax > 0) ? (
                        <div className="h-64 flex items-center justify-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-lg">
                          No subject marks recorded yet.
                        </div>
                      ) : (
                        <SubjectAverageBarChart
                          items={classSubjectAverages}
                          datasetLabel="Class Subject Average (%)"
                        />
                      )}
                    </div>

                    <div className="bg-white border border-slate-200 rounded-xl p-6">
                      <h2 className="font-display text-base font-bold text-slate-900 mb-1">
                        Students Needing Attention
                      </h2>
                      <p className="text-xs text-slate-500 mb-4">
                        Flagged when any subject average is below 40% or overall attendance is below 75%.
                      </p>
                      {data.studentsNeedingAttention.length === 0 ? (
                        <div className="py-10 text-center text-sm text-slate-500">
                          All enrolled students are currently above threshold.
                        </div>
                      ) : (
                        <div className="overflow-x-auto">
                          <table className="w-full text-sm">
                            <thead>
                              <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                                <th className="py-2.5 pr-3">Roll No</th>
                                <th className="py-2.5 pr-3">Student</th>
                                <th className="py-2.5 pr-3">Overall</th>
                                <th className="py-2.5">Reason</th>
                              </tr>
                            </thead>
                            <tbody>
                              {data.studentsNeedingAttention.map((stu) => (
                                <tr key={stu.id} className="border-b border-slate-100">
                                  <td className="py-2.5 pr-3 font-mono-data text-xs">{stu.rollNumber}</td>
                                  <td className="py-2.5 pr-3 font-medium text-slate-900">{stu.name}</td>
                                  <td className="py-2.5 pr-3 font-mono-data text-red-700 font-semibold">
                                    {stu.overallPercentage}%
                                  </td>
                                  <td className="py-2.5 text-xs text-slate-600">
                                    {stu.weakSubjects.length > 0
                                      ? `Weak (<40%): ${stu.weakSubjects.join(', ')}`
                                      : `Low attendance (${stu.overallAttendance}%)`}
                                  </td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              )}

              {/* STUDENTS & ACCOUNTS TAB */}
              {activeTab === 'students' && (
                <div className="space-y-6">
                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <h2 className="font-display text-base font-bold text-slate-900 mb-4">
                      {editingStudent ? `Edit Student: ${editingStudent.name}` : 'Create Student Account'}
                    </h2>
                    <form onSubmit={handleSaveStudent} className="space-y-4" noValidate>
                      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Student Full Name
                          </label>
                          <input
                            type="text"
                            value={stuName}
                            onChange={(e) => setStuName(e.target.value)}
                            placeholder="Enter full name"
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            USN / Roll Number
                          </label>
                          <input
                            type="text"
                            value={stuRoll}
                            onChange={(e) => setStuRoll(e.target.value)}
                            placeholder="Enter USN or roll number"
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Branch / Class
                          </label>
                          <input
                            type="text"
                            value={stuClass}
                            onChange={(e) => setStuClass(e.target.value)}
                            placeholder="Enter branch / class"
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                          />
                        </div>
                        <div>
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Current Semester
                          </label>
                          <select
                            value={stuSemester}
                            onChange={(e) => setStuSemester(e.target.value)}
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
                          >
                            <option value="">Select semester</option>
                            {[1, 2, 3, 4, 5, 6, 7, 8].map((sem) => (
                              <option key={sem} value={String(sem)}>
                                Semester {sem}
                              </option>
                            ))}
                          </select>
                        </div>
                        {!editingStudent && (
                          <>
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Login Username
                              </label>
                              <input
                                type="text"
                                value={stuUsername}
                                onChange={(e) => setStuUsername(e.target.value)}
                                placeholder="Enter student username"
                                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                            </div>
                            <div>
                              <label className="block text-xs font-semibold text-slate-700 mb-1">
                                Initial Password (min 6 chars)
                              </label>
                              <input
                                type="password"
                                value={stuPassword}
                                onChange={(e) => setStuPassword(e.target.value)}
                                placeholder="Set student password"
                                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                              />
                            </div>
                          </>
                        )}
                      </div>

                      <div className="flex items-center gap-3">
                        <button
                          type="submit"
                          disabled={saving}
                          className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 transition-colors whitespace-nowrap"
                        >
                          <Plus className="w-4 h-4" />
                          {saving ? 'Saving...' : editingStudent ? 'Save Changes' : 'Create Student Account'}
                        </button>
                        {editingStudent && (
                          <button
                            type="button"
                            onClick={cancelEdit}
                            className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                          >
                            Cancel
                          </button>
                        )}
                      </div>
                    </form>
                  </div>

                  {/* Inline Reset Password Panel */}
                  {passwordTarget && (
                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-5">
                      <h3 className="font-display text-sm font-bold text-slate-900 mb-2">
                        Set / Reset Password for {passwordTarget.name} ({passwordTarget.username})
                      </h3>
                      <form onSubmit={handleResetPassword} className="flex flex-wrap items-center gap-3">
                        <input
                          type="password"
                          value={newResetPassword}
                          onChange={(e) => setNewResetPassword(e.target.value)}
                          placeholder="Enter new password (min 6 chars)"
                          className="flex-1 min-w-[220px] px-3 py-2 text-sm bg-white border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                        <button
                          type="submit"
                          className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800"
                        >
                          Update Password
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setPasswordTarget(null);
                            setNewResetPassword('');
                          }}
                          className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                        >
                          Cancel
                        </button>
                      </form>
                    </div>
                  )}

                  {/* Inline Delete Confirmation Panel */}
                  {deleteTarget && (
                    <div className="bg-red-50 border border-red-200 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                      <div className="text-sm text-red-800">
                        Confirm deleting <strong>{deleteTarget.name}</strong> ({deleteTarget.rollNumber}) and all
                        associated marks, attendance, and remarks?
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          onClick={confirmDeleteStudent}
                          className="px-4 py-2 text-sm font-semibold text-white bg-red-700 rounded-lg hover:bg-red-800"
                        >
                          Confirm Delete
                        </button>
                        <button
                          onClick={() => setDeleteTarget(null)}
                          className="px-4 py-2 text-sm font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Teacher Student Profile Viewer (displays Photo, Name, USN, Branch, Password) */}
                  {viewingStudentId !== null && (() => {
                    const viewed = data.students.find((s) => s.id === viewingStudentId);
                    if (!viewed) return null;
                    const shown = Boolean(revealedIds[viewed.id]);
                    return (
                      <div className="bg-gradient-to-br from-blue-50 to-indigo-50/70 border border-blue-200 rounded-xl p-6">
                        <div className="flex flex-wrap items-start justify-between gap-4 mb-4">
                          <div className="flex items-center gap-4">
                            {viewed.photoUrl ? (
                              <img
                                src={viewed.photoUrl}
                                alt={viewed.name}
                                className="w-20 h-20 rounded-xl object-cover border-2 border-white shadow-sm shrink-0"
                              />
                            ) : (
                              <div className="w-20 h-20 rounded-xl bg-blue-700 text-white flex items-center justify-center font-display text-xl font-bold shrink-0">
                                {viewed.name.slice(0, 2).toUpperCase()}
                              </div>
                            )}
                            <div>
                              <div className="text-xs font-semibold text-blue-700">Student Profile</div>
                              <h3 className="font-display text-xl font-bold text-slate-900">{viewed.name}</h3>
                              <p className="text-xs text-slate-600 mt-0.5">
                                USN: <span className="font-mono-data font-semibold text-slate-900">{viewed.rollNumber}</span>{' '}
                                <span aria-hidden="true">·</span> Branch: {viewed.className}{' '}
                                <span aria-hidden="true">·</span> Semester:{' '}
                                <span className="font-semibold text-slate-900">
                                  {viewed.semester ? `Semester ${viewed.semester}` : 'Not set'}
                                </span>
                              </p>
                            </div>
                          </div>
                          <button
                            onClick={() => setViewingStudentId(null)}
                            className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-100"
                          >
                            Close Profile
                          </button>
                        </div>

                        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 text-sm">
                          <div className="bg-white border border-blue-100 rounded-lg p-3.5">
                            <div className="text-xs text-slate-500">Semester</div>
                            <div className="font-semibold text-slate-900 mt-0.5">
                              {viewed.semester ? `Semester ${viewed.semester}` : 'Not set'}
                            </div>
                          </div>
                          <div className="bg-white border border-blue-100 rounded-lg p-3.5">
                            <div className="text-xs text-slate-500">Username</div>
                            <div className="font-mono-data font-semibold text-slate-900 mt-0.5">{viewed.username}</div>
                          </div>
                          <div className="bg-white border border-blue-100 rounded-lg p-3.5">
                            <div className="text-xs text-slate-500">Student Password</div>
                            <div className="flex items-center justify-between gap-2 mt-0.5">
                              <span className="font-mono-data font-semibold text-slate-900 truncate">
                                {!viewed.hasPassword
                                  ? 'Not set'
                                  : viewed.visiblePassword
                                    ? shown
                                      ? viewed.visiblePassword
                                      : '••••••••'
                                    : 'Reset to view'}
                              </span>
                              {viewed.visiblePassword && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setRevealedIds((prev) => ({ ...prev, [viewed.id]: !prev[viewed.id] }))
                                  }
                                  className="text-blue-700 hover:text-blue-900 shrink-0"
                                  title={shown ? 'Hide password' : 'Show password'}
                                >
                                  {shown ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                                </button>
                              )}
                            </div>
                          </div>
                          <div className="bg-white border border-blue-100 rounded-lg p-3.5">
                            <div className="text-xs text-slate-500">Overall Score &amp; SGPA</div>
                            <div className="font-mono-data font-semibold text-blue-700 mt-0.5">
                              {viewed.overallPercentage}% ({viewed.grade}) · SGPA {viewed.totalMax > 0 ? viewed.sgpa.toFixed(2) : '—'}
                            </div>
                          </div>
                          <div className="bg-white border border-blue-100 rounded-lg p-3.5">
                            <div className="text-xs text-slate-500">Attendance</div>
                            <div className="font-mono-data font-semibold text-teal-700 mt-0.5">
                              {viewed.overallAttendance}%
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                      <h2 className="font-display text-base font-bold text-slate-900">
                        Student Records ({filteredStudents.length})
                      </h2>
                      <div className="relative w-full sm:w-72">
                        <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
                        <input
                          type="text"
                          value={searchQuery}
                          onChange={(e) => setSearchQuery(e.target.value)}
                          placeholder="Search name, USN, branch..."
                          className="w-full pl-9 pr-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-600"
                        />
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="bg-blue-50/70 border-b border-blue-100 text-left text-xs font-semibold text-blue-900">
                            <th className="py-3 px-2 cursor-pointer" onClick={() => toggleSort('rollNumber')}>
                              <span className="inline-flex items-center gap-1">USN <ArrowUpDown className="w-3 h-3" /></span>
                            </th>
                            <th className="py-3 px-2 cursor-pointer" onClick={() => toggleSort('name')}>
                              <span className="inline-flex items-center gap-1">Student <ArrowUpDown className="w-3 h-3" /></span>
                            </th>
                            <th className="py-3 px-2 cursor-pointer" onClick={() => toggleSort('className')}>
                              <span className="inline-flex items-center gap-1">Branch <ArrowUpDown className="w-3 h-3" /></span>
                            </th>
                            <th className="py-3 px-2">Login &amp; Password</th>
                            <th className="py-3 px-2 cursor-pointer" onClick={() => toggleSort('overallPercentage')}>
                              <span className="inline-flex items-center gap-1">Overall % <ArrowUpDown className="w-3 h-3" /></span>
                            </th>
                            <th className="py-3 px-2 cursor-pointer" onClick={() => toggleSort('grade')}>
                              <span className="inline-flex items-center gap-1">Grade <ArrowUpDown className="w-3 h-3" /></span>
                            </th>
                            <th className="py-3 px-2">Result</th>
                            <th className="py-3 px-2">Actions</th>
                          </tr>
                        </thead>
                        <tbody>
                          {filteredStudents.length === 0 ? (
                            <tr>
                              <td colSpan={8} className="py-8 text-center text-slate-500">
                                No matching student records found.
                              </td>
                            </tr>
                          ) : (
                            filteredStudents.map((stu) => {
                              const isShown = Boolean(revealedIds[stu.id]);
                              return (
                                <tr key={stu.id} className="border-b border-slate-100 hover:bg-blue-50/30">
                                  <td className="py-3 px-2 font-mono-data text-xs">{stu.rollNumber}</td>
                                  <td className="py-3 px-2">
                                    <div className="flex items-center gap-2.5">
                                      {stu.photoUrl ? (
                                        <img
                                          src={stu.photoUrl}
                                          alt={stu.name}
                                          className="w-8 h-8 rounded-lg object-cover border border-slate-200 shrink-0"
                                        />
                                      ) : (
                                        <div className="w-8 h-8 rounded-lg bg-blue-100 text-blue-800 flex items-center justify-center text-xs font-bold shrink-0">
                                          {stu.name.slice(0, 2).toUpperCase()}
                                        </div>
                                      )}
                                      <span className="font-semibold text-slate-900">{stu.name}</span>
                                    </div>
                                  </td>
                                  <td className="py-3 px-2 text-slate-600">
                                    <div>{stu.className}</div>
                                    <div className="text-xs text-slate-500">
                                      {stu.semester ? `Semester ${stu.semester}` : 'Semester not set'}
                                    </div>
                                  </td>
                                  <td className="py-3 px-2 text-xs">
                                    <div className="font-mono-data text-slate-900 font-medium">{stu.username}</div>
                                    {!stu.hasPassword ? (
                                      <span className="text-amber-700 font-medium">Password not set</span>
                                    ) : stu.visiblePassword ? (
                                      <div className="flex items-center gap-1.5 text-slate-600 mt-0.5">
                                        <span className="font-mono-data">
                                          {isShown ? stu.visiblePassword : '••••••'}
                                        </span>
                                        <button
                                          type="button"
                                          onClick={() =>
                                            setRevealedIds((prev) => ({ ...prev, [stu.id]: !prev[stu.id] }))
                                          }
                                          className="text-blue-700 hover:text-blue-900"
                                          title={isShown ? 'Hide password' : 'Show password'}
                                        >
                                          {isShown ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                                        </button>
                                      </div>
                                    ) : (
                                      <span className="text-slate-400">Reset to view</span>
                                    )}
                                  </td>
                                  <td className="py-3 px-2 font-mono-data font-semibold">
                                    {stu.overallPercentage}%
                                  </td>
                                  <td className="py-3 px-2 font-mono-data">{stu.grade}</td>
                                  <td className="py-3 px-2">
                                    {stu.status === 'Pass' ? (
                                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                                        <CheckCircle2 className="w-3.5 h-3.5" /> Pass
                                      </span>
                                    ) : stu.status === 'Fail' ? (
                                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-red-700">
                                        <XCircle className="w-3.5 h-3.5" /> Fail
                                      </span>
                                    ) : (
                                      <span className="text-xs text-slate-500">Pending</span>
                                    )}
                                  </td>
                                  <td className="py-3 px-2">
                                    <div className="flex items-center gap-1.5">
                                      <button
                                        onClick={() => setViewingStudentId(stu.id)}
                                        title="View student profile"
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-indigo-700 bg-indigo-50 border border-indigo-200 rounded-md hover:bg-indigo-100 whitespace-nowrap"
                                      >
                                        <UserCircle2 className="w-3 h-3" /> Profile
                                      </button>
                                      <button
                                        onClick={() => startEdit(stu)}
                                        title="Edit student"
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-100 whitespace-nowrap"
                                      >
                                        <Pencil className="w-3 h-3" /> Edit
                                      </button>
                                      <button
                                        onClick={() => {
                                          setPasswordTarget(stu);
                                          setNewResetPassword('');
                                        }}
                                        title="Reset password"
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-blue-700 bg-blue-50 border border-blue-200 rounded-md hover:bg-blue-100 whitespace-nowrap"
                                      >
                                        <KeyRound className="w-3 h-3" /> {stu.hasPassword ? 'Reset Pass' : 'Set Pass'}
                                      </button>
                                      <button
                                        onClick={() => setDeleteTarget(stu)}
                                        title="Delete student"
                                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded-md hover:bg-red-100 whitespace-nowrap"
                                      >
                                        <Trash2 className="w-3 h-3" /> Delete
                                      </button>
                                    </div>
                                  </td>
                                </tr>
                              );
                            })
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}

              {/* MARKS ENTRY TAB */}
              {activeTab === 'marks' && (
                <div className="space-y-6">
                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <h2 className="font-display text-base font-bold text-slate-900 mb-4">
                      Add or Edit Exam Marks
                    </h2>
                    {data.students.length === 0 || data.subjects.length === 0 ? (
                      <p className="text-sm text-slate-500">
                        {data.students.length === 0
                          ? 'Create at least one student account in Students & Accounts before entering marks.'
                          : 'Add at least one subject in the Subjects tab before entering marks.'}
                      </p>
                    ) : (
                    <form onSubmit={handleSaveMarks} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-4 items-end">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Student</label>
                        <select
                          value={marksStudentId}
                          onChange={(e) => setMarksStudentId(Number(e.target.value))}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        >
                          {data.students.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.rollNumber} — {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
                        <select
                          value={marksSubjectId}
                          onChange={(e) => setMarksSubjectId(Number(e.target.value))}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        >
                          {data.subjects.map((sub) => (
                            <option key={sub.id} value={sub.id}>
                              {sub.code} — {sub.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Custom Test Name</label>
                        <input
                          type="text"
                          list="teacher-exam-names"
                          value={marksExam}
                          onChange={(e) => setMarksExam(e.target.value)}
                          maxLength={60}
                          placeholder="Enter test name"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        />
                        <datalist id="teacher-exam-names">
                          {(data.examNames || []).map((name) => (
                            <option key={name} value={name} />
                          ))}
                        </datalist>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Max Marks
                        </label>
                        <input
                          type="number"
                          min="1"
                          step="0.5"
                          value={marksMax}
                          onChange={(e) => setMarksMax(e.target.value)}
                          placeholder="Max marks"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div className="flex gap-2 items-end">
                        <div className="flex-1">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Marks Obtained
                          </label>
                          <input
                            type="number"
                            min="0"
                            step="0.5"
                            value={marksValue}
                            onChange={(e) => setMarksValue(e.target.value)}
                            placeholder="Scored"
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={saving}
                          className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                        >
                          {saving ? 'Saving...' : 'Save Marks'}
                        </button>
                      </div>
                    </form>
                    )}

                    {selectedMarksStudent && data.subjects.length > 0 && (
                      <div className="mt-5 pt-4 border-t border-slate-200 flex flex-wrap items-center justify-between gap-4">
                        <div className="flex flex-wrap items-center gap-3">
                          <div className="px-3.5 py-2 rounded-lg bg-blue-50 border border-blue-200">
                            <div className="text-[11px] font-semibold text-blue-800">
                              Auto-Calculated SGPA
                              {selectedMarksStudent.semester ? ` (Sem ${selectedMarksStudent.semester})` : ''}
                            </div>
                            <div className="font-mono-data text-base font-bold text-blue-800">
                              {selectedMarksStudent.totalMax > 0
                                ? `${selectedMarksStudent.sgpa.toFixed(2)} / 10`
                                : '—'}
                              {selectedMarksStudent.scoredCredits > 0 && (
                                <span className="ml-2 text-xs font-normal text-slate-600">
                                  ({selectedMarksStudent.scoredCredits} credits)
                                </span>
                              )}
                            </div>
                          </div>

                          {liveMarksPreview?.hasPendingInput && liveMarksPreview.pendingSubjectGpa && (
                            <div className="px-3.5 py-2 rounded-lg bg-teal-50 border border-teal-200">
                              <div className="text-[11px] font-semibold text-teal-800">
                                Live SGPA Preview (with entered mark)
                              </div>
                              <div className="font-mono-data text-base font-bold text-teal-800">
                                {liveMarksPreview.previewSgpa.toFixed(2)} / 10
                                <span className="ml-2 text-xs font-normal text-teal-700">
                                  · Entry: {liveMarksPreview.pendingSubjectPct}% ({liveMarksPreview.pendingSubjectGpa.letter} · {liveMarksPreview.pendingSubjectGpa.gradePoint} GP)
                                </span>
                              </div>
                            </div>
                          )}
                        </div>
                        <div className="text-xs text-slate-500">
                          SGPA updates automatically from subject credits &amp; marks and syncs to Semester &amp; GPA.
                        </div>
                      </div>
                    )}
                  </div>

                  {selectedMarksStudent && (
                    <div className="bg-white border border-slate-200 rounded-xl p-6">
                      <div className="flex flex-wrap items-center justify-between gap-4 mb-4">
                        <div>
                          <h3 className="font-display text-base font-bold text-slate-900">
                            {selectedMarksStudent.name} · Academic Sheet
                          </h3>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Total: {selectedMarksStudent.totalObtained} / {selectedMarksStudent.totalMax} · Overall:{' '}
                            {selectedMarksStudent.totalMax > 0 ? `${selectedMarksStudent.overallPercentage}%` : '—'} · Grade:{' '}
                            {selectedMarksStudent.grade} · Status: {selectedMarksStudent.status}
                          </p>
                        </div>
                        <div className="px-3 py-1.5 rounded-lg bg-blue-700 text-white font-mono-data text-xs font-bold">
                          SGPA: {selectedMarksStudent.totalMax > 0 ? selectedMarksStudent.sgpa.toFixed(2) : '—'}
                        </div>
                      </div>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                              <th className="py-2.5 pr-3">Subject</th>
                              <th className="py-2.5 pr-3">Credits</th>
                              {(data.examNames || []).map((examName) => (
                                <th key={examName} className="py-2.5 pr-3 whitespace-nowrap">
                                  {examName}
                                </th>
                              ))}
                              <th className="py-2.5 pr-3">Avg %</th>
                              <th className="py-2.5 pr-3">Grade</th>
                              <th className="py-2.5">GPA (GP)</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedMarksStudent.subjectRows.map((r) => (
                              <tr key={r.subjectId} className={`border-b border-slate-100 ${r.weak ? 'bg-red-50/70' : ''}`}>
                                <td className="py-2.5 pr-3 font-medium">
                                  {r.subjectCode} · {r.subjectName}
                                </td>
                                <td className="py-2.5 pr-3 font-mono-data text-xs text-slate-600">
                                  {r.credits ?? 4}
                                </td>
                                {(data.examNames || []).map((examName) => {
                                  const score = r.examScores?.[examName] ?? null;
                                  return (
                                    <td key={examName} className="py-2.5 pr-3 font-mono-data whitespace-nowrap">
                                      {score ? (
                                        <span className="inline-flex items-center gap-1.5">
                                          <span>
                                            {score.obtained}/{score.max}
                                          </span>
                                          <button
                                            type="button"
                                            onClick={() =>
                                              handleDeleteMark(selectedMarksStudent.id, r.subjectId, examName)
                                            }
                                            title={`Remove ${examName} mark`}
                                            className="text-slate-400 hover:text-red-600"
                                          >
                                            ×
                                          </button>
                                        </span>
                                      ) : (
                                        '-'
                                      )}
                                    </td>
                                  );
                                })}
                                <td className={`py-2.5 pr-3 font-mono-data font-semibold ${r.weak ? 'text-red-700' : ''}`}>
                                  {r.averagePercentage !== null ? `${r.averagePercentage}%` : '-'}
                                </td>
                                <td className="py-2.5 pr-3 font-mono-data">{r.grade}</td>
                                <td className="py-2.5 font-mono-data text-xs font-semibold text-blue-700">
                                  {r.gradePoint !== null && r.gradePoint !== undefined
                                    ? `${r.gpaGrade ?? '-'} (${r.gradePoint})`
                                    : '-'}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* SEMESTER & GPA TAB */}
              {activeTab === 'semesters' && (
                <SemesterGpaSection
                  mode="teacher"
                  token={session.token}
                  students={data.students}
                  onForbidden={onForbidden}
                  onUnauthorized={onLogout}
                />
              )}

              {/* ATTENDANCE TAB */}
              {activeTab === 'attendance' && (
                <div className="space-y-6">
                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <h2 className="font-display text-base font-bold text-slate-900 mb-4">
                      Update Subject Attendance Percentage
                    </h2>
                    {data.students.length === 0 || data.subjects.length === 0 ? (
                      <p className="text-sm text-slate-500">
                        {data.students.length === 0
                          ? 'Create at least one student account in Students & Accounts before recording attendance.'
                          : 'Add at least one subject in the Subjects tab before recording attendance.'}
                      </p>
                    ) : (
                    <form onSubmit={handleSaveAttendance} className="grid grid-cols-1 sm:grid-cols-3 gap-4 items-end">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Student</label>
                        <select
                          value={attStudentId}
                          onChange={(e) => setAttStudentId(Number(e.target.value))}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        >
                          {data.students.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.rollNumber} — {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Subject</label>
                        <select
                          value={attSubjectId}
                          onChange={(e) => setAttSubjectId(Number(e.target.value))}
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        >
                          {data.subjects.map((sub) => (
                            <option key={sub.id} value={sub.id}>
                              {sub.code} — {sub.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div className="flex gap-2 items-end">
                        <div className="flex-1">
                          <label className="block text-xs font-semibold text-slate-700 mb-1">
                            Attendance (0–100%)
                          </label>
                          <input
                            type="number"
                            min="0"
                            max="100"
                            step="0.5"
                            value={attValue}
                            onChange={(e) => setAttValue(e.target.value)}
                            placeholder="0–100"
                            className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                          />
                        </div>
                        <button
                          type="submit"
                          disabled={saving}
                          className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                        >
                          {saving ? 'Saving...' : 'Save'}
                        </button>
                      </div>
                    </form>
                    )}
                  </div>

                  {selectedAttStudent && (
                    <div className="bg-white border border-slate-200 rounded-xl p-6">
                      <h3 className="font-display text-base font-bold text-slate-900 mb-4">
                        {selectedAttStudent.name} · Attendance Summary ({selectedAttStudent.overallAttendance}% Overall)
                      </h3>
                      <div className="overflow-x-auto">
                        <table className="w-full text-sm">
                          <thead>
                            <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                              <th className="py-2.5 pr-3">Code</th>
                              <th className="py-2.5 pr-3">Subject</th>
                              <th className="py-2.5 pr-3">Attendance %</th>
                              <th className="py-2.5">Status</th>
                            </tr>
                          </thead>
                          <tbody>
                            {selectedAttStudent.subjectRows.map((r) => {
                              const low = r.attendancePercentage !== null && r.attendancePercentage < 75;
                              return (
                                <tr key={r.subjectId} className="border-b border-slate-100">
                                  <td className="py-2.5 pr-3 font-mono-data text-xs">{r.subjectCode}</td>
                                  <td className="py-2.5 pr-3 font-medium">{r.subjectName}</td>
                                  <td className={`py-2.5 pr-3 font-mono-data font-semibold ${low ? 'text-amber-700' : ''}`}>
                                    {r.attendancePercentage !== null ? `${r.attendancePercentage}%` : '-'}
                                  </td>
                                  <td className="py-2.5 text-xs">
                                    {r.attendancePercentage === null ? (
                                      <span className="text-slate-500">Not recorded</span>
                                    ) : low ? (
                                      <span className="inline-flex items-center gap-1 font-semibold text-amber-700">
                                        <AlertTriangle className="w-3.5 h-3.5" /> Low (&lt;75%)
                                      </span>
                                    ) : (
                                      <span className="inline-flex items-center gap-1 font-semibold text-emerald-700">
                                        <CheckCircle2 className="w-3.5 h-3.5" /> Satisfactory
                                      </span>
                                    )}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* SUBJECTS TAB */}
              {activeTab === 'subjects' && (
                <div className="space-y-6">
                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <h2 className="font-display text-base font-bold text-slate-900 mb-4">
                      Add New Subject
                    </h2>
                    <form onSubmit={handleAddSubject} className="grid grid-cols-1 sm:grid-cols-4 gap-4 items-end">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Code</label>
                        <input
                          type="text"
                          value={subjCode}
                          onChange={(e) => setSubjCode(e.target.value)}
                          placeholder="Enter subject code"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Name</label>
                        <input
                          type="text"
                          value={subjName}
                          onChange={(e) => setSubjName(e.target.value)}
                          placeholder="Enter subject name"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Credits</label>
                        <input
                          type="number"
                          min="0.5"
                          max="20"
                          step="0.5"
                          value={subjCredits}
                          onChange={(e) => setSubjCredits(e.target.value)}
                          placeholder="Enter credits"
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <div>
                        <button
                          type="submit"
                          disabled={saving}
                          className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                        >
                          {saving ? 'Adding...' : 'Add Subject'}
                        </button>
                      </div>
                    </form>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <h3 className="font-display text-base font-bold text-slate-900 mb-4">
                      Active Curriculum Subjects
                    </h3>
                    {data.subjects.length === 0 ? (
                      <p className="text-sm text-slate-500">No subjects added yet. Use the form above to add curriculum subjects.</p>
                    ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 text-left text-xs text-slate-500">
                            <th className="py-2.5 pr-3">Code</th>
                            <th className="py-2.5 pr-3">Subject Name</th>
                            <th className="py-2.5 pr-3">Credits</th>
                            <th className="py-2.5">Action</th>
                          </tr>
                        </thead>
                        <tbody>
                          {data.subjects.map((sub) => (
                            <tr key={sub.id} className="border-b border-slate-100">
                              <td className="py-2.5 pr-3 font-mono-data text-xs font-semibold">{sub.code}</td>
                              <td className="py-2.5 pr-3 text-slate-900">{sub.name}</td>
                              <td className="py-2.5 pr-3 font-mono-data">{sub.credits ?? 4}</td>
                              <td className="py-2.5">
                                <button
                                  onClick={() => handleDeleteSubject(sub.id)}
                                  className="text-xs font-semibold text-red-700 hover:underline"
                                >
                                  Remove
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

              {/* REMARKS TAB */}
              {activeTab === 'remarks' && (
                <div className="space-y-6">
                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <h2 className="font-display text-base font-bold text-slate-900 mb-4">
                      Post Teacher Remark / Feedback
                    </h2>
                    {data.students.length === 0 ? (
                      <p className="text-sm text-slate-500">
                        Create at least one student account in Students &amp; Accounts before posting remarks.
                      </p>
                    ) : (
                    <form onSubmit={handleAddRemark} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">Student</label>
                        <select
                          value={remarkStudentId}
                          onChange={(e) => setRemarkStudentId(Number(e.target.value))}
                          className="w-full sm:w-96 px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                        >
                          {data.students.map((s) => (
                            <option key={s.id} value={s.id}>
                              {s.rollNumber} — {s.name}
                            </option>
                          ))}
                        </select>
                      </div>
                      <div>
                        <label className="block text-xs font-semibold text-slate-700 mb-1">
                          Feedback / Remark
                        </label>
                        <textarea
                          rows={3}
                          value={remarkText}
                          onChange={(e) => setRemarkText(e.target.value)}
                          placeholder="Write constructive academic feedback for this student..."
                          className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                        />
                      </div>
                      <button
                        type="submit"
                        disabled={saving}
                        className="px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60"
                      >
                        {saving ? 'Posting...' : 'Post Remark'}
                      </button>
                    </form>
                    )}
                  </div>

                  <div className="bg-white border border-slate-200 rounded-xl p-6">
                    <h3 className="font-display text-base font-bold text-slate-900 mb-4">
                      Remarks History
                    </h3>
                    {remarksList.length === 0 ? (
                      <p className="text-sm text-slate-500">No remarks recorded for this student yet.</p>
                    ) : (
                      <div className="divide-y divide-slate-200">
                        {remarksList.map((r) => (
                          <div key={r.id} className="py-3.5 flex items-start justify-between gap-4">
                            <div>
                              <p className="text-sm text-slate-900">{r.message}</p>
                              <p className="text-xs text-slate-500 mt-1">
                                By {r.authorName} · {r.createdAt.slice(0, 16).replace('T', ' ')}
                              </p>
                            </div>
                            <button
                              onClick={() => handleDeleteRemark(r.id)}
                              className="text-xs font-semibold text-red-700 hover:underline shrink-0"
                            >
                              Delete
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
