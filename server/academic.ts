import crypto from 'crypto';

export type UserRole = 'TEACHER' | 'STUDENT';

export interface DbSubject {
  id: number;
  teacher_user_id: string;
  code: string;
  name: string;
  credits: number;
}

export interface DbMark {
  id?: number;
  student_id: number;
  subject_id: number;
  exam_type: string;
  marks_obtained: number;
  max_marks: number;
}

export interface DbAttendance {
  student_id: number;
  subject_id: number;
  percentage: number;
}

export interface DbStudent {
  id: number;
  user_id: string;
  teacher_user_id: string;
  name: string;
  roll_number: string;
  class_name: string;
  semester?: number | null;
  photo_url: string | null;
  password_enc: string | null;
  username?: string;
}

export interface DbSemesterRecord {
  id: number;
  student_id: number;
  semester: number;
  subject_code: string;
  subject_name: string;
  credits: number;
  marks: number;
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function computeGrade(pct: number): string {
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B';
  if (pct >= 60) return 'C';
  if (pct >= 40) return 'D';
  return 'F';
}

export function marksToGpaScale(marks: number): { grade: string; gradePoint: number } {
  if (marks >= 90) return { grade: 'O', gradePoint: 10 };
  if (marks >= 80) return { grade: 'A+', gradePoint: 9 };
  if (marks >= 70) return { grade: 'A', gradePoint: 8 };
  if (marks >= 60) return { grade: 'B+', gradePoint: 7 };
  if (marks >= 55) return { grade: 'B', gradePoint: 6 };
  if (marks >= 50) return { grade: 'C', gradePoint: 5 };
  if (marks >= 40) return { grade: 'P', gradePoint: 4 };
  return { grade: 'F', gradePoint: 0 };
}

export function isValidImageDataUrl(val: string): boolean {
  if (!val || val.length > 2_200_000) return false;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val);
}

export function encryptWithKey(plain: string, key: Buffer | null): string | null {
  if (!key) return null;
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
}

export function decryptWithKey(payload: string | null, key: Buffer | null): string | null {
  if (!payload || !key) return null;
  const parts = payload.split('.');
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0], 'base64');
    const tag = Buffer.from(parts[1], 'base64');
    const data = Buffer.from(parts[2], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', key, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

export function collectOrderedExamNames(marks: DbMark[]): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const m of marks) {
    const name = String(m.exam_type || '').trim();
    if (name && !seen.has(name)) {
      seen.add(name);
      ordered.push(name);
    }
  }
  return ordered;
}

