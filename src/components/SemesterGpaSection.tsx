import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpenCheck,
  Calculator,
  Layers,
  Pencil,
  Plus,
  RotateCcw,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { apiRequest, ApiError } from '../api';
import { SemesterTranscript, StudentSummary } from '../types';
import {
  GRADE_SCALE,
  calculateCgpa,
  calculateSgpa,
  marksToGradeInfo,
  round2,
} from '../utils/gpa';

interface SemesterGpaSectionProps {
  mode: 'teacher' | 'student';
  token: string;
  students?: StudentSummary[];
  onForbidden: () => void;
  onUnauthorized: () => void;
}

interface CalcSubjectRow {
  uid: number;
  name: string;
  credits: string;
  marks: string;
}

interface CalcSemesterRow {
  uid: number;
  label: string;
  sgpa: string;
  credits: string;
}

export function SemesterGpaSection({
  mode,
  token,
  students = [],
  onForbidden,
  onUnauthorized,
}: SemesterGpaSectionProps) {
  const [selectedStudentId, setSelectedStudentId] = useState<number>(
    students.length > 0 ? students[0].id : 0
  );
  const [transcript, setTranscript] = useState<SemesterTranscript | null>(null);
  const [loading, setLoading] = useState(true);
  const [banner, setBanner] = useState<{ type: 'error' | 'success'; text: string } | null>(null);
  const [selectedSemFilter, setSelectedSemFilter] = useState<number | 'ALL'>('ALL');

  // Teacher add/edit semester record form
  const [formSemester, setFormSemester] = useState<string>('1');
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formCredits, setFormCredits] = useState('4');
  const [formMarks, setFormMarks] = useState('');
  const [saving, setSaving] = useState(false);

  // Interactive SGPA & CGPA Calculator state
  const [calcTab, setCalcTab] = useState<'sgpa' | 'cgpa'>('sgpa');
  const [sgpaRows, setSgpaRows] = useState<CalcSubjectRow[]>([
    { uid: 1, name: 'Subject 1', credits: '4', marks: '85' },
    { uid: 2, name: 'Subject 2', credits: '4', marks: '78' },
    { uid: 3, name: 'Subject 3', credits: '3', marks: '91' },
    { uid: 4, name: 'Subject 4', credits: '3', marks: '72' },
    { uid: 5, name: 'Lab / Practical', credits: '2', marks: '88' },
  ]);
  const [cgpaRows, setCgpaRows] = useState<CalcSemesterRow[]>([
    { uid: 1, label: 'Semester 1', sgpa: '8.60', credits: '16' },
    { uid: 2, label: 'Semester 2', sgpa: '8.90', credits: '15' },
    { uid: 3, label: 'Semester 3', sgpa: '9.10', credits: '17' },
    { uid: 4, label: 'Semester 4', sgpa: '8.75', credits: '18' },
  ]);

  useEffect(() => {
    if (mode === 'teacher' && students.length > 0 && !students.some((s) => s.id === selectedStudentId)) {
      setSelectedStudentId(students[0].id);
    }
  }, [mode, students, selectedStudentId]);

  useEffect(() => {
    let active = true;
    async function loadTranscript() {
      if (mode === 'teacher' && !selectedStudentId) {
        setLoading(false);
        return;
      }
      setLoading(true);
      setBanner(null);
      try {
        const endpoint =
          mode === 'teacher'
            ? `/api/teacher/students/${selectedStudentId}/semesters`
            : '/api/student/semesters';
        const res = await apiRequest<SemesterTranscript>(endpoint, { token });
        if (!active) return;
        setTranscript(res);
        setSelectedSemFilter('ALL');
        if (res.semesters.length > 0) {
          setCgpaRows(
            res.semesters.map((s) => ({
              uid: s.semester,
              label: `Semester ${s.semester}`,
              sgpa: s.sgpa.toFixed(2),
              credits: String(s.totalCredits),
            }))
          );
          const latest = res.semesters[res.semesters.length - 1];
          setSgpaRows(
            latest.subjects.map((sub, idx) => ({
              uid: idx + 1,
              name: `${sub.subjectCode} · ${sub.subjectName}`,
              credits: String(sub.credits),
              marks: String(sub.marks),
            }))
          );
        }
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 403) {
          onForbidden();
        } else if (err instanceof ApiError && err.status === 401) {
          onUnauthorized();
        } else {
          setBanner({
            type: 'error',
            text: err instanceof Error ? err.message : 'Unable to load semester details.',
          });
        }
      } finally {
        if (active) setLoading(false);
      }
    }
    loadTranscript();
    return () => {
      active = false;
    };
  }, [mode, selectedStudentId, token]);

  const visibleSemesters = useMemo(() => {
    if (!transcript) return [];
    if (selectedSemFilter === 'ALL') return transcript.semesters;
    return transcript.semesters.filter((s) => s.semester === selectedSemFilter);
  }, [transcript, selectedSemFilter]);

  const sgpaCalcResult = useMemo(() => {
    const parsed = sgpaRows.map((row) => {
      const credits = Number(row.credits);
      const marks = Number(row.marks);
      const safeCredits = !Number.isNaN(credits) && credits > 0 ? credits : 0;
      const safeMarks = !Number.isNaN(marks) ? Math.max(0, Math.min(100, marks)) : 0;
      const info = marksToGradeInfo(safeMarks);
      return {
        ...row,
        safeCredits,
        safeMarks,
        letter: info.letter,
        gradePoint: info.gradePoint,
        creditPoints: round2(safeCredits * info.gradePoint),
      };
    });
    const summary = calculateSgpa(
      parsed.map((r) => ({ credits: r.safeCredits, gradePoint: r.gradePoint }))
    );
    return { rows: parsed, ...summary };
  }, [sgpaRows]);

  const cgpaCalcResult = useMemo(() => {
    const parsed = cgpaRows.map((row) => {
      const sgpa = Number(row.sgpa);
      const credits = Number(row.credits);
      return {
        sgpa: !Number.isNaN(sgpa) ? Math.max(0, Math.min(10, sgpa)) : 0,
        credits: !Number.isNaN(credits) && credits > 0 ? credits : 0,
      };
    });
    return calculateCgpa(parsed);
  }, [cgpaRows]);

  const liveFormGrade = useMemo(() => {
    const m = Number(formMarks);
    if (formMarks === '' || Number.isNaN(m)) return null;
    return marksToGradeInfo(m);
  }, [formMarks]);

  async function handleSaveRecord(e: FormEvent) {
    e.preventDefault();
    if (mode !== 'teacher') return;
    setBanner(null);

    const sem = Number(formSemester);
    const credits = Number(formCredits);
    const marks = Number(formMarks);

    if (!selectedStudentId) {
      setBanner({ type: 'error', text: 'Select a student first.' });
      return;
    }
    if (!Number.isInteger(sem) || sem < 1 || sem > 12) {
      setBanner({ type: 'error', text: 'Semester must be between 1 and 12.' });
      return;
    }
    if (!formCode.trim() || !formName.trim()) {
      setBanner({ type: 'error', text: 'Subject code and subject name are required.' });
      return;
    }
    if (Number.isNaN(credits) || credits <= 0 || credits > 20) {
      setBanner({ type: 'error', text: 'Credits must be between 0.5 and 20.' });
      return;
    }
    if (formMarks === '' || Number.isNaN(marks) || marks < 0 || marks > 100) {
      setBanner({ type: 'error', text: 'Marks must be between 0 and 100.' });
      return;
    }

    setSaving(true);
    try {
      const updated = await apiRequest<SemesterTranscript>('/api/teacher/semester-records', {
        method: 'POST',
        token,
        body: {
          studentId: selectedStudentId,
          semester: sem,
          subjectCode: formCode.trim().toUpperCase(),
          subjectName: formName.trim(),
          credits,
          marks,
        },
      });
      setTranscript(updated);
      setBanner({
        type: 'success',
        text: `Saved ${formCode.trim().toUpperCase()} in Semester ${sem}. SGPA & CGPA updated.`,
      });
      setFormCode('');
      setFormName('');
      setFormMarks('');
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save semester subject.',
      });
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteRecord(recordId: number) {
    if (mode !== 'teacher') return;
    setBanner(null);
    try {
      const updated = await apiRequest<SemesterTranscript>(
        `/api/teacher/semester-records/${recordId}`,
        { method: 'DELETE', token }
      );
      setTranscript(updated);
      setBanner({ type: 'success', text: 'Semester subject removed and CGPA recalculated.' });
    } catch (err) {
      setBanner({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to delete semester record.',
      });
    }
  }

  function loadSemesterIntoSgpaCalc(semesterNum: number) {
    const sem = transcript?.semesters.find((s) => s.semester === semesterNum);
    if (!sem) return;
    setSgpaRows(
      sem.subjects.map((sub, idx) => ({
        uid: Date.now() + idx,
        name: `${sub.subjectCode} · ${sub.subjectName}`,
        credits: String(sub.credits),
        marks: String(sub.marks),
      }))
    );
  }

  function loadAllSemestersIntoCgpaCalc() {
    if (!transcript || transcript.semesters.length === 0) return;
    setCgpaRows(
      transcript.semesters.map((s, idx) => ({
        uid: Date.now() + idx,
        label: `Semester ${s.semester}`,
        sgpa: s.sgpa.toFixed(2),
        credits: String(s.totalCredits),
      }))
    );
  }

  return (
    <div className="space-y-6">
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

      {/* Teacher Student Selector */}
      {mode === 'teacher' && (
        <section className="bg-white border border-blue-100 rounded-xl p-6 shadow-sm">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                All Semester Records &amp; SGPA / CGPA
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Select a student to inspect or manage semester subjects, credits, SGPA, and overall CGPA.
              </p>
            </div>
            <div className="w-full sm:w-80">
              <label className="block text-xs font-semibold text-slate-700 mb-1">
                Selected Student
              </label>
              <select
                value={selectedStudentId}
                onChange={(e) => setSelectedStudentId(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
              >
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.rollNumber} — {s.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </section>
      )}

      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-10 text-center text-sm text-slate-500">
          Loading semester academic records...
        </div>
      ) : (
        <>
          {/* Summary KPI Row */}
          {transcript && (
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
              <div className="bg-gradient-to-br from-blue-50 to-white border border-blue-200 rounded-xl p-5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-blue-800">Cumulative CGPA</span>
                  <Award className="w-4 h-4 text-blue-700" />
                </div>
                <div className="font-mono-data text-2xl font-bold text-blue-700">
                  {transcript.cgpa.toFixed(2)} <span className="text-sm font-normal text-slate-500">/ 10</span>
                </div>
                <div className="text-xs text-slate-600 mt-1">
                  {transcript.studentName} ({transcript.rollNumber})
                </div>
              </div>

              <div className="bg-gradient-to-br from-indigo-50 to-white border border-indigo-200 rounded-xl p-5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-indigo-800">Semesters Recorded</span>
                  <Layers className="w-4 h-4 text-indigo-700" />
                </div>
                <div className="font-mono-data text-2xl font-bold text-indigo-700">
                  {transcript.totalSemesters}
                </div>
                <div className="text-xs text-slate-600 mt-1">{transcript.className}</div>
              </div>

              <div className="bg-gradient-to-br from-teal-50 to-white border border-teal-200 rounded-xl p-5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-teal-800">Total Credits</span>
                  <BookOpenCheck className="w-4 h-4 text-teal-700" />
                </div>
                <div className="font-mono-data text-2xl font-bold text-teal-700">
                  {transcript.totalCredits}
                </div>
                <div className="text-xs text-slate-600 mt-1">Weighted credit total</div>
              </div>

              <div className="bg-gradient-to-br from-emerald-50 to-white border border-emerald-200 rounded-xl p-5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-emerald-800">Equivalent %</span>
                  <TrendingUp className="w-4 h-4 text-emerald-700" />
                </div>
                <div className="font-mono-data text-2xl font-bold text-emerald-700">
                  {(transcript.cgpa * 10).toFixed(1)}%
                </div>
                <div className="text-xs text-slate-600 mt-1">Based on 10-point GPA scale</div>
              </div>
            </div>
          )}

          {/* Teacher Add / Edit Semester Subject Form */}
          {mode === 'teacher' && (
            <section className="bg-white border border-blue-100 rounded-xl p-6 shadow-sm">
              <h3 className="font-display text-base font-bold text-slate-900 mb-4">
                Add or Update Semester Subject
              </h3>
              <form onSubmit={handleSaveRecord} className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3 items-end">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Semester</label>
                  <select
                    value={formSemester}
                    onChange={(e) => setFormSemester(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                  >
                    {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                      <option key={n} value={String(n)}>
                        Semester {n}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Code</label>
                  <input
                    type="text"
                    value={formCode}
                    onChange={(e) => setFormCode(e.target.value)}
                    placeholder="e.g., CS501"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Name</label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
                    placeholder="e.g., Machine Learning"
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
                    value={formCredits}
                    onChange={(e) => setFormCredits(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">
                    Marks (0–100)
                    {liveFormGrade && (
                      <span className="ml-1.5 text-blue-700 font-mono-data">
                        [{liveFormGrade.letter} · {liveFormGrade.gradePoint} GP]
                      </span>
                    )}
                  </label>
                  <input
                    type="number"
                    min="0"
                    max="100"
                    step="0.5"
                    value={formMarks}
                    onChange={(e) => setFormMarks(e.target.value)}
                    placeholder="86"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>

                <div className="sm:col-span-2 lg:col-span-6 flex items-center gap-3 pt-1">
                  <button
                    type="submit"
                    disabled={saving}
                    className="inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 disabled:opacity-60 whitespace-nowrap"
                  >
                    <Plus className="w-4 h-4" />
                    {saving ? 'Saving...' : 'Save Semester Subject'}
                  </button>
                </div>
              </form>
            </section>
          )}

          {/* All Semesters Selector & Transcript Details */}
          <section className="bg-white border border-blue-100 rounded-xl p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-base font-bold text-slate-900">
                  Semester-wise Academic Details
                </h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  View subjects, credits, grades, grade points, and SGPA for every semester.
                </p>
              </div>

              {transcript && transcript.semesters.length > 0 && (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedSemFilter('ALL')}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap ${
                      selectedSemFilter === 'ALL'
                        ? 'bg-blue-700 text-white border-blue-700'
                        : 'bg-white text-slate-700 border-slate-200 hover:bg-blue-50'
                    }`}
                  >
                    All Semesters ({transcript.semesters.length})
                  </button>
                  {transcript.semesters.map((s) => (
                    <button
                      key={s.semester}
                      type="button"
                      onClick={() => setSelectedSemFilter(s.semester)}
                      className={`px-3 py-1.5 text-xs font-semibold rounded-lg border transition-colors whitespace-nowrap font-mono-data ${
                        selectedSemFilter === s.semester
                          ? 'bg-blue-700 text-white border-blue-700'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-blue-50'
                      }`}
                    >
                      Sem {s.semester} · SGPA {s.sgpa.toFixed(2)}
                    </button>
                  ))}
                </div>
              )}
            </div>

            {!transcript || visibleSemesters.length === 0 ? (
              <div className="py-10 text-center text-sm text-slate-500 border border-dashed border-slate-200 rounded-xl">
                No semester records found yet.
              </div>
            ) : (
              <div className="space-y-5">
                {visibleSemesters.map((sem) => (
                  <div
                    key={sem.semester}
                    className="border border-slate-200 rounded-xl overflow-hidden"
                  >
                    <div className="bg-gradient-to-r from-blue-50 via-slate-50 to-indigo-50 px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-3">
                        <span className="font-display text-sm font-bold text-slate-900">
                          Semester {sem.semester}
                        </span>
                        <span className="text-xs text-slate-600 font-mono-data">
                          {sem.passedCount}/{sem.totalSubjects} Passed
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-4 text-xs">
                        <span className="text-slate-600">
                          Credits:{' '}
                          <strong className="font-mono-data text-slate-900">{sem.totalCredits}</strong>
                        </span>
                        <span className="text-slate-600">
                          Avg Marks:{' '}
                          <strong className="font-mono-data text-slate-900">{sem.averageMarks}%</strong>
                        </span>
                        <span className="px-2.5 py-1 rounded-md bg-blue-700 text-white font-mono-data font-bold">
                          SGPA: {sem.sgpa.toFixed(2)}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            setCalcTab('sgpa');
                            loadSemesterIntoSgpaCalc(sem.semester);
                          }}
                          className="text-xs font-semibold text-blue-700 hover:underline whitespace-nowrap"
                        >
                          Simulate in Calculator
                        </button>
                      </div>
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-sm">
                        <thead>
                          <tr className="border-b border-slate-200 bg-white text-left text-xs font-semibold text-slate-500">
                            <th className="py-2.5 px-4">Code</th>
                            <th className="py-2.5 px-3">Subject</th>
                            <th className="py-2.5 px-3">Credits</th>
                            <th className="py-2.5 px-3">Marks</th>
                            <th className="py-2.5 px-3">Grade</th>
                            <th className="py-2.5 px-3">Grade Point</th>
                            <th className="py-2.5 px-3">Credit Points</th>
                            {mode === 'teacher' && <th className="py-2.5 px-4">Actions</th>}
                          </tr>
                        </thead>
                        <tbody>
                          {sem.subjects.map((sub) => (
                            <tr
                              key={sub.id}
                              className={`border-b border-slate-100 last:border-b-0 ${
                                sub.gradePoint === 0 ? 'bg-red-50/70' : 'hover:bg-blue-50/30'
                              }`}
                            >
                              <td className="py-2.5 px-4 font-mono-data text-xs font-semibold text-blue-700">
                                {sub.subjectCode}
                              </td>
                              <td className="py-2.5 px-3 font-medium text-slate-900">
                                {sub.subjectName}
                              </td>
                              <td className="py-2.5 px-3 font-mono-data">{sub.credits}</td>
                              <td className="py-2.5 px-3 font-mono-data">{sub.marks}</td>
                              <td
                                className={`py-2.5 px-3 font-mono-data font-bold ${
                                  sub.gradePoint === 0 ? 'text-red-700' : 'text-slate-900'
                                }`}
                              >
                                {sub.grade}
                              </td>
                              <td className="py-2.5 px-3 font-mono-data">{sub.gradePoint}</td>
                              <td className="py-2.5 px-3 font-mono-data font-semibold text-blue-700">
                                {sub.creditPoints}
                              </td>
                              {mode === 'teacher' && (
                                <td className="py-2.5 px-4">
                                  <div className="flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setFormSemester(String(sub.semester));
                                        setFormCode(sub.subjectCode);
                                        setFormName(sub.subjectName);
                                        setFormCredits(String(sub.credits));
                                        setFormMarks(String(sub.marks));
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded hover:bg-slate-100"
                                    >
                                      <Pencil className="w-3 h-3" /> Edit
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteRecord(sub.id)}
                                      className="inline-flex items-center gap-1 px-2 py-1 text-xs font-medium text-red-700 bg-red-50 border border-red-200 rounded hover:bg-red-100"
                                    >
                                      <Trash2 className="w-3 h-3" /> Delete
                                    </button>
                                  </div>
                                </td>
                              )}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>

          {/* Interactive SGPA & CGPA Calculator */}
          <section className="bg-white border border-blue-100 rounded-xl p-6 shadow-sm space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div className="flex items-start gap-2.5">
                <div className="w-9 h-9 rounded-lg bg-blue-50 border border-blue-200 text-blue-700 flex items-center justify-center shrink-0">
                  <Calculator className="w-4 h-4" />
                </div>
                <div>
                  <h2 className="font-display text-base font-bold text-slate-900">
                    SGPA &amp; CGPA Calculator
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Calculate semester SGPA from subject credits and marks, or compute overall CGPA across semesters.
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 bg-slate-100 p-1 rounded-lg">
                <button
                  type="button"
                  onClick={() => setCalcTab('sgpa')}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    calcTab === 'sgpa'
                      ? 'bg-white text-blue-800 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  SGPA Calculator
                </button>
                <button
                  type="button"
                  onClick={() => setCalcTab('cgpa')}
                  className={`px-3.5 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap ${
                    calcTab === 'cgpa'
                      ? 'bg-white text-blue-800 shadow-sm'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  CGPA Calculator
                </button>
              </div>
            </div>

            {calcTab === 'sgpa' ? (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setSgpaRows((prev) => [
                            ...prev,
                            {
                              uid: Date.now(),
                              name: `Subject ${prev.length + 1}`,
                              credits: '3',
                              marks: '80',
                            },
                          ])
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Subject
                      </button>
                      {transcript && transcript.semesters.length > 0 && (
                        <select
                          aria-label="Load saved semester into calculator"
                          defaultValue=""
                          onChange={(e) => {
                            const val = Number(e.target.value);
                            if (val) loadSemesterIntoSgpaCalc(val);
                            e.target.value = '';
                          }}
                          className="px-3 py-1.5 text-xs font-semibold text-slate-700 bg-slate-50 border border-slate-200 rounded-lg"
                        >
                          <option value="">Load Saved Semester...</option>
                          {transcript.semesters.map((s) => (
                            <option key={s.semester} value={s.semester}>
                              Load Semester {s.semester} (SGPA {s.sgpa.toFixed(2)})
                            </option>
                          ))}
                        </select>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setSgpaRows([
                          { uid: Date.now(), name: 'Subject 1', credits: '4', marks: '80' },
                          { uid: Date.now() + 1, name: 'Subject 2', credits: '4', marks: '75' },
                        ])
                      }
                      className="inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-slate-900"
                    >
                      <RotateCcw className="w-3.5 h-3.5" /> Reset
                    </button>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-semibold text-slate-600">
                          <th className="py-2.5 px-3">Subject</th>
                          <th className="py-2.5 px-2 w-24">Credits</th>
                          <th className="py-2.5 px-2 w-24">Marks</th>
                          <th className="py-2.5 px-2">Grade</th>
                          <th className="py-2.5 px-2">GP</th>
                          <th className="py-2.5 px-2">Pts</th>
                          <th className="py-2.5 px-2"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {sgpaCalcResult.rows.map((row) => (
                          <tr key={row.uid} className="border-b border-slate-100 last:border-b-0">
                            <td className="py-2 px-3">
                              <input
                                type="text"
                                value={row.name}
                                onChange={(e) =>
                                  setSgpaRows((prev) =>
                                    prev.map((r) => (r.uid === row.uid ? { ...r, name: e.target.value } : r))
                                  )
                                }
                                className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min="0.5"
                                max="20"
                                step="0.5"
                                value={row.credits}
                                onChange={(e) =>
                                  setSgpaRows((prev) =>
                                    prev.map((r) => (r.uid === row.uid ? { ...r, credits: e.target.value } : r))
                                  )
                                }
                                className="w-full px-2 py-1.5 text-xs font-mono-data border border-slate-200 rounded-md"
                              />
                            </td>
                            <td className="py-2 px-2">
                              <input
                                type="number"
                                min="0"
                                max="100"
                                step="1"
                                value={row.marks}
                                onChange={(e) =>
                                  setSgpaRows((prev) =>
                                    prev.map((r) => (r.uid === row.uid ? { ...r, marks: e.target.value } : r))
                                  )
                                }
                                className="w-full px-2 py-1.5 text-xs font-mono-data border border-slate-200 rounded-md"
                              />
                            </td>
                            <td
                              className={`py-2 px-2 font-mono-data text-xs font-bold ${
                                row.gradePoint === 0 ? 'text-red-700' : 'text-slate-900'
                              }`}
                            >
                              {row.letter}
                            </td>
                            <td className="py-2 px-2 font-mono-data text-xs">{row.gradePoint}</td>
                            <td className="py-2 px-2 font-mono-data text-xs font-semibold text-blue-700">
                              {row.creditPoints}
                            </td>
                            <td className="py-2 px-2 text-right">
                              {sgpaRows.length > 1 && (
                                <button
                                  type="button"
                                  onClick={() =>
                                    setSgpaRows((prev) => prev.filter((r) => r.uid !== row.uid))
                                  }
                                  className="text-red-600 hover:text-red-800 p-1"
                                  title="Remove row"
                                >
                                  <Trash2 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Live SGPA Output Card + Grade Scale */}
                <div className="space-y-4">
                  <div className="bg-gradient-to-br from-blue-700 to-indigo-800 text-white rounded-xl p-5">
                    <div className="text-xs font-medium text-blue-100">Calculated SGPA</div>
                    <div className="font-mono-data text-3xl font-bold mt-1">
                      {sgpaCalcResult.sgpa.toFixed(2)}{' '}
                      <span className="text-sm font-normal text-blue-200">/ 10.00</span>
                    </div>
                    <div className="mt-4 pt-3 border-t border-white/20 grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <div className="text-blue-200">Total Credits</div>
                        <div className="font-mono-data font-bold text-sm mt-0.5">
                          {sgpaCalcResult.totalCredits}
                        </div>
                      </div>
                      <div>
                        <div className="text-blue-200">Credit Points</div>
                        <div className="font-mono-data font-bold text-sm mt-0.5">
                          {sgpaCalcResult.totalCreditPoints}
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-xl p-4 bg-slate-50">
                    <div className="text-xs font-bold text-slate-800 mb-2">
                      10-Point Grade Scale
                    </div>
                    <div className="grid grid-cols-2 gap-1.5 text-xs">
                      {GRADE_SCALE.map((g) => (
                        <div
                          key={g.letter}
                          className="flex items-center justify-between bg-white px-2.5 py-1 rounded border border-slate-200"
                        >
                          <span className="font-mono-data font-bold text-slate-800">{g.letter}</span>
                          <span className="text-slate-500">{g.label}</span>
                          <span className="font-mono-data font-semibold text-blue-700">
                            {g.gradePoint}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
                <div className="lg:col-span-2 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={() =>
                          setCgpaRows((prev) => [
                            ...prev,
                            {
                              uid: Date.now(),
                              label: `Semester ${prev.length + 1}`,
                              sgpa: '8.50',
                              credits: '20',
                            },
                          ])
                        }
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-white bg-blue-700 rounded-lg hover:bg-blue-800 whitespace-nowrap"
                      >
                        <Plus className="w-3.5 h-3.5" /> Add Semester
                      </button>
                      {transcript && transcript.semesters.length > 0 && (
                        <button
                          type="button"
                          onClick={loadAllSemestersIntoCgpaCalc}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold text-blue-800 bg-blue-50 border border-blue-200 rounded-lg hover:bg-blue-100 whitespace-nowrap"
                        >
                          Load Saved Semesters
                        </button>
                      )}
                    </div>
                  </div>

                  <div className="overflow-x-auto border border-slate-200 rounded-xl">
                    <table className="w-full text-sm">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-left text-xs font-semibold text-slate-600">
                          <th className="py-2.5 px-3">Semester</th>
                          <th className="py-2.5 px-3 w-36">SGPA (0–10)</th>
                          <th className="py-2.5 px-3 w-36">Total Credits</th>
                          <th className="py-2.5 px-3">Weighted Pts</th>
                          <th className="py-2.5 px-3"></th>
                        </tr>
                      </thead>
                      <tbody>
                        {cgpaRows.map((row) => {
                          const sVal = Math.max(0, Math.min(10, Number(row.sgpa) || 0));
                          const cVal = Math.max(0, Number(row.credits) || 0);
                          return (
                            <tr key={row.uid} className="border-b border-slate-100 last:border-b-0">
                              <td className="py-2 px-3">
                                <input
                                  type="text"
                                  value={row.label}
                                  onChange={(e) =>
                                    setCgpaRows((prev) =>
                                      prev.map((r) => (r.uid === row.uid ? { ...r, label: e.target.value } : r))
                                    )
                                  }
                                  className="w-full px-2.5 py-1.5 text-xs border border-slate-200 rounded-md"
                                />
                              </td>
                              <td className="py-2 px-3">
                                <input
                                  type="number"
                                  min="0"
                                  max="10"
                                  step="0.01"
                                  value={row.sgpa}
                                  onChange={(e) =>
                                    setCgpaRows((prev) =>
                                      prev.map((r) => (r.uid === row.uid ? { ...r, sgpa: e.target.value } : r))
                                    )
                                  }
                                  className="w-full px-2.5 py-1.5 text-xs font-mono-data border border-slate-200 rounded-md"
                                />
                              </td>
                              <td className="py-2 px-3">
                                <input
                                  type="number"
                                  min="1"
                                  max="40"
                                  step="0.5"
                                  value={row.credits}
                                  onChange={(e) =>
                                    setCgpaRows((prev) =>
                                      prev.map((r) => (r.uid === row.uid ? { ...r, credits: e.target.value } : r))
                                    )
                                  }
                                  className="w-full px-2.5 py-1.5 text-xs font-mono-data border border-slate-200 rounded-md"
                                />
                              </td>
                              <td className="py-2 px-3 font-mono-data text-xs font-semibold text-blue-700">
                                {round2(sVal * cVal).toFixed(2)}
                              </td>
                              <td className="py-2 px-3 text-right">
                                {cgpaRows.length > 1 && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setCgpaRows((prev) => prev.filter((r) => r.uid !== row.uid))
                                    }
                                    className="text-red-600 hover:text-red-800 p-1"
                                    title="Remove semester"
                                  >
                                    <Trash2 className="w-3.5 h-3.5" />
                                  </button>
                                )}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Live CGPA Output Card */}
                <div className="space-y-4">
                  <div className="bg-gradient-to-br from-teal-700 to-blue-800 text-white rounded-xl p-5">
                    <div className="text-xs font-medium text-teal-100">Calculated Cumulative CGPA</div>
                    <div className="font-mono-data text-3xl font-bold mt-1">
                      {cgpaCalcResult.cgpa.toFixed(2)}{' '}
                      <span className="text-sm font-normal text-teal-200">/ 10.00</span>
                    </div>
                    <div className="mt-4 pt-3 border-t border-white/20 grid grid-cols-2 gap-3 text-xs">
                      <div>
                        <div className="text-teal-100">Total Credits</div>
                        <div className="font-mono-data font-bold text-sm mt-0.5">
                          {cgpaCalcResult.totalCredits}
                        </div>
                      </div>
                      <div>
                        <div className="text-teal-100">Equivalent %</div>
                        <div className="font-mono-data font-bold text-sm mt-0.5">
                          {(cgpaCalcResult.cgpa * 10).toFixed(1)}%
                        </div>
                      </div>
                    </div>
                  </div>

                  <div className="border border-slate-200 rounded-xl p-4 bg-slate-50 text-xs text-slate-600 leading-relaxed">
                    <div className="font-bold text-slate-800 mb-1">Formula Used</div>
                    <p>
                      <span className="font-mono-data text-slate-900">
                        SGPA = Σ(Credits × Grade Point) / Σ(Credits)
                      </span>
                    </p>
                    <p className="mt-1">
                      <span className="font-mono-data text-slate-900">
                        CGPA = Σ(Sem SGPA × Sem Credits) / Σ(Total Credits)
                      </span>
                    </p>
                  </div>
                </div>
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
