export type UserRole = 'TEACHER' | 'STUDENT';

export interface UserInfo {
  username: string;
  role: UserRole;
  fullName?: string | null;
}

export interface SessionState {
  token: string;
  user: UserInfo;
}

export interface Subject {
  id: number;
  code: string;
  name: string;
  credits?: number;
}

export interface ExamScoreEntry {
  obtained: number;
  max: number;
}

export interface SubjectRow {
  subjectId: number;
  subjectCode: string;
  subjectName: string;
  credits?: number;
  examScores: Record<string, ExamScoreEntry | null>;
  averagePercentage: number | null;
  grade: string;
  gpaGrade?: string;
  gradePoint?: number | null;
  creditPoints?: number | null;
  weak: boolean;
  attendancePercentage: number | null;
}

export interface StudentSummary {
  id: number;
  name: string;
  rollNumber: string;
  className: string;
  semester: number | null;
  username: string;
  hasPassword: boolean;
  photoUrl: string | null;
  visiblePassword?: string | null;
  totalObtained: number;
  totalMax: number;
  overallPercentage: number;
  grade: string;
  sgpa: number;
  scoredCredits: number;
  totalCreditPoints: number;
  status: 'Pass' | 'Fail' | 'Pending';
  overallAttendance: number;
  hasAttendance?: boolean;
  weakSubjects: string[];
  needsAttention: boolean;
  subjectRows: SubjectRow[];
  examTrend: Record<string, number>;
}

export interface RemarkItem {
  id: number;
  studentId?: number;
  message: string;
  authorName: string;
  createdAt: string;
}

export interface TeacherDashboardData {
  totalStudents: number;
  classAverage: number;
  topPerformer: StudentSummary | null;
  attentionCount: number;
  studentsNeedingAttention: StudentSummary[];
  students: StudentSummary[];
  subjects: Subject[];
  examNames: string[];
}

export interface StudentProfileData extends StudentSummary {
  examNames: string[];
  classRank: number;
  totalStudents: number;
  remarks: RemarkItem[];
}

export interface SemesterSubjectItem {
  id: number;
  semester: number;
  subjectCode: string;
  subjectName: string;
  credits: number;
  marks: number;
  grade: string;
  gradePoint: number;
  creditPoints: number;
}

export interface SemesterSummary {
  semester: number;
  sgpa: number;
  totalCredits: number;
  totalCreditPoints: number;
  averageMarks: number;
  passedCount: number;
  totalSubjects: number;
  subjects: SemesterSubjectItem[];
}

export interface SemesterTranscript {
  studentId: number;
  studentName: string;
  rollNumber: string;
  className: string;
  currentSemester?: number | null;
  cgpa: number;
  totalCredits: number;
  totalSemesters: number;
  semesters: SemesterSummary[];
}
