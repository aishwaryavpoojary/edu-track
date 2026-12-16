export interface GradeInfo {
  letter: string;
  gradePoint: number;
}

export const GRADE_SCALE: { label: string; minMarks: number; letter: string; gradePoint: number }[] = [
  { label: '90 – 100', minMarks: 90, letter: 'O', gradePoint: 10 },
  { label: '80 – 89', minMarks: 80, letter: 'A+', gradePoint: 9 },
  { label: '70 – 79', minMarks: 70, letter: 'A', gradePoint: 8 },
  { label: '60 – 69', minMarks: 60, letter: 'B+', gradePoint: 7 },
  { label: '55 – 59', minMarks: 55, letter: 'B', gradePoint: 6 },
  { label: '50 – 54', minMarks: 50, letter: 'C', gradePoint: 5 },
  { label: '40 – 49', minMarks: 40, letter: 'P', gradePoint: 4 },
  { label: 'Below 40', minMarks: 0, letter: 'F', gradePoint: 0 },
];

export function marksToGradeInfo(marks: number): GradeInfo {
  const safe = Number.isFinite(marks) ? Math.max(0, Math.min(100, marks)) : 0;
  for (const row of GRADE_SCALE) {
    if (safe >= row.minMarks) {
      return { letter: row.letter, gradePoint: row.gradePoint };
    }
  }
  return { letter: 'F', gradePoint: 0 };
}

export function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function calculateSgpa(rows: { credits: number; gradePoint: number }[]): {
  sgpa: number;
  totalCredits: number;
  totalCreditPoints: number;
} {
  let totalCredits = 0;
  let totalCreditPoints = 0;
  for (const r of rows) {
    if (r.credits > 0) {
      totalCredits += r.credits;
      totalCreditPoints += r.credits * r.gradePoint;
    }
  }
  const sgpa = totalCredits > 0 ? round2(totalCreditPoints / totalCredits) : 0;
  return {
    sgpa,
    totalCredits: round2(totalCredits),
    totalCreditPoints: round2(totalCreditPoints),
  };
}

export function calculateCgpa(semesters: { sgpa: number; credits: number }[]): {
  cgpa: number;
  totalCredits: number;
} {
  let totalCredits = 0;
  let weightedSum = 0;
  for (const s of semesters) {
    if (s.credits > 0) {
      totalCredits += s.credits;
      weightedSum += s.sgpa * s.credits;
    }
  }
  const cgpa = totalCredits > 0 ? round2(weightedSum / totalCredits) : 0;
  return {
    cgpa,
    totalCredits: round2(totalCredits),
  };
}
