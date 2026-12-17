import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import bcrypt from 'bcryptjs';
import {
  type DbAttendance,
  type DbMark,
  type DbSemesterRecord,
  type DbStudent,
  type DbSubject,
  type UserRole,
  buildStudentSummary,
  collectOrderedExamNames,
  encryptWithKey,
  formatSemesterTranscript,
  isValidImageDataUrl,
  round2,
} from './academic.ts';

interface LocalUser {
  id: string;
  username: string;
  passwordHash: string;
  role: UserRole;
  fullName: string | null;
  createdAt: string;
}

interface LocalRemark {
  id: number;
  student_id: number;
  message: string;
  author_name: string;
  created_at: string;
}

interface StoreData {
  secretSeed: string;
  nextStudentId: number;
  nextSubjectId: number;
  nextRemarkId: number;
  nextSemesterRecordId: number;
  users: LocalUser[];
  students: DbStudent[];
  subjects: DbSubject[];
  marks: DbMark[];
  attendance: DbAttendance[];
  remarks: LocalRemark[];
  semesterRecords: DbSemesterRecord[];
}

function resolveStoreFilePath(): string {
  const preferred = path.resolve(process.cwd(), 'data');
  const fallback = path.join(os.tmpdir(), 'academic-tracker-data');
  for (const dir of [preferred, fallback]) {
    try {
      if (!fs.existsSync(dir)) {
        fs.mkdirSync(dir, { recursive: true });
      }
      fs.accessSync(dir, fs.constants.W_OK);
      return path.join(dir, 'edutrack-store.json');
    } catch {
      // Try next directory
    }
  }
  return path.join(os.tmpdir(), 'edutrack-store.json');
}

function createEmptyStore(): StoreData {
  return {
    secretSeed: crypto.randomBytes(32).toString('hex'),
    nextStudentId: 1,
    nextSubjectId: 1,
    nextRemarkId: 1,
    nextSemesterRecordId: 1,
    users: [],
    students: [],
    subjects: [],
    marks: [],
    attendance: [],
    remarks: [],
    semesterRecords: [],
  };
}

class PersistentLocalStore {
  private filePath: string;
  private data: StoreData;

  constructor() {
    this.filePath = resolveStoreFilePath();
    this.data = this.loadFromDisk();
    this.bootstrapEnvIfNeeded();
  }

  private loadFromDisk(): StoreData {
    try {
      if (fs.existsSync(this.filePath)) {
        const raw = fs.readFileSync(this.filePath, 'utf8');
        const parsed = JSON.parse(raw) as Partial<StoreData>;
        return {
          secretSeed: parsed.secretSeed || crypto.randomBytes(32).toString('hex'),
          nextStudentId: parsed.nextStudentId || 1,
          nextSubjectId: parsed.nextSubjectId || 1,
          nextRemarkId: parsed.nextRemarkId || 1,
          nextSemesterRecordId: parsed.nextSemesterRecordId || 1,
          users: Array.isArray(parsed.users) ? parsed.users : [],
          students: Array.isArray(parsed.students) ? parsed.students : [],
          subjects: Array.isArray(parsed.subjects) ? parsed.subjects : [],
          marks: Array.isArray(parsed.marks) ? parsed.marks : [],
          attendance: Array.isArray(parsed.attendance) ? parsed.attendance : [],
          remarks: Array.isArray(parsed.remarks) ? parsed.remarks : [],
          semesterRecords: Array.isArray(parsed.semesterRecords) ? parsed.semesterRecords : [],
        };
      }
    } catch {
      // Fall back to fresh store if corrupted
    }
    const fresh = createEmptyStore();
    this.persist(fresh);
    return fresh;
  }

  private persist(target: StoreData = this.data) {
    const tmpPath = `${this.filePath}.${process.pid}.tmp`;
    fs.writeFileSync(tmpPath, JSON.stringify(target, null, 2), 'utf8');
    fs.renameSync(tmpPath, this.filePath);
  }

