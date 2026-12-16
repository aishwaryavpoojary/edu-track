import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import path from 'path';
import fs from 'fs';
import os from 'os';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import Database from 'better-sqlite3';
import dotenv from 'dotenv';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString('hex');

function openDatabase(): Database.Database {
  const preferred = path.resolve(process.cwd(), 'data');
  const fallback = path.join(os.tmpdir(), 'academic-tracker-data');

  for (const dir of [preferred, fallback]) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.accessSync(dir, fs.constants.W_OK);
      const instance = new Database(path.join(dir, 'academic_tracker.db'), { timeout: 5000 });
      instance.pragma('busy_timeout = 5000');
      try {
        instance.pragma('journal_mode = WAL');
      } catch {
        // Keep current journal mode if database is momentarily busy
      }
      instance.pragma('foreign_keys = ON');
      return instance;
    } catch (err) {
      if (dir === fallback) {
        throw err;
      }
    }
  }
  throw new Error('Could not open writable SQLite database.');
}

const db = openDatabase();

// Initialize database tables matching the Spring Boot schema (Users, Students, Subjects, Marks, Attendance, Remarks)
db.exec(`
  CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    password_hash TEXT,
    role TEXT NOT NULL CHECK (role IN ('TEACHER', 'STUDENT'))
  );

  CREATE TABLE IF NOT EXISTS students (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name TEXT NOT NULL,
    roll_number TEXT NOT NULL,
    class_name TEXT NOT NULL,
    user_id INTEGER NOT NULL UNIQUE,
    teacher_user_id INTEGER,
    photo_url TEXT,
    password_enc TEXT,
    UNIQUE (teacher_user_id, roll_number),
    FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
    FOREIGN KEY (teacher_user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS subjects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    teacher_user_id INTEGER,
    code TEXT NOT NULL,
    name TEXT NOT NULL,
    UNIQUE (teacher_user_id, code),
    FOREIGN KEY (teacher_user_id) REFERENCES users(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS marks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    subject_id INTEGER NOT NULL,
    exam_type TEXT NOT NULL CHECK (exam_type IN ('UNIT_TEST_1', 'UNIT_TEST_2', 'MIDTERM', 'FINAL', 'ASSIGNMENT')),
    marks_obtained REAL NOT NULL,
    max_marks REAL NOT NULL DEFAULT 100,
    UNIQUE (student_id, subject_id, exam_type),
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
    FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS attendance (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    subject_id INTEGER NOT NULL,
    percentage REAL NOT NULL,
    UNIQUE (student_id, subject_id),
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE,
    FOREIGN KEY (subject_id) REFERENCES subjects(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS remarks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    message TEXT NOT NULL,
    author_name TEXT NOT NULL,
    created_at TEXT NOT NULL,
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  );

  CREATE TABLE IF NOT EXISTS semester_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    student_id INTEGER NOT NULL,
    semester INTEGER NOT NULL CHECK (semester >= 1 AND semester <= 12),
    subject_code TEXT NOT NULL,
    subject_name TEXT NOT NULL,
    credits REAL NOT NULL CHECK (credits > 0),
    marks REAL NOT NULL CHECK (marks >= 0 AND marks <= 100),
    UNIQUE (student_id, semester, subject_code),
    FOREIGN KEY (student_id) REFERENCES students(id) ON DELETE CASCADE
  );
`);

// Safe migration for existing databases
const firstExistingTeacher = db
  .prepare("SELECT id FROM users WHERE role = 'TEACHER' ORDER BY id ASC LIMIT 1")
  .get() as { id: number } | undefined;

const studentCols = db.prepare('PRAGMA table_info(students)').all() as { name: string }[];
if (!studentCols.some((c) => c.name === 'photo_url')) {
  db.exec('ALTER TABLE students ADD COLUMN photo_url TEXT');
}
if (!studentCols.some((c) => c.name === 'password_enc')) {
  db.exec('ALTER TABLE students ADD COLUMN password_enc TEXT');
}
if (!studentCols.some((c) => c.name === 'teacher_user_id')) {
  db.exec('ALTER TABLE students ADD COLUMN teacher_user_id INTEGER');
  if (firstExistingTeacher) {
    db.prepare('UPDATE students SET teacher_user_id = ? WHERE teacher_user_id IS NULL').run(firstExistingTeacher.id);
  }
}

const studentsSchema = db
  .prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'students'")
  .get() as { sql?: string } | undefined;
if (studentsSchema?.sql && !studentsSchema.sql.includes('UNIQUE (teacher_user_id, roll_number)')) {
  db.pragma('foreign_keys = OFF');
  db.exec(`
    CREATE TABLE students_migrated (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      name TEXT NOT NULL,
      roll_number TEXT NOT NULL,
      class_name TEXT NOT NULL,
      user_id INTEGER NOT NULL UNIQUE,
      teacher_user_id INTEGER,
      photo_url TEXT,
      password_enc TEXT,
      UNIQUE (teacher_user_id, roll_number),
      FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE,
      FOREIGN KEY (teacher_user_id) REFERENCES users(id) ON DELETE CASCADE
    );
    INSERT INTO students_migrated (id, name, roll_number, class_name, user_id, teacher_user_id, photo_url, password_enc)
    SELECT id, name, roll_number, class_name, user_id, teacher_user_id, photo_url, password_enc FROM students;
    DROP TABLE students;
    ALTER TABLE students_migrated RENAME TO students;
  `);
  db.pragma('foreign_keys = ON');
}