export function buildStudentSummary(
  student: DbStudent,
  subjects: DbSubject[],
  marks: DbMark[],
  attendances: DbAttendance[],
  examNames: string[],
  includePasswordVault: boolean,
  encKey: Buffer | null
) {
  const marksMap = new Map<number, Record<string, { obtained: number; max: number }>>();
  let totalObtained = 0;
  let totalMax = 0;

  for (const m of marks) {
    const obtained = Number(m.marks_obtained);
    const max = Number(m.max_marks);
    const examName = String(m.exam_type || '').trim();
    if (!examName) continue;
    if (!marksMap.has(m.subject_id)) marksMap.set(m.subject_id, {});
    marksMap.get(m.subject_id)![examName] = { obtained, max };
    totalObtained += obtained;
    totalMax += max;
  }

  const attMap = new Map<number, number>();
  for (const a of attendances) {
    attMap.set(a.subject_id, Number(a.percentage));
  }

  const weakSubjects: string[] = [];
  let attSum = 0;
  let attCount = 0;
  let scoredCredits = 0;
  let totalCreditPoints = 0;

  const subjectRows = subjects.map((sub) => {
    const examMap = marksMap.get(sub.id) || {};
    let subjObtained = 0;
    let subjMax = 0;
    const examScores: Record<string, { obtained: number; max: number } | null> = {};
    for (const examName of examNames) {
      const val = examMap[examName];
      examScores[examName] = val ?? null;
      if (val) {
        subjObtained += val.obtained;
        subjMax += val.max;
      }
    }
    const credits = Number(sub.credits) || 0;
    const avgPct = subjMax > 0 ? round2((subjObtained / subjMax) * 100) : null;
    const weak = avgPct !== null && avgPct < 40;
    if (weak) weakSubjects.push(sub.name);

    let gpaGrade = '-';
    let gradePoint: number | null = null;
    let creditPoints: number | null = null;
    if (avgPct !== null) {
      const gpaInfo = marksToGpaScale(avgPct);
      gpaGrade = gpaInfo.grade;
      gradePoint = gpaInfo.gradePoint;
      if (credits > 0) {
        creditPoints = round2(credits * gradePoint);
        scoredCredits += credits;
        totalCreditPoints += creditPoints;
      }
    }

    const attPct = attMap.get(sub.id) ?? null;
    if (attPct !== null) {
      attSum += attPct;
      attCount++;
    }

    return {
      subjectId: sub.id,
      subjectCode: sub.code,
      subjectName: sub.name,
      credits,
      examScores,
      averagePercentage: avgPct,
      grade: avgPct !== null ? computeGrade(avgPct) : '-',
      gpaGrade,
      gradePoint,
      creditPoints,
      weak,
      attendancePercentage: attPct,
    };
  });

  const overallPercentage = totalMax > 0 ? round2((totalObtained / totalMax) * 100) : 0;
  const overallAttendance = attCount > 0 ? round2(attSum / attCount) : 0;
  const hasMarks = totalMax > 0;
  const status = !hasMarks ? 'Pending' : overallPercentage >= 40 && weakSubjects.length === 0 ? 'Pass' : 'Fail';
  const sgpa = scoredCredits > 0 ? round2(totalCreditPoints / scoredCredits) : 0;

  const examTrend: Record<string, number> = {};
  for (const examName of examNames) {
    let sum = 0;
    let count = 0;
    for (const m of marks) {
      if (String(m.exam_type || '').trim() === examName && Number(m.max_marks) > 0) {
        sum += (Number(m.marks_obtained) / Number(m.max_marks)) * 100;
        count++;
      }
    }
    if (count > 0) {
      examTrend[examName] = round2(sum / count);
    }
  }

  return {
    id: student.id,
    name: student.name,
    rollNumber: student.roll_number,
    className: student.class_name,
    semester: student.semester ?? null,
    username: student.username || '',
    hasPassword: true,
    photoUrl: student.photo_url || null,
    ...(includePasswordVault ? { visiblePassword: decryptWithKey(student.password_enc, encKey) } : {}),
    totalObtained: round2(totalObtained),
    totalMax: round2(totalMax),
    overallPercentage,
    grade: hasMarks ? computeGrade(overallPercentage) : '-',
    sgpa,
    scoredCredits: round2(scoredCredits),
    totalCreditPoints: round2(totalCreditPoints),
    status,
    overallAttendance,
    hasAttendance: attCount > 0,
    weakSubjects,
    needsAttention:
      (hasMarks && (overallPercentage < 40 || weakSubjects.length > 0)) ||
      (attCount > 0 && overallAttendance < 75),
    subjectRows,
    examTrend,
  };
}

export function formatSemesterTranscript(
  student: { id: number; name: string; roll_number: string; class_name: string; semester?: number | null },
  rows: DbSemesterRecord[]
) {
  const sorted = [...rows].sort(
    (a, b) => a.semester - b.semester || a.subject_code.localeCompare(b.subject_code)
  );
  const bySem = new Map<number, DbSemesterRecord[]>();
  for (const r of sorted) {
    if (!bySem.has(r.semester)) bySem.set(r.semester, []);
    bySem.get(r.semester)!.push(r);
  }

  let overallCredits = 0;
  let overallCreditPoints = 0;

  const semesters = Array.from(bySem.entries()).map(([semester, list]) => {
    let semCredits = 0;
    let semCreditPoints = 0;
    let marksSum = 0;
    let passedCount = 0;

    const subjects = list.map((item) => {
      const credits = Number(item.credits);
      const marks = Number(item.marks);
      const { grade, gradePoint } = marksToGpaScale(marks);
      const creditPoints = round2(credits * gradePoint);
      semCredits += credits;
      semCreditPoints += creditPoints;
      marksSum += marks;
      if (gradePoint > 0) passedCount++;

      return {
        id: item.id,
        semester: item.semester,
        subjectCode: item.subject_code,
        subjectName: item.subject_name,
        credits,
        marks,
        grade,
        gradePoint,
        creditPoints,
      };
    });

    overallCredits += semCredits;
    overallCreditPoints += semCreditPoints;

    return {
      semester,
      sgpa: semCredits > 0 ? round2(semCreditPoints / semCredits) : 0,
      totalCredits: round2(semCredits),
      totalCreditPoints: round2(semCreditPoints),
      averageMarks: list.length > 0 ? round2(marksSum / list.length) : 0,
      passedCount,
      totalSubjects: list.length,
      subjects,
    };
  });

  return {
    studentId: student.id,
    studentName: student.name,
    rollNumber: student.roll_number,
    className: student.class_name,
    currentSemester: student.semester ?? null,
    cgpa: overallCredits > 0 ? round2(overallCreditPoints / overallCredits) : 0,
    totalCredits: round2(overallCredits),
    totalSemesters: semesters.length,
    semesters,
  };
}