  private bootstrapEnvIfNeeded() {
    let changed = false;
    const envTeacher = process.env.TEACHER_INITIAL_PASSWORD?.trim();
    if (envTeacher && envTeacher.length >= 6 && !this.data.users.some((u) => u.role === 'TEACHER')) {
      this.data.users.push({
        id: crypto.randomUUID(),
        username: 'teacher',
        passwordHash: bcrypt.hashSync(envTeacher, 10),
        role: 'TEACHER',
        fullName: 'Faculty Member',
        createdAt: new Date().toISOString(),
      });
      changed = true;
    }
    if (changed) this.persist();
  }

  getSigningSecret(): string {
    return process.env.SESSION_SECRET?.trim() || this.data.secretSeed;
  }

  getEncryptionKey(): Buffer {
    return crypto.createHash('sha256').update(this.getSigningSecret()).digest();
  }

  snapshot(): StoreData {
    this.data = this.loadFromDisk();
    return this.data;
  }

  commit() {
    this.persist(this.data);
  }
}

interface TokenPayload {
  userId: string;
  username: string;
  role: UserRole;
  exp: number;
}

interface LocalAuthedRequest extends Request {
  authUser?: TokenPayload;
}

export function registerLocalRoutes(app: express.Express) {
  const store = new PersistentLocalStore();

  function signToken(payload: Omit<TokenPayload, 'exp'>): string {
    const full: TokenPayload = { ...payload, exp: Date.now() + 1000 * 60 * 60 * 12 };
    const encoded = Buffer.from(JSON.stringify(full)).toString('base64url');
    const sig = crypto.createHmac('sha256', store.getSigningSecret()).update(encoded).digest('base64url');
    return `${encoded}.${sig}`;
  }

  function verifyToken(token: string): TokenPayload | null {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expected = crypto.createHmac('sha256', store.getSigningSecret()).update(encoded).digest('base64url');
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

  function requireAuth(req: LocalAuthedRequest, res: Response, next: NextFunction) {
    const header = req.headers.authorization || '';
    if (!header.startsWith('Bearer ')) {
      res.status(401).json({ error: 'Authentication required. Please log in.' });
      return;
    }
    const token = header.slice(7).trim();
    const payload = verifyToken(token);
    if (!payload) {
      res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
      return;
    }
    const db = store.snapshot();
    const user = db.users.find((u) => u.id === payload.userId);
    if (!user || user.role !== payload.role) {
      res.status(401).json({ error: 'Account profile not found or inactive.' });
      return;
    }
    req.authUser = payload;
    next();
  }

  function requireRole(...roles: UserRole[]) {
    return (req: LocalAuthedRequest, res: Response, next: NextFunction) => {
      if (!req.authUser || !roles.includes(req.authUser.role)) {
        res.status(403).json({
          error: `Access Denied: This resource is restricted to ${roles.join(' / ').toLowerCase()} accounts.`,
        });
        return;
      }
      next();
    };
  }

  app.get('/api/health', (_req, res) => {
    res.json({
      status: 'ok',
      mode: 'local-preview',
      supabaseConfigured: false,
      databaseReachable: true,
    });
  });

  app.get('/api/auth/bootstrap-status', (_req, res) => {
    const db = store.snapshot();
    res.json({
      supabaseConfigured: false,
      needsTeacherSetup: !db.users.some((u) => u.role === 'TEACHER'),
    });
  });

  app.post('/api/auth/register-teacher', (req, res) => {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const fullName = String(req.body?.fullName || '').trim();

    if (username.length < 3) {
      res.status(400).json({ error: 'Teacher username must be at least 3 characters.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const db = store.snapshot();
    if (db.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      res.status(400).json({ error: `Username '${username}' is already in use.` });
      return;
    }

    const user: LocalUser = {
      id: crypto.randomUUID(),
      username,
      passwordHash: bcrypt.hashSync(password, 10),
      role: 'TEACHER',
      fullName: fullName || username,
      createdAt: new Date().toISOString(),
    };
    db.users.push(user);
    store.commit();

    const token = signToken({ userId: user.id, username: user.username, role: 'TEACHER' });
    res.json({ token, user: { username: user.username, role: 'TEACHER' as UserRole, fullName: user.fullName } });
  });

  app.post('/api/auth/login', (req, res) => {
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');
    const expectedRole = String(req.body?.expectedRole || '').trim().toUpperCase();

    if (!username || !password) {
      res.status(400).json({ error: 'Username and password are required.' });
      return;
    }

    const db = store.snapshot();
    const user = db.users.find((u) => u.username.toLowerCase() === username.toLowerCase());
    if (!user || !bcrypt.compareSync(password, user.passwordHash)) {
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
    res.json({
      token,
      user: { username: user.username, role: user.role, fullName: user.fullName },
    });
  });

  app.get('/api/auth/me', requireAuth, (req: LocalAuthedRequest, res) => {
    const db = store.snapshot();
    const user = db.users.find((u) => u.id === req.authUser!.userId);
    res.json({
      username: req.authUser!.username,
      role: req.authUser!.role,
      fullName: user?.fullName || null,
    });
  });

  // ---------------- TEACHER ROUTES ----------------
  app.get('/api/teacher/dashboard', requireAuth, requireRole('TEACHER'), (req: LocalAuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const db = store.snapshot();
    const encKey = store.getEncryptionKey();
    const userMap = new Map(db.users.map((u) => [u.id, u.username]));

    const subjects = db.subjects
      .filter((s) => s.teacher_user_id === teacherId)
      .sort((a, b) => a.id - b.id);

    const teacherStudents = db.students
      .filter((s) => s.teacher_user_id === teacherId)
      .sort((a, b) => a.roll_number.localeCompare(b.roll_number));
    const teacherStudentIds = new Set(teacherStudents.map((s) => s.id));
    const teacherMarks = db.marks.filter((m) => teacherStudentIds.has(m.student_id));
    const examNames = collectOrderedExamNames(teacherMarks);

    const students = teacherStudents.map((s) =>
      buildStudentSummary(
        { ...s, username: userMap.get(s.user_id) || '' },
        subjects,
        teacherMarks.filter((m) => m.student_id === s.id),
        db.attendance.filter((a) => a.student_id === s.id),
        examNames,
        true,
        encKey
      )
    );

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
      subjects: subjects.map((s) => ({
        id: s.id,
        code: s.code,
        name: s.name,
        credits: Number(s.credits),
      })),
      examNames,
    });
  });

  app.post('/api/teacher/students', requireAuth, requireRole('TEACHER'), (req: LocalAuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const name = String(req.body?.name || '').trim();
    const rollNumber = String(req.body?.rollNumber || '').trim().toUpperCase();
    const className = String(req.body?.className || '').trim();
    const semester = Number(req.body?.semester);
    const username = String(req.body?.username || '').trim();
    const password = String(req.body?.password || '');

    if (!name || !rollNumber || !className || !username) {
      res.status(400).json({ error: 'Name, USN, branch, semester, and username are required.' });
      return;
    }
    if (!Number.isInteger(semester) || semester < 1 || semester > 12) {
      res.status(400).json({ error: 'Semester must be selected (between 1 and 12).' });
      return;
    }
    if (username.length < 3) {
      res.status(400).json({ error: 'Student login username must be at least 3 characters.' });
      return;
    }
    if (password.length < 6) {
      res.status(400).json({ error: 'Password must be at least 6 characters.' });
      return;
    }

    const db = store.snapshot();
    if (db.users.some((u) => u.username.toLowerCase() === username.toLowerCase())) {
      res.status(400).json({ error: `Username '${username}' is already taken.` });
      return;
    }
    if (db.students.some((s) => s.roll_number.toUpperCase() === rollNumber)) {
      res.status(400).json({ error: `USN '${rollNumber}' is already registered.` });
      return;
    }

    const userId = crypto.randomUUID();
    const encKey = store.getEncryptionKey();
    const enc = encryptWithKey(password, encKey);

    db.users.push({
      id: userId,
      username,
      passwordHash: bcrypt.hashSync(password, 10),
      role: 'STUDENT',
      fullName: name,
      createdAt: new Date().toISOString(),
    });

    const student: DbStudent = {
      id: db.nextStudentId++,
      user_id: userId,
      teacher_user_id: teacherId,
      name,
      roll_number: rollNumber,
      class_name: className,
      semester,
      photo_url: null,
      password_enc: enc,
    };
    db.students.push(student);
    store.commit();

    const subjects = db.subjects.filter((s) => s.teacher_user_id === teacherId).sort((a, b) => a.id - b.id);
    const summary = buildStudentSummary({ ...student, username }, subjects, [], [], [], true, encKey);
    res.json({ ...summary, visiblePassword: password });
  });

  app.put('/api/teacher/students/:id', requireAuth, requireRole('TEACHER'), (req: LocalAuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const id = Number(req.params.id);
    const name = String(req.body?.name || '').trim();
    const rollNumber = String(req.body?.rollNumber || '').trim().toUpperCase();
    const className = String(req.body?.className || '').trim();
    const semester = Number(req.body?.semester);

    if (!name || !rollNumber || !className) {
      res.status(400).json({ error: 'Name, USN, branch, and semester are required.' });
      return;
    }
    if (!Number.isInteger(semester) || semester < 1 || semester > 12) {
      res.status(400).json({ error: 'Semester must be selected (between 1 and 12).' });
      return;
    }

    const db = store.snapshot();
    const existing = db.students.find((s) => s.id === id && s.teacher_user_id === teacherId);
    if (!existing) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    if (db.students.some((s) => s.id !== id && s.roll_number.toUpperCase() === rollNumber)) {
      res.status(400).json({ error: `USN '${rollNumber}' is assigned to another student.` });
      return;
    }

    existing.name = name;
    existing.roll_number = rollNumber;
    existing.class_name = className;
    existing.semester = semester;
    store.commit();
    res.json({
      id: existing.id,
      name: existing.name,
      rollNumber: existing.roll_number,
      className: existing.class_name,
      semester: existing.semester,
    });
  });

  app.put('/api/teacher/students/:id/password', requireAuth, requireRole('TEACHER'), (req: LocalAuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const id = Number(req.params.id);
    const newPassword = String(req.body?.newPassword || '');
    if (newPassword.length < 6) {
      res.status(400).json({ error: 'New password must be at least 6 characters.' });
      return;
    }

    const db = store.snapshot();
    const stu = db.students.find((s) => s.id === id && s.teacher_user_id === teacherId);
    if (!stu) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    const user = db.users.find((u) => u.id === stu.user_id);
    if (user) {
      user.passwordHash = bcrypt.hashSync(newPassword, 10);
    }
    stu.password_enc = encryptWithKey(newPassword, store.getEncryptionKey());
    store.commit();
    res.json({ message: 'Student password updated successfully.' });
  });

  app.delete('/api/teacher/students/:id', requireAuth, requireRole('TEACHER'), (req: LocalAuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const id = Number(req.params.id);
    const db = store.snapshot();
    const stu = db.students.find((s) => s.id === id && s.teacher_user_id === teacherId);
    if (!stu) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    db.students = db.students.filter((s) => s.id !== id);
    db.users = db.users.filter((u) => u.id !== stu.user_id);
    db.marks = db.marks.filter((m) => m.student_id !== id);
    db.attendance = db.attendance.filter((a) => a.student_id !== id);
    db.remarks = db.remarks.filter((r) => r.student_id !== id);
    db.semesterRecords = db.semesterRecords.filter((sr) => sr.student_id !== id);
    store.commit();
    res.json({ message: 'Student account deleted.' });
  });

  app.post('/api/teacher/subjects', requireAuth, requireRole('TEACHER'), (req: LocalAuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const code = String(req.body?.code || '').trim().toUpperCase();
    const name = String(req.body?.name || '').trim();
    const credits = Number(req.body?.credits);

    if (!code || !name) {
      res.status(400).json({ error: 'Subject code and name are required.' });
      return;
    }
    if (Number.isNaN(credits) || credits <= 0 || credits > 20) {
      res.status(400).json({ error: 'Credits must be between 0.5 and 20.' });
      return;
    }

    const db = store.snapshot();
    if (db.subjects.some((s) => s.teacher_user_id === teacherId && s.code === code)) {
      res.status(400).json({ error: `Subject code '${code}' already exists in your curriculum.` });
      return;
    }

    const subj: DbSubject = {
      id: db.nextSubjectId++,
      teacher_user_id: teacherId,
      code,
      name,
      credits,
    };
    db.subjects.push(subj);
    store.commit();
    res.json({ id: subj.id, code: subj.code, name: subj.name, credits: subj.credits });
  });

  app.delete('/api/teacher/subjects/:id', requireAuth, requireRole('TEACHER'), (req: LocalAuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const id = Number(req.params.id);
    const db = store.snapshot();
    const idx = db.subjects.findIndex((s) => s.id === id && s.teacher_user_id === teacherId);
    if (idx === -1) {
      res.status(404).json({ error: 'Subject not found.' });
      return;
    }
    db.subjects.splice(idx, 1);
    db.marks = db.marks.filter((m) => m.subject_id !== id);
    db.attendance = db.attendance.filter((a) => a.subject_id !== id);
    store.commit();
    res.json({ message: 'Subject deleted.' });
  });

  function syncLocalMarksToSemesterAndComputeSgpa(
    db: StoreData,
    teacherId: string,
    stu: DbStudent,
    subj?: DbSubject
  ): number {
    const stuMarks = db.marks.filter((m) => m.student_id === stu.id);
    if (subj && stu.semester && Number.isInteger(stu.semester) && stu.semester >= 1 && stu.semester <= 12) {
      let subjObt = 0;
      let subjMax = 0;
      for (const m of stuMarks) {
        if (m.subject_id === subj.id) {
          subjObt += Number(m.marks_obtained);
          subjMax += Number(m.max_marks);
        }
      }
      const codeUpper = subj.code.trim().toUpperCase();
      if (subjMax > 0) {
        const avgPct = round2(Math.min(100, Math.max(0, (subjObt / subjMax) * 100)));
        const existingSem = db.semesterRecords.find(
          (sr) => sr.student_id === stu.id && sr.semester === stu.semester && sr.subject_code === codeUpper
        );
        if (existingSem) {
          existingSem.subject_name = subj.name;
          existingSem.credits = Number(subj.credits) || 4;
          existingSem.marks = avgPct;
        } else {
          db.semesterRecords.push({
            id: db.nextSemesterRecordId++,
            student_id: stu.id,
            semester: stu.semester,
            subject_code: codeUpper,
            subject_name: subj.name,
            credits: Number(subj.credits) || 4,
            marks: avgPct,
          });
        }
      } else {
        db.semesterRecords = db.semesterRecords.filter(
          (sr) => !(sr.student_id === stu.id && sr.semester === stu.semester && sr.subject_code === codeUpper)
        );
      }
    }

    const teacherSubjects = db.subjects.filter((s) => s.teacher_user_id === teacherId);
    const summary = buildStudentSummary(
      stu,
      teacherSubjects,
      stuMarks,
      [],
      collectOrderedExamNames(stuMarks),
      false,
      null
    );
    return summary.sgpa;
  }

  app.post('/api/teacher/marks', requireAuth, requireRole('TEACHER'), (req: LocalAuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const studentId = Number(req.body?.studentId);
    const subjectId = Number(req.body?.subjectId);
    const examType = String(req.body?.examType || '').trim();
    const marksObtained = Number(req.body?.marksObtained);
    const maxMarks = Number(req.body?.maxMarks);

    if (!examType || examType.length > 60) {
      res.status(400).json({ error: 'Test / exam name is required (max 60 characters).' });
      return;
    }
    if (Number.isNaN(maxMarks) || maxMarks <= 0) {
      res.status(400).json({ error: 'Max marks must be greater than 0.' });
      return;
    }
    if (Number.isNaN(marksObtained) || marksObtained < 0 || marksObtained > maxMarks) {
      res.status(400).json({ error: 'Marks obtained must be between 0 and max marks.' });
      return;
    }

    const db = store.snapshot();
    const stu = db.students.find((s) => s.id === studentId && s.teacher_user_id === teacherId);
    if (!stu) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    const subj = db.subjects.find((s) => s.id === subjectId && s.teacher_user_id === teacherId);
    if (!subj) {
      res.status(404).json({ error: 'Subject not found in your curriculum.' });
      return;
    }

    const existing = db.marks.find(
      (m) =>
        m.student_id === studentId &&
        m.subject_id === subjectId &&
        m.exam_type.toLowerCase() === examType.toLowerCase()
    );
    if (existing) {
      existing.exam_type = examType;
      existing.marks_obtained = marksObtained;
      existing.max_marks = maxMarks;
    } else {
      db.marks.push({
        student_id: studentId,
        subject_id: subjectId,
        exam_type: examType,
        marks_obtained: marksObtained,
        max_marks: maxMarks,
      });
    }
    const sgpa = syncLocalMarksToSemesterAndComputeSgpa(db, teacherId, stu, subj);
    store.commit();
    res.json({ message: 'Marks saved successfully.', sgpa });
  });

  app.delete('/api/teacher/marks', requireAuth, requireRole('TEACHER'), (req: LocalAuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const studentId = Number(req.body?.studentId);
    const subjectId = Number(req.body?.subjectId);
    const examType = String(req.body?.examType || '').trim();
    const db = store.snapshot();
    const stu = db.students.find((s) => s.id === studentId && s.teacher_user_id === teacherId);
    if (!stu) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    const subj = db.subjects.find((s) => s.id === subjectId && s.teacher_user_id === teacherId);
    db.marks = db.marks.filter(
      (m) => !(m.student_id === studentId && m.subject_id === subjectId && m.exam_type === examType)
    );
    const sgpa = syncLocalMarksToSemesterAndComputeSgpa(db, teacherId, stu, subj);
    store.commit();
    res.json({ message: 'Mark removed.', sgpa });
  });

  app.post('/api/teacher/attendance', requireAuth, requireRole('TEACHER'), (req: LocalAuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const studentId = Number(req.body?.studentId);
    const subjectId = Number(req.body?.subjectId);
    const percentage = Number(req.body?.percentage);

    if (Number.isNaN(percentage) || percentage < 0 || percentage > 100) {
      res.status(400).json({ error: 'Attendance percentage must be between 0 and 100.' });
      return;
    }

    const db = store.snapshot();
    if (!db.students.some((s) => s.id === studentId && s.teacher_user_id === teacherId)) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    if (!db.subjects.some((s) => s.id === subjectId && s.teacher_user_id === teacherId)) {
      res.status(404).json({ error: 'Subject not found in your curriculum.' });
      return;
    }

    const existing = db.attendance.find((a) => a.student_id === studentId && a.subject_id === subjectId);
    if (existing) {
      existing.percentage = percentage;
    } else {
      db.attendance.push({ student_id: studentId, subject_id: subjectId, percentage });
    }
    store.commit();
    res.json({ message: 'Attendance updated successfully.' });
  });

  app.get('/api/teacher/students/:studentId/remarks', requireAuth, requireRole('TEACHER'), (req: LocalAuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const studentId = Number(req.params.studentId);
    const db = store.snapshot();
    if (!db.students.some((s) => s.id === studentId && s.teacher_user_id === teacherId)) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    const list = db.remarks
      .filter((r) => r.student_id === studentId)
      .sort((a, b) => b.id - a.id)
      .map((r) => ({
        id: r.id,
        studentId: r.student_id,
        message: r.message,
        authorName: r.author_name,
        createdAt: r.created_at,
      }));
    res.json(list);
  });

  app.post('/api/teacher/remarks', requireAuth, requireRole('TEACHER'), (req: LocalAuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const studentId = Number(req.body?.studentId);
    const message = String(req.body?.message || '').trim();
    if (!message) {
      res.status(400).json({ error: 'Remark text cannot be empty.' });
      return;
    }

    const db = store.snapshot();
    if (!db.students.some((s) => s.id === studentId && s.teacher_user_id === teacherId)) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }

    const remark: LocalRemark = {
      id: db.nextRemarkId++,
      student_id: studentId,
      message,
      author_name: req.authUser!.username,
      created_at: new Date().toISOString(),
    };
    db.remarks.push(remark);
    store.commit();
    res.json({
      id: remark.id,
      studentId: remark.student_id,
      message: remark.message,
      authorName: remark.author_name,
      createdAt: remark.created_at,
    });
  });

  app.delete('/api/teacher/remarks/:id', requireAuth, requireRole('TEACHER'), (req: LocalAuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const id = Number(req.params.id);
    const db = store.snapshot();
    const remark = db.remarks.find((r) => r.id === id);
    if (!remark || !db.students.some((s) => s.id === remark.student_id && s.teacher_user_id === teacherId)) {
      res.status(404).json({ error: 'Remark not found.' });
      return;
    }
    db.remarks = db.remarks.filter((r) => r.id !== id);
    store.commit();
    res.json({ message: 'Remark deleted.' });
  });

  app.get('/api/teacher/students/:studentId/semesters', requireAuth, requireRole('TEACHER'), (req: LocalAuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const studentId = Number(req.params.studentId);
    const db = store.snapshot();
    const stu = db.students.find((s) => s.id === studentId && s.teacher_user_id === teacherId);
    if (!stu) {
      res.status(404).json({ error: 'Student not found in your class.' });
      return;
    }
    res.json(
      formatSemesterTranscript(
        stu,
        db.semesterRecords.filter((sr) => sr.student_id === studentId)
      )
    );
  });

  app.post('/api/teacher/semester-records', requireAuth, requireRole('TEACHER'), (req: LocalAuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const studentId = Number(req.body?.studentId);
    const semester = Number(req.body?.semester);
    const subjectCode = String(req.body?.subjectCode || '').trim().toUpperCase();
    const subjectName = String(req.body?.subjectName || '').trim();
    const credits = Number(req.body?.credits);
    const marks = Number(req.body?.marks);

    const db = store.snapshot();
    const stu = db.students.find((s) => s.id === studentId && s.teacher_user_id === teacherId);
    if (!stu) {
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

    const existing = db.semesterRecords.find(
      (sr) => sr.student_id === studentId && sr.semester === semester && sr.subject_code === subjectCode
    );
    if (existing) {
      existing.subject_name = subjectName;
      existing.credits = credits;
      existing.marks = marks;
    } else {
      db.semesterRecords.push({
        id: db.nextSemesterRecordId++,
        student_id: studentId,
        semester,
        subject_code: subjectCode,
        subject_name: subjectName,
        credits,
        marks,
      });
    }
    store.commit();
    res.json(
      formatSemesterTranscript(
        stu,
        db.semesterRecords.filter((sr) => sr.student_id === studentId)
      )
    );
  });

  app.delete('/api/teacher/semester-records/:id', requireAuth, requireRole('TEACHER'), (req: LocalAuthedRequest, res) => {
    const teacherId = req.authUser!.userId;
    const id = Number(req.params.id);
    const db = store.snapshot();
    const rec = db.semesterRecords.find((sr) => sr.id === id);
    const stu = rec ? db.students.find((s) => s.id === rec.student_id && s.teacher_user_id === teacherId) : undefined;
    if (!rec || !stu) {
      res.status(404).json({ error: 'Semester record not found.' });
      return;
    }
    db.semesterRecords = db.semesterRecords.filter((sr) => sr.id !== id);
    store.commit();
    res.json(
      formatSemesterTranscript(
        stu,
        db.semesterRecords.filter((sr) => sr.student_id === stu.id)
      )
    );
  });

  // ---------------- STUDENT ROUTES ----------------
  app.get('/api/student/profile', requireAuth, requireRole('STUDENT'), (req: LocalAuthedRequest, res) => {
    const db = store.snapshot();
    const userId = req.authUser!.userId;
    const myStu = db.students.find((s) => s.user_id === userId);
    if (!myStu) {
      res.status(404).json({ error: 'Student profile not found.' });
      return;
    }

    const subjects = db.subjects.filter((s) => s.teacher_user_id === myStu.teacher_user_id).sort((a, b) => a.id - b.id);
    const classPeers = db.students.filter((s) => s.teacher_user_id === myStu.teacher_user_id);

    const peerScores = classPeers
      .map((peer) => {
        const pMarks = db.marks.filter((m) => m.student_id === peer.id);
        let obt = 0;
        let max = 0;
        for (const m of pMarks) {
          obt += Number(m.marks_obtained);
          max += Number(m.max_marks);
        }
        return { id: peer.id, pct: max > 0 ? (obt / max) * 100 : 0 };
      })
      .sort((a, b) => b.pct - a.pct || a.id - b.id);

    const classRank = Math.max(1, peerScores.findIndex((p) => p.id === myStu.id) + 1);
    const myMarks = db.marks.filter((m) => m.student_id === myStu.id);
    const examNames = collectOrderedExamNames(myMarks);
    const summary = buildStudentSummary(
      { ...myStu, username: req.authUser!.username },
      subjects,
      myMarks,
      db.attendance.filter((a) => a.student_id === myStu.id),
      examNames,
      false,
      null
    );

    const remarks = db.remarks
      .filter((r) => r.student_id === myStu.id)
      .sort((a, b) => b.id - a.id)
      .map((r) => ({
        id: r.id,
        message: r.message,
        authorName: r.author_name,
        createdAt: r.created_at,
      }));

    res.json({
      ...summary,
      examNames,
      classRank,
      totalStudents: classPeers.length,
      remarks,
    });
  });

  app.get('/api/student/semesters', requireAuth, requireRole('STUDENT'), (req: LocalAuthedRequest, res) => {
    const db = store.snapshot();
    const myStu = db.students.find((s) => s.user_id === req.authUser!.userId);
    if (!myStu) {
      res.status(404).json({ error: 'Student profile not found.' });
      return;
    }
    res.json(
      formatSemesterTranscript(
        myStu,
        db.semesterRecords.filter((sr) => sr.student_id === myStu.id)
      )
    );
  });

  app.put('/api/student/photo', requireAuth, requireRole('STUDENT'), (req: LocalAuthedRequest, res) => {
    const photoUrl = String(req.body?.photoUrl || '').trim();
    if (photoUrl !== '' && !isValidImageDataUrl(photoUrl)) {
      res.status(400).json({ error: 'Please upload a valid PNG, JPG, or WEBP image under 1.5 MB.' });
      return;
    }
    const db = store.snapshot();
    const myStu = db.students.find((s) => s.user_id === req.authUser!.userId);
    if (!myStu) {
      res.status(404).json({ error: 'Student profile not found.' });
      return;
    }
    myStu.photo_url = photoUrl || null;
    store.commit();
    res.json({
      photoUrl: myStu.photo_url,
      message: photoUrl ? 'Profile photo updated.' : 'Profile photo removed.',
    });
  });

  app.put('/api/student/password', requireAuth, requireRole('STUDENT'), (req: LocalAuthedRequest, res) => {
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
    const db = store.snapshot();
    const user = db.users.find((u) => u.id === req.authUser!.userId);
    const stu = db.students.find((s) => s.user_id === req.authUser!.userId);
    if (!user || !stu) {
      res.status(404).json({ error: 'Student account not found.' });
      return;
    }
    if (!bcrypt.compareSync(currentPassword, user.passwordHash)) {
      res.status(400).json({ error: 'Current password is incorrect.' });
      return;
    }
    user.passwordHash = bcrypt.hashSync(newPassword, 10);
    stu.password_enc = encryptWithKey(newPassword, store.getEncryptionKey());
    store.commit();
    res.json({ message: 'Password updated successfully.' });
  });
}