const subjectCols = db.prepare('PRAGMA table_info(subjects)').all() as { name: string }[];
if (!subjectCols.some((c) => c.name === 'teacher_user_id')) {
  db.pragma('foreign_keys = OFF');
  db.exec(`
    CREATE TABLE subjects_migrated (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      teacher_user_id INTEGER,
      code TEXT NOT NULL,
      name TEXT NOT NULL,
      UNIQUE (teacher_user_id, code),
      FOREIGN KEY (teacher_user_id) REFERENCES users(id) ON DELETE CASCADE
    );
  `);
  if (firstExistingTeacher) {
    db.prepare('INSERT INTO subjects_migrated (id, teacher_user_id, code, name) SELECT id, ?, code, name FROM subjects').run(
      firstExistingTeacher.id
    );
  }
  db.exec('DROP TABLE subjects; ALTER TABLE subjects_migrated RENAME TO subjects;');
  db.pragma('foreign_keys = ON');
}

const ENC_KEY = crypto.createHash('sha256').update(SESSION_SECRET).digest();

function encryptForTeacher(plain: string): string {
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', ENC_KEY, iv);
  const encrypted = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}.${tag.toString('base64')}.${encrypted.toString('base64')}`;
}

function decryptForTeacher(payload: string | null): string | null {
  if (!payload) return null;
  const parts = payload.split('.');
  if (parts.length !== 3) return null;
  try {
    const iv = Buffer.from(parts[0], 'base64');
    const tag = Buffer.from(parts[1], 'base64');
    const data = Buffer.from(parts[2], 'base64');
    const decipher = crypto.createDecipheriv('aes-256-gcm', ENC_KEY, iv);
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(data), decipher.final()]).toString('utf8');
  } catch {
    return null;
  }
}

function isValidImageDataUrl(val: string): boolean {
  if (!val || val.length > 2_200_000) return false;
  return /^data:image\/(png|jpeg|jpg|webp);base64,[A-Za-z0-9+/=]+$/.test(val);
}

const EXAM_TYPES = [
  { key: 'UNIT_TEST_1', label: 'Unit Test 1' },
  { key: 'UNIT_TEST_2', label: 'Unit Test 2' },
  { key: 'MIDTERM', label: 'Midterm' },
  { key: 'FINAL', label: 'Final' },
  { key: 'ASSIGNMENT', label: 'Assignment' },
] as const;

type ExamKey = (typeof EXAM_TYPES)[number]['key'];

function seedStarterSubjectsForTeacher(teacherUserId: number) {
  const existing = (
    db.prepare('SELECT COUNT(*) as c FROM subjects WHERE teacher_user_id = ?').get(teacherUserId) as { c: number }
  ).c;
  if (existing === 0) {
    const insertSubj = db.prepare('INSERT INTO subjects (teacher_user_id, code, name) VALUES (?, ?, ?)');
    insertSubj.run(teacherUserId, 'CS301', 'Data Structures');
    insertSubj.run(teacherUserId, 'CS302', 'Database Management Systems');
    insertSubj.run(teacherUserId, 'CS303', 'Operating Systems');
    insertSubj.run(teacherUserId, 'CS304', 'Computer Networks');
    insertSubj.run(teacherUserId, 'CS305', 'Software Engineering');
  }
}

// Optional env-configured initial teacher bootstrap (zero hardcoded credentials)
const envTeacherPass = process.env.TEACHER_INITIAL_PASSWORD?.trim();
const existingTeacherCount = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'TEACHER'").get() as { c: number }).c;
if (existingTeacherCount === 0 && envTeacherPass && envTeacherPass.length >= 6) {
  const hash = bcrypt.hashSync(envTeacherPass, 10);
  const info = db.prepare("INSERT INTO users (username, password_hash, role) VALUES ('teacher', ?, 'TEACHER')").run(hash);
  seedStarterSubjectsForTeacher(Number(info.lastInsertRowid));
}

interface TokenPayload {
  userId: number;
  username: string;
  role: 'TEACHER' | 'STUDENT';
  exp: number;
}

function signToken(payload: Omit<TokenPayload, 'exp'>): string {
  const full: TokenPayload = { ...payload, exp: Date.now() + 1000 * 60 * 60 * 12 };
  const encoded = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyToken(token: string): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [encoded, sig] = parts;
  const expected = crypto.createHmac('sha256', SESSION_SECRET).update(encoded).digest('base64url');
  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }
  try {
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as TokenPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

interface AuthedRequest extends Request {
  authUser?: TokenPayload;
}

function requireAuth(req: AuthedRequest, res: Response, next: NextFunction) {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please log in.' });
    return;
  }
  const token = header.slice(7);
  const payload = verifyToken(token);
  if (!payload) {
    res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
    return;
  }
  const dbUser = db.prepare('SELECT id, username, role FROM users WHERE id = ?').get(payload.userId) as
    | { id: number; username: string; role: 'TEACHER' | 'STUDENT' }
    | undefined;
  if (!dbUser || dbUser.role !== payload.role) {
    res.status(401).json({ error: 'Account no longer active.' });
    return;
  }
  req.authUser = payload;
  next();
}

function requireRole(role: 'TEACHER' | 'STUDENT') {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.authUser || req.authUser.role !== role) {
      res.status(403).json({
        error: `Access Denied: Only ${role.toLowerCase()} accounts are permitted to access this resource.`,
      });
      return;
    }
    next();
  };
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function computeGrade(pct: number): string {
  if (pct >= 90) return 'A+';
  if (pct >= 80) return 'A';
  if (pct >= 70) return 'B';
  if (pct >= 60) return 'C';
  if (pct >= 40) return 'D';
  return 'F';
}

function marksToGpaScale(marks: number): { grade: string; gradePoint: number } {
  if (marks >= 90) return { grade: 'O', gradePoint: 10 };
  if (marks >= 80) return { grade: 'A+', gradePoint: 9 };
  if (marks >= 70) return { grade: 'A', gradePoint: 8 };
  if (marks >= 60) return { grade: 'B+', gradePoint: 7 };
  if (marks >= 55) return { grade: 'B', gradePoint: 6 };
  if (marks >= 50) return { grade: 'C', gradePoint: 5 };
  if (marks >= 40) return { grade: 'P', gradePoint: 4 };
  return { grade: 'F', gradePoint: 0 };
}

function buildStudentSemesterTranscript(studentId: number) {
  const stu = db
    .prepare('SELECT id, name, roll_number, class_name FROM students WHERE id = ?')
    .get(studentId) as { id: number; name: string; roll_number: string; class_name: string } | undefined;
  if (!stu) return null;

  const rows = db
    .prepare(
      'SELECT id, semester, subject_code, subject_name, credits, marks FROM semester_records WHERE student_id = ? ORDER BY semester ASC, subject_code ASC'
    )
    .all(studentId) as {
    id: number;
    semester: number;
    subject_code: string;
    subject_name: string;
    credits: number;
    marks: number;
  }[];

  const bySem = new Map<number, typeof rows>();
  for (const r of rows) {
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
      const { grade, gradePoint } = marksToGpaScale(item.marks);
      const creditPoints = round2(item.credits * gradePoint);
      semCredits += item.credits;
      semCreditPoints += creditPoints;
      marksSum += item.marks;
      if (gradePoint > 0) passedCount++;

      return {
        id: item.id,
        semester: item.semester,
        subjectCode: item.subject_code,
        subjectName: item.subject_name,
        credits: item.credits,
        marks: item.marks,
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
    studentId: stu.id,
    studentName: stu.name,
    rollNumber: stu.roll_number,
    className: stu.class_name,
    cgpa: overallCredits > 0 ? round2(overallCreditPoints / overallCredits) : 0,
    totalCredits: round2(overallCredits),
    totalSemesters: semesters.length,
    semesters,
  };
}

interface StudentRow {
  id: number;
  name: string;
  roll_number: string;
  class_name: string;
  teacher_user_id: number | null;
  username: string;
  has_password: number;
  photo_url: string | null;
  password_enc: string | null;
}

function buildStudentSummary(student: StudentRow) {
  const subjects = (
    student.teacher_user_id
      ? db
          .prepare('SELECT id, code, name FROM subjects WHERE teacher_user_id = ? ORDER BY id ASC')
          .all(student.teacher_user_id)
      : db.prepare('SELECT id, code, name FROM subjects ORDER BY id ASC').all()
  ) as {
    id: number;
    code: string;
    name: string;
  }[];
  const marks = db
    .prepare('SELECT subject_id, exam_type, marks_obtained, max_marks FROM marks WHERE student_id = ?')
    .all(student.id) as {
    subject_id: number;
    exam_type: ExamKey;
    marks_obtained: number;
    max_marks: number;
  }[];
  const attendances = db
    .prepare('SELECT subject_id, percentage FROM attendance WHERE student_id = ?')
    .all(student.id) as { subject_id: number; percentage: number }[];

  const marksMap = new Map<number, Record<string, number>>();
  let totalObtained = 0;
  let totalMax = 0;

  for (const m of marks) {
    if (!marksMap.has(m.subject_id)) marksMap.set(m.subject_id, {});
    marksMap.get(m.subject_id)![m.exam_type] = m.marks_obtained;
    totalObtained += m.marks_obtained;
    totalMax += m.max_marks;
  }

  const attMap = new Map<number, number>();
  for (const a of attendances) {
    attMap.set(a.subject_id, a.percentage);
  }

  const weakSubjects: string[] = [];
  let attSum = 0;
  let attCount = 0;

  const subjectRows = subjects.map((sub) => {
    const examMap = marksMap.get(sub.id) || {};
    let subjSum = 0;
    let subjCount = 0;
    const examScores: Record<string, number | null> = {};
    for (const ex of EXAM_TYPES) {
      const val = examMap[ex.key];
      examScores[ex.key] = val !== undefined ? val : null;
      if (val !== undefined) {
        subjSum += val;
        subjCount++;
      }
    }
    const avgPct = subjCount > 0 ? round2(subjSum / subjCount) : null;
    const weak = avgPct !== null && avgPct < 40;
    if (weak) weakSubjects.push(sub.name);

    const attPct = attMap.get(sub.id) ?? null;
    if (attPct !== null) {
      attSum += attPct;
      attCount++;
    }

    return {
      subjectId: sub.id,
      subjectCode: sub.code,
      subjectName: sub.name,
      UNIT_TEST_1: examScores.UNIT_TEST_1,
      UNIT_TEST_2: examScores.UNIT_TEST_2,
      MIDTERM: examScores.MIDTERM,
      FINAL: examScores.FINAL,
      ASSIGNMENT: examScores.ASSIGNMENT,
      averagePercentage: avgPct,
      grade: avgPct !== null ? computeGrade(avgPct) : '-',
      weak,
      attendancePercentage: attPct,
    };
  });

  const overallPercentage = totalMax > 0 ? round2((totalObtained / totalMax) * 100) : 0;
  const overallAttendance = attCount > 0 ? round2(attSum / attCount) : 0;
  const hasMarks = totalMax > 0;
  const status = !hasMarks ? 'Pending' : overallPercentage >= 40 && weakSubjects.length === 0 ? 'Pass' : 'Fail';

  const examTrend: Record<string, number> = {};
  for (const ex of EXAM_TYPES) {
    let sum = 0;
    let count = 0;
    for (const m of marks) {
      if (m.exam_type === ex.key) {
        sum += (m.marks_obtained / m.max_marks) * 100;
        count++;
      }
    }
    examTrend[ex.label] = count > 0 ? round2(sum / count) : 0;
  }

  return {
    id: student.id,
    name: student.name,
    rollNumber: student.roll_number,
    className: student.class_name,
    username: student.username,
    hasPassword: Boolean(student.has_password),
    photoUrl: student.photo_url || null,
    totalObtained: round2(totalObtained),
    totalMax: round2(totalMax),
    overallPercentage,
    grade: hasMarks ? computeGrade(overallPercentage) : '-',
    status,
    overallAttendance,
    weakSubjects,
    needsAttention:
      (hasMarks && (overallPercentage < 40 || weakSubjects.length > 0)) ||
      (attCount > 0 && overallAttendance < 75),
    subjectRows,
    examTrend,
  };
}

function getStudentRowsByTeacher(teacherUserId: number): StudentRow[] {
  return db
    .prepare(
      `SELECT s.id, s.name, s.roll_number, s.class_name, s.teacher_user_id, s.photo_url, s.password_enc, u.username,
              CASE WHEN u.password_hash IS NOT NULL AND u.password_hash != '' THEN 1 ELSE 0 END AS has_password
       FROM students s
       JOIN users u ON s.user_id = u.id
       WHERE s.teacher_user_id = ?
       ORDER BY s.roll_number ASC`
    )
    .all(teacherUserId) as StudentRow[];
}

function getAllStudentRows(): StudentRow[] {
  return db
    .prepare(
      `SELECT s.id, s.name, s.roll_number, s.class_name, s.teacher_user_id, s.photo_url, s.password_enc, u.username,
              CASE WHEN u.password_hash IS NOT NULL AND u.password_hash != '' THEN 1 ELSE 0 END AS has_password
       FROM students s
       JOIN users u ON s.user_id = u.id
       ORDER BY s.roll_number ASC`
    )
    .all() as StudentRow[];
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '3mb' }));

  // Auth: check whether initial teacher setup is required
  app.get('/api/auth/bootstrap-status', (_req, res) => {
    const count = (db.prepare("SELECT COUNT(*) as c FROM users WHERE role = 'TEACHER'").get() as { c: number }).c;
    res.json({ needsTeacherSetup: count === 0 });
  });

  // Auth: create a new teacher account (supports multiple teachers managing separate classes)
  app.post('/api/auth/register-teacher', (req, res) => {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');

    if (!username || username.length < 3) {
      res.status(400).json({ error: 'Teacher username must be at least 3 characters.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const exists = db.prepare('SELECT id FROM users WHERE username = ?').get(username);
    if (exists) {
      res.status(400).json({ error: 'That username is already in use.' });
      return;
    }

    const hash = bcrypt.hashSync(password, 10);
    const info = db.prepare("INSERT INTO users (username, password_hash, role) VALUES (?, ?, 'TEACHER')").run(username, hash);
    const teacherUserId = Number(info.lastInsertRowid);
    seedStarterSubjectsForTeacher(teacherUserId);

    const token = signToken({ userId: teacherUserId, username, role: 'TEACHER' });
    res.json({ token, user: { username, role: 'TEACHER' } });
  });

  // Auth: login endpoint checking BCrypt hash and expected portal role
  app.post('/api/auth/login', (req, res) => {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const expectedRole = String(req.body?.expectedRole || '').trim().toUpperCase();

    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const user = db
      .prepare('SELECT id, username, password_hash, role FROM users WHERE username = ?')
      .get(username) as { id: number; username: string; password_hash: string | null; role: 'TEACHER' | 'STUDENT' } | undefined;

    if (!user) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    if (!user.password_hash) {
      res.status(401).json({
        error: 'Password has not been set for this student account yet. Ask your teacher to set or reset your password.',
      });
      return;
    }

    const match = bcrypt.compareSync(password, user.password_hash);
    if (!match) {
      res.status(401).json({ error: 'Invalid username or password.' });
      return;
    }

    if (expectedRole && user.role !== expectedRole) {
      res.status(403).json({
        error: `Access Denied: This login portal is restricted to ${expectedRole} accounts.`,
      });
      return;
    }

    const token = signToken({ userId: user.id, username: user.username, role: user.role });
    res.json({ token, user: { username: user.username, role: user.role } });
  });

  app.get('/api/auth/me', requireAuth, (req: AuthedRequest, res) => {
    res.json({ username: req.authUser!.username, role: req.authUser!.role });
  });

  // ---------------- TEACHER (ADMIN) ROUTES ----------------
  app.get('/api/teacher/dashboard', requireAuth, requireRole('TEACHER'), (req: AuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    seedStarterSubjectsForTeacher(teacherId);
    const rawRows = getStudentRowsByTeacher(teacherId);
    const students = rawRows.map((row) => ({
      ...buildStudentSummary(row),
      visiblePassword: decryptForTeacher(row.password_enc),
    }));
    const subjects = db
      .prepare('SELECT id, code, name FROM subjects WHERE teacher_user_id = ? ORDER BY id ASC')
      .all(teacherId);

    let sumPct = 0;
    let scoredCount = 0;
    let topPerformer: (typeof students)[number] | null = null;
    const attentionList: (typeof students)[number][] = [];

    for (const s of students) {
      if (s.totalMax > 0) {
        sumPct += s.overallPercentage;
        scoredCount++;
        if (!topPerformer || s.overallPercentage > topPerformer.overallPercentage) {
          topPerformer = s;
        }
      }
      if (s.needsAttention) attentionList.push(s);
    }

    res.json({
      totalStudents: students.length,
      classAverage: scoredCount > 0 ? round2(sumPct / scoredCount) : 0,
      topPerformer,
      attentionCount: attentionList.length,
      studentsNeedingAttention: attentionList,
      students,
      subjects,
    });
  });

  app.post('/api/teacher/students', requireAuth, requireRole('TEACHER'), (req: AuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const name = String(req.body?.name || '').trim();
    const rollNumber = String(req.body?.rollNumber || '').trim();
    const className = String(req.body?.className || '').trim();
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');

    if (!name || !rollNumber || !className || !username) {
      res.status(400).json({ error: 'Name, USN, branch, and username are required.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }
    if (db.prepare('SELECT id FROM users WHERE username = ?').get(username)) {
      res.status(400).json({ error: `Username '${username}' is already taken.` });
      return;
    }
    if (
      db
        .prepare('SELECT id FROM students WHERE teacher_user_id = ? AND roll_number = ?')
        .get(teacherId, rollNumber)
    ) {
      res.status(400).json({ error: `USN '${rollNumber}' already exists in your class.` });
      return;
    }

    const hash = bcrypt.hashSync(password, 10);
    const enc = encryptForTeacher(password);
    const tx = db.transaction(() => {
      const uRes = db.prepare("INSERT INTO users (username, password_hash, role) VALUES (?, ?, 'STUDENT')").run(username, hash);
      const sRes = db
        .prepare(
          'INSERT INTO students (name, roll_number, class_name, user_id, teacher_user_id, password_enc) VALUES (?, ?, ?, ?, ?, ?)'
        )
        .run(name, rollNumber, className, Number(uRes.lastInsertRowid), teacherId, enc);
      return Number(sRes.lastInsertRowid);
    });
    const newId = tx();
    const row = getStudentRowsByTeacher(teacherId).find((r) => r.id === newId)!;
    res.json({
      ...buildStudentSummary(row),
      visiblePassword: password,
    });
  });

  app.put('/api/teacher/students/:id', requireAuth, requireRole('TEACHER'), (req: AuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const id = Number(req.params.id);
    const name = String(req.body?.name || '').trim();
    const rollNumber = String(req.body?.rollNumber || '').trim();
    const className = String(req.body?.className || '').trim();

    const existing = db
      .prepare('SELECT id, roll_number FROM students WHERE id = ? AND teacher_user_id = ?')
      .get(id, teacherId) as { id: number; roll_number: string } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    if (!name || !rollNumber || !className) {
      res.status(400).json({ error: 'Name, roll number, and class/department are required.' });
      return;
    }
    if (
      existing.roll_number !== rollNumber &&
      db
        .prepare('SELECT id FROM students WHERE teacher_user_id = ? AND roll_number = ? AND id != ?')
        .get(teacherId, rollNumber, id)
    ) {
      res.status(400).json({ error: `Roll number '${rollNumber}' is assigned to another student in your class.` });
      return;
    }

    db.prepare('UPDATE students SET name = ?, roll_number = ?, class_name = ? WHERE id = ? AND teacher_user_id = ?').run(
      name,
      rollNumber,
      className,
      id,
      teacherId
    );
    const updated = getStudentRowsByTeacher(teacherId).find((r) => r.id === id)!;
    res.json(buildStudentSummary(updated));
  });

  app.put('/api/teacher/students/:id/password', requireAuth, requireRole('TEACHER'), (req: AuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const id = Number(req.params.id);
    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }
    const stu = db
      .prepare('SELECT user_id FROM students WHERE id = ? AND teacher_user_id = ?')
      .get(id, teacherId) as { user_id: number } | undefined;
    if (!stu) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    const hash = bcrypt.hashSync(newPassword, 10);
    const enc = encryptForTeacher(newPassword);
    const tx = db.transaction(() => {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, stu.user_id);
      db.prepare('UPDATE students SET password_enc = ? WHERE id = ? AND teacher_user_id = ?').run(enc, id, teacherId);
    });
    tx();
    res.json({ message: 'Student password updated successfully.' });
  });

  app.delete('/api/teacher/students/:id', requireAuth, requireRole('TEACHER'), (req: AuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const id = Number(req.params.id);
    const stu = db
      .prepare('SELECT user_id FROM students WHERE id = ? AND teacher_user_id = ?')
      .get(id, teacherId) as { user_id: number } | undefined;
    if (!stu) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    const tx = db.transaction(() => {
      db.prepare('DELETE FROM students WHERE id = ? AND teacher_user_id = ?').run(id, teacherId);
      db.prepare('DELETE FROM users WHERE id = ?').run(stu.user_id);
    });
    tx();
    res.json({ message: 'Student account deleted.' });
  });

  app.post('/api/teacher/subjects', requireAuth, requireRole('TEACHER'), (req: AuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const code = String(req.body?.code || '').trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    if (!code || !name) {
      res.status(400).json({ error: 'Subject code and name are required.' });
      return;
    }
    if (db.prepare('SELECT id FROM subjects WHERE teacher_user_id = ? AND code = ?').get(teacherId, code)) {
      res.status(400).json({ error: `Subject code '${code}' already exists in your subjects.` });
      return;
    }
    const info = db
      .prepare('INSERT INTO subjects (teacher_user_id, code, name) VALUES (?, ?, ?)')
      .run(teacherId, code, name);
    res.json({ id: Number(info.lastInsertRowid), code, name });
  });

  app.delete('/api/teacher/subjects/:id', requireAuth, requireRole('TEACHER'), (req: AuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const id = Number(req.params.id);
    const result = db.prepare('DELETE FROM subjects WHERE id = ? AND teacher_user_id = ?').run(id, teacherId);
    if (result.changes === 0) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }
    res.json({ message: 'Subject deleted.' });
  });

  app.post('/api/teacher/marks', requireAuth, requireRole('TEACHER'), (req: AuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const studentId = Number(req.body?.studentId);
    const subjectId = Number(req.body?.subjectId);
    const examType = String(req.body?.examType || '');
    const marksObtained = Number(req.body?.marksObtained);
    const maxMarks = req.body?.maxMarks !== undefined ? Number(req.body.maxMarks) : 100;

    if (!EXAM_TYPES.some((e) => e.key === examType)) {
      res.status(400).json({ error: 'Invalid exam type.' });
      return;
    }
    if (Number.isNaN(marksObtained) || Number.isNaN(maxMarks) || maxMarks <= 0 || marksObtained < 0 || marksObtained > maxMarks) {
      res.status(400).json({ error: 'Marks obtained must be between 0 and max marks.' });
      return;
    }
    if (!db.prepare('SELECT id FROM students WHERE id = ? AND teacher_user_id = ?').get(studentId, teacherId)) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    if (!db.prepare('SELECT id FROM subjects WHERE id = ? AND teacher_user_id = ?').get(subjectId, teacherId)) {
      res.status(404).json({ error: 'Subject not found in your curriculum.' });
      return;
    }

    db.prepare(
      `INSERT INTO marks (student_id, subject_id, exam_type, marks_obtained, max_marks)
       VALUES (?, ?, ?, ?, ?)
       ON CONFLICT(student_id, subject_id, exam_type)
       DO UPDATE SET marks_obtained = excluded.marks_obtained, max_marks = excluded.max_marks`
    ).run(studentId, subjectId, examType, marksObtained, maxMarks);

    res.json({ message: 'Marks saved successfully.' });
  });

  app.post('/api/teacher/attendance', requireAuth, requireRole('TEACHER'), (req: AuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const studentId = Number(req.body?.studentId);
    const subjectId = Number(req.body?.subjectId);
    const percentage = Number(req.body?.percentage);

    if (Number.isNaN(percentage) || percentage < 0 || percentage > 100) {
      res.status(400).json({ error: 'Attendance percentage must be between 0 and 100.' });
      return;
    }
    if (!db.prepare('SELECT id FROM students WHERE id = ? AND teacher_user_id = ?').get(studentId, teacherId)) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    if (!db.prepare('SELECT id FROM subjects WHERE id = ? AND teacher_user_id = ?').get(subjectId, teacherId)) {
      res.status(404).json({ error: 'Subject not found in your curriculum.' });
      return;
    }

    db.prepare(
      `INSERT INTO attendance (student_id, subject_id, percentage)
       VALUES (?, ?, ?)
       ON CONFLICT(student_id, subject_id)
       DO UPDATE SET percentage = excluded.percentage`
    ).run(studentId, subjectId, percentage);

    res.json({ message: 'Attendance updated successfully.' });
  });

  app.get('/api/teacher/students/:studentId/remarks', requireAuth, requireRole('TEACHER'), (req: AuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const studentId = Number(req.params.studentId);
    if (!db.prepare('SELECT id FROM students WHERE id = ? AND teacher_user_id = ?').get(studentId, teacherId)) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    const list = db
      .prepare('SELECT id, student_id as studentId, message, author_name as authorName, created_at as createdAt FROM remarks WHERE student_id = ? ORDER BY id DESC')
      .all(studentId);
    res.json(list);
  });

  app.post('/api/teacher/remarks', requireAuth, requireRole('TEACHER'), (req: AuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const studentId = Number(req.body?.studentId);
    const message = String(req.body?.message || '').trim();
    if (!message) {
      res.status(400).json({ error: 'Remark text cannot be empty.' });
      return;
    }
    if (!db.prepare('SELECT id FROM students WHERE id = ? AND teacher_user_id = ?').get(studentId, teacherId)) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    const createdAt = new Date().toISOString();
    const info = db
      .prepare('INSERT INTO remarks (student_id, message, author_name, created_at) VALUES (?, ?, ?, ?)')
      .run(studentId, message, req.authUser!.username, createdAt);
    res.json({
      id: Number(info.lastInsertRowid),
      studentId,
      message,
      authorName: req.authUser!.username,
      createdAt,
    });
  });

  app.delete('/api/teacher/remarks/:id', requireAuth, requireRole('TEACHER'), (req: AuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const id = Number(req.params.id);
    const owned = db
      .prepare('SELECT r.id FROM remarks r JOIN students s ON r.student_id = s.id WHERE r.id = ? AND s.teacher_user_id = ?')
      .get(id, teacherId);
    if (!owned) {
      res.status(404).json({ error: 'Remark not found.' });
      return;
    }
    db.prepare('DELETE FROM remarks WHERE id = ?').run(id);
    res.json({ message: 'Remark deleted.' });
  });

  app.get('/api/teacher/students/:studentId/semesters', requireAuth, requireRole('TEACHER'), (req: AuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const studentId = Number(req.params.studentId);
    if (!db.prepare('SELECT id FROM students WHERE id = ? AND teacher_user_id = ?').get(studentId, teacherId)) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    const transcript = buildStudentSemesterTranscript(studentId);
    res.json(transcript);
  });

  app.post('/api/teacher/semester-records', requireAuth, requireRole('TEACHER'), (req: AuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const studentId = Number(req.body?.studentId);
    const semester = Number(req.body?.semester);
    const subjectCode = String(req.body?.subjectCode || '').trim().toUpperCase();
    const subjectName = String(req.body?.subjectName || '').trim();
    const credits = Number(req.body?.credits);
    const marks = Number(req.body?.marks);

    if (!db.prepare('SELECT id FROM students WHERE id = ? AND teacher_user_id = ?').get(studentId, teacherId)) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    if (!Number.isInteger(semester) || semester < 1 || semester > 12) {
      res.status(400).json({ error: 'Semester must be an integer between 1 and 12.' });
      return;
    }
    if (!subjectCode || !subjectName) {
      res.status(400).json({ error: 'Subject code and subject name are required.' });
      return;
    }
    if (Number.isNaN(credits) || credits <= 0 || credits > 20) {
      res.status(400).json({ error: 'Credits must be between 0.5 and 20.' });
      return;
    }
    if (Number.isNaN(marks) || marks < 0 || marks > 100) {
      res.status(400).json({ error: 'Marks must be between 0 and 100.' });
      return;
    }

    db.prepare(
      `INSERT INTO semester_records (student_id, semester, subject_code, subject_name, credits, marks)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT(student_id, semester, subject_code)
       DO UPDATE SET subject_name = excluded.subject_name, credits = excluded.credits, marks = excluded.marks`
    ).run(studentId, semester, subjectCode, subjectName, credits, marks);

    res.json(buildStudentSemesterTranscript(studentId));
  });

  app.delete('/api/teacher/semester-records/:id', requireAuth, requireRole('TEACHER'), (req: AuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const id = Number(req.params.id);
    const existing = db
      .prepare(
        'SELECT sr.student_id FROM semester_records sr JOIN students s ON sr.student_id = s.id WHERE sr.id = ? AND s.teacher_user_id = ?'
      )
      .get(id, teacherId) as { student_id: number } | undefined;
    if (!existing) {
      res.status(404).json({ error: 'Semester record not found.' });
      return;
    }
    db.prepare('DELETE FROM semester_records WHERE id = ?').run(id);
    res.json(buildStudentSemesterTranscript(existing.student_id));
  });

  // ---------------- STUDENT ROUTES ----------------
  app.get('/api/student/profile', requireAuth, requireRole('STUDENT'), (req: AuthedRequest, res) => {
    const allRows = getAllStudentRows();
    const myRow = allRows.find((r) => r.username === req.authUser!.username);
    if (!myRow) {
      res.status(404).json({ error: 'Student profile not found.' });
      return;
    }
    const classRows = myRow.teacher_user_id
      ? getStudentRowsByTeacher(myRow.teacher_user_id)
      : allRows;
    const classSummaries = classRows.map(buildStudentSummary);
    const mySummary = classSummaries.find((s) => s.id === myRow.id)!;

    // Compute class rank by overallPercentage descending within the teacher's class
    const sorted = [...classSummaries].sort((a, b) => b.overallPercentage - a.overallPercentage);
    const rank = sorted.findIndex((s) => s.id === myRow.id) + 1;

    const remarks = db
      .prepare('SELECT id, message, author_name as authorName, created_at as createdAt FROM remarks WHERE student_id = ? ORDER BY id DESC')
      .all(myRow.id);

    res.json({
      ...mySummary,
      classRank: rank,
      totalStudents: classSummaries.length,
      remarks,
    });
  });

  app.get('/api/student/semesters', requireAuth, requireRole('STUDENT'), (req: AuthedRequest, res) => {
    const row = db
      .prepare('SELECT s.id FROM students s JOIN users u ON s.user_id = u.id WHERE u.username = ?')
      .get(req.authUser!.username) as { id: number } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Student profile not found.' });
      return;
    }
    res.json(buildStudentSemesterTranscript(row.id));
  });

  app.put('/api/student/photo', requireAuth, requireRole('STUDENT'), (req: AuthedRequest, res) => {
    const photoUrl = String(req.body?.photoUrl || '').trim();
    if (photoUrl !== '' && !isValidImageDataUrl(photoUrl)) {
      res.status(400).json({ error: 'Please upload a valid PNG, JPG, or WEBP image under 1.5 MB.' });
      return;
    }

    const row = db
      .prepare('SELECT s.id FROM students s JOIN users u ON s.user_id = u.id WHERE u.username = ?')
      .get(req.authUser!.username) as { id: number } | undefined;
    if (!row) {
      res.status(404).json({ error: 'Student profile not found.' });
      return;
    }

    db.prepare('UPDATE students SET photo_url = ? WHERE id = ?').run(photoUrl || null, row.id);
    res.json({ photoUrl: photoUrl || null, message: photoUrl ? 'Profile photo updated.' : 'Profile photo removed.' });
  });

  app.put('/api/student/password', requireAuth, requireRole('STUDENT'), (req: AuthedRequest, res) => {
    const currentPassword = String(req.body?.currentPassword || '');
    const newPassword = String(req.body?.newPassword || '');

    if (!currentPassword) {
      res.status(400).json({ error: 'Current password is required.' });
      return;
    }
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    const user = db
      .prepare('SELECT u.id as userId, u.password_hash as passwordHash, s.id as studentId FROM users u JOIN students s ON s.user_id = u.id WHERE u.username = ?')
      .get(req.authUser!.username) as { userId: number; passwordHash: string | null; studentId: number } | undefined;

    if (!user || !user.passwordHash) {
      res.status(404).json({ error: 'Student account not found.' });
      return;
    }
    if (!bcrypt.compareSync(currentPassword, user.passwordHash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }

    const hash = bcrypt.hashSync(newPassword, 10);
    const enc = encryptForTeacher(newPassword);
    const tx = db.transaction(() => {
      db.prepare('UPDATE users SET password_hash = ? WHERE id = ?').run(hash, user.userId);
      db.prepare('UPDATE students SET password_enc = ? WHERE id = ?').run(enc, user.studentId);
    });
    tx();

    res.json({ message: 'Password updated successfully.' });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok' });
  });

  // Vite dev middleware or production static serving
  const isProduction = process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);
  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Academic Progress Tracker server running on http://localhost:${PORT}`);
  });
}

startServer();
