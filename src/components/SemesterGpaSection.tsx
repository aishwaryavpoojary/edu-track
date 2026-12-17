import { FormEvent, useEffect, useMemo, useState } from 'react';
import {
  Award,
  BookOpenCheck,
  Layers,
  Pencil,
  Plus,
  Trash2,
  TrendingUp,
} from 'lucide-react';
import { apiRequest, ApiError } from '../api';
import { SemesterTranscript, StudentSummary } from '../types';
import { marksToGradeInfo } from '../utils/gpa';

interface SemesterGpaSectionProps {
  mode: 'teacher' | 'student';
  token: string;
  students?: StudentSummary[];
  onForbidden: () => void;
  onUnauthorized: () => void;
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
  const [formSemester, setFormSemester] = useState<string>('');
  const [formCode, setFormCode] = useState('');
  const [formName, setFormName] = useState('');
  const [formCredits, setFormCredits] = useState('');
  const [formMarks, setFormMarks] = useState('');
  const [saving, setSaving] = useState(false);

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
    if (formSemester === '' || !Number.isInteger(sem) || sem < 1 || sem > 12) {
      setBanner({ type: 'error', text: 'Select a semester between 1 and 12.' });
      return;
    }
    if (!formCode.trim() || !formName.trim()) {
      setBanner({ type: 'error', text: 'Subject code and subject name are required.' });
      return;
    }
    if (formCredits === '' || Number.isNaN(credits) || credits <= 0 || credits > 20) {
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
      setFormCredits('');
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
                  {transcript.totalSemesters > 0 ? (
                    <>
                      {transcript.cgpa.toFixed(2)}{' '}
                      <span className="text-sm font-normal text-slate-500">/ 10</span>
                    </>
                  ) : (
                    '—'
                  )}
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
                <div className="text-xs text-slate-600 mt-1">
                  {transcript.className}
                  {transcript.currentSemester ? ` · Current: Sem ${transcript.currentSemester}` : ''}
                </div>
              </div>

              <div className="bg-gradient-to-br from-teal-50 to-white border border-teal-200 rounded-xl p-5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-teal-800">Total Credits</span>
                  <BookOpenCheck className="w-4 h-4 text-teal-700" />
                </div>
                <div className="font-mono-data text-2xl font-bold text-teal-700">
                  {transcript.totalSemesters > 0 ? transcript.totalCredits : '—'}
                </div>
                <div className="text-xs text-slate-600 mt-1">Weighted credit total</div>
              </div>

              <div className="bg-gradient-to-br from-emerald-50 to-white border border-emerald-200 rounded-xl p-5">
                <div className="flex items-center justify-between mb-2">
                  <span className="text-xs font-semibold text-emerald-800">Equivalent %</span>
                  <TrendingUp className="w-4 h-4 text-emerald-700" />
                </div>
                <div className="font-mono-data text-2xl font-bold text-emerald-700">
                  {transcript.totalSemesters > 0 ? `${(transcript.cgpa * 10).toFixed(1)}%` : '—'}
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
                    <option value="">Select semester</option>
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
                    placeholder="Enter code"
                    className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
                  />
                </div>
                <div className="lg:col-span-2">
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Subject Name</label>
                  <input
                    type="text"
                    value={formName}
                    onChange={(e) => setFormName(e.target.value)}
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
                    value={formCredits}
                    onChange={(e) => setFormCredits(e.target.value)}
                    placeholder="Credits"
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
                    placeholder="0–100"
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
        </>
      )}
    </div>
  );
}
