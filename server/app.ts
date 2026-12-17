import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import crypto from 'crypto';
import type { SupabaseClient } from '@supabase/supabase-js';
import {
  SupabaseConfigError,
  createSupabaseAdmin,
  createSupabaseAnon,
  createSupabaseRlsClient,
  getMissingSupabaseVars,
  mapSupabaseError,
} from './supabase.ts';
import { registerLocalRoutes } from './localStore.ts';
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

export type { UserRole };

function getEncryptionKey(): Buffer | null {
  const seed = process.env.SESSION_SECRET?.trim() || process.env.SUPABASE_SERVICE_ROLE_KEY?.trim() || '';
  if (!seed) return null;
  return crypto.createHash('sha256').update(seed).digest();
}

function encryptForTeacher(plain: string): string | null {
  return encryptWithKey(plain, getEncryptionKey());
}

function usernameToAuthEmail(username: string): string {
  const clean = username.trim().toLowerCase().replace(/[^a-z0-9._-]/g, '');
  const hash = crypto.createHash('sha256').update(username.trim().toLowerCase()).digest('hex').slice(0, 8);
  return `${clean || 'user'}.${hash}@edutrack.local`;
}

interface AuthContext {
  userId: string;
  username: string;
  authEmail: string;
  role: UserRole;
  fullName: string | null;
  accessToken: string;
  rlsClient: SupabaseClient;
}

interface AuthedRequest extends Request {
  auth?: AuthContext;
}

const wrap =
  (fn: (req: AuthedRequest, res: Response, next: NextFunction) => Promise<void> | void) =>
  (req: AuthedRequest, res: Response, next: NextFunction) => {
    Promise.resolve(fn(req, res, next)).catch(next);
  };

const requireAuth = wrap(async (req: AuthedRequest, res: Response, next: NextFunction) => {
  const header = req.headers.authorization || '';
  if (!header.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Authentication required. Please log in.' });
    return;
  }
  const token = header.slice(7).trim();
  if (!token) {
    res.status(401).json({ error: 'Authentication required. Please log in.' });
    return;
  }

  const rlsClient = createSupabaseRlsClient(token);
  const { data: userData, error: userErr } = await rlsClient.auth.getUser(token);
  if (userErr || !userData.user) {
    res.status(401).json({ error: 'Session expired or invalid. Please log in again.' });
    return;
  }

  const { data: profile, error: profErr } = await rlsClient
    .from('user_profiles')
    .select('id, username, auth_email, role, full_name')
    .eq('id', userData.user.id)
    .maybeSingle();

  if (profErr) {
    const mapped = mapSupabaseError(profErr, 'Failed to verify user profile.');
    res.status(mapped.status).json({ error: mapped.message });
    return;
  }
  if (!profile) {
    res.status(401).json({ error: 'Account profile not found or inactive.' });
    return;
  }

  req.auth = {
    userId: profile.id,
    username: profile.username,
    authEmail: profile.auth_email,
    role: profile.role as UserRole,
    fullName: profile.full_name,
    accessToken: token,
    rlsClient,
  };
  next();
});

function requireRole(...allowedRoles: UserRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    if (!req.auth || !allowedRoles.includes(req.auth.role)) {
      res.status(403).json({
        error: `Access Denied: This resource is restricted to ${allowedRoles.join(' / ').toLowerCase()} accounts.`,
      });
      return;
    }
    next();
  };
}

async function buildStudentSemesterTranscript(client: SupabaseClient, studentId: number) {
  const { data: stu, error: stuErr } = await client
    .from('students')
    .select('id, name, roll_number, class_name, semester')
    .eq('id', studentId)
    .maybeSingle();

  if (stuErr) {
    const mapped = mapSupabaseError(stuErr, 'Failed to fetch student details.');
    throw Object.assign(new Error(mapped.message), { status: mapped.status });
  }
  if (!stu) return null;

  const { data: rows, error: rowsErr } = await client
    .from('semester_records')
    .select('id, semester, subject_code, subject_name, credits, marks')
    .eq('student_id', studentId)
    .order('semester', { ascending: true })
    .order('subject_code', { ascending: true });

  if (rowsErr) {
    const mapped = mapSupabaseError(rowsErr, 'Failed to fetch semester records.');
    throw Object.assign(new Error(mapped.message), { status: mapped.status });
  }

  return formatSemesterTranscript(stu, (rows || []) as DbSemesterRecord[]);
}

async function createAuthAccountAndProfile(params: {
  username: string;
  password: string;
  role: UserRole;
  fullName?: string;
}): Promise<{ userId: string; authEmail: string }> {
  const admin = createSupabaseAdmin();
  const cleanUsername = params.username.trim();
  const cleanLower = cleanUsername.toLowerCase();

  const { data: existingProfile, error: checkErr } = await admin
    .from('user_profiles')
    .select('id')
    .eq('username_lower', cleanLower)
    .maybeSingle();

  if (checkErr) {
    const mapped = mapSupabaseError(checkErr, 'Failed to check existing username.');
    throw Object.assign(new Error(mapped.message), { status: mapped.status });
  }
  if (existingProfile) {
    throw Object.assign(new Error(`Username '${cleanUsername}' is already in use.`), { status: 400 });
  }

  const authEmail = usernameToAuthEmail(cleanUsername);
  const { data: created, error: authErr } = await admin.auth.admin.createUser({
    email: authEmail,
    password: params.password,
    email_confirm: true,
    user_metadata: {
      username: cleanUsername,
      role: params.role,
      full_name: params.fullName || cleanUsername,
    },
  });

  if (authErr || !created.user) {
    throw Object.assign(new Error(authErr?.message || 'Unable to create authentication account.'), { status: 400 });
  }

  const userId = created.user.id;
  const { error: profErr } = await admin.from('user_profiles').insert({
    id: userId,
    username: cleanUsername,
    auth_email: authEmail,
    role: params.role,
    full_name: params.fullName?.trim() || null,
  });

  if (profErr) {
    await admin.auth.admin.deleteUser(userId).catch(() => undefined);
    const mapped = mapSupabaseError(profErr, 'Failed to create user profile.');
    throw Object.assign(new Error(mapped.message), { status: mapped.status });
  }

  return { userId, authEmail };
}

async function bootstrapEnvAccountsIfNeeded() {
  const admin = createSupabaseAdmin();

  const envTeacherPass = process.env.TEACHER_INITIAL_PASSWORD?.trim();
  if (envTeacherPass && envTeacherPass.length >= 6) {
    const { count } = await admin
      .from('user_profiles')
      .select('id', { count: 'exact', head: true })
      .eq('role', 'TEACHER');
    if (count === 0) {
      await createAuthAccountAndProfile({
        username: 'teacher',
        password: envTeacherPass,
        role: 'TEACHER',
        fullName: 'Faculty Member',
      }).catch(() => undefined);
    }
  }
}

export function createApp(): express.Express {
  const app = express();
  app.use(express.json({ limit: '3mb' }));

  const hasSupabase = getMissingSupabaseVars().length === 0;
  if (!hasSupabase && !process.env.VERCEL) {
    registerLocalRoutes(app);
    return app;
  }

  // Health & Supabase configuration check (never leaks secrets)
  app.get(
    '/api/health',
    wrap(async (_req, res) => {
      const missingEnvVars = getMissingSupabaseVars();
      if (missingEnvVars.length > 0) {
        res.status(503).json({
          status: 'unconfigured',
          supabaseConfigured: false,
          missingEnvVars,
          error: `Missing Supabase environment variables: ${missingEnvVars.join(', ')}`,
        });
        return;
      }

      const admin = createSupabaseAdmin();
      const { error } = await admin.from('user_profiles').select('id').limit(1);
      if (error) {
        const mapped = mapSupabaseError(error, 'Database connection check failed.');
        res.status(mapped.status).json({
          status: 'error',
          supabaseConfigured: true,
          databaseReachable: false,
          error: mapped.message,
        });
        return;
      }

      res.json({ status: 'ok', supabaseConfigured: true, databaseReachable: true });
    })
  );

  // Auth: bootstrap status
  app.get(
    '/api/auth/bootstrap-status',
    wrap(async (_req, res) => {
      const missingEnvVars = getMissingSupabaseVars();
      if (missingEnvVars.length > 0) {
        res.status(503).json({
          supabaseConfigured: false,
          needsTeacherSetup: false,
          error: `Supabase is not configured. Add ${missingEnvVars.join(', ')} to your environment variables.`,
        });
        return;
      }

      await bootstrapEnvAccountsIfNeeded();
      const admin = createSupabaseAdmin();

      const { count: teacherCount, error: err } = await admin
        .from('user_profiles')
        .select('id', { count: 'exact', head: true })
        .eq('role', 'TEACHER');

      if (err) {
        const mapped = mapSupabaseError(err, 'Unable to check database setup status.');
        res.status(mapped.status).json({
          supabaseConfigured: true,
          needsTeacherSetup: false,
          error: mapped.message,
        });
        return;
      }

      res.json({
        supabaseConfigured: true,
        needsTeacherSetup: (teacherCount || 0) === 0,
      });
    })
  );

  // Auth: create a new teacher account
  app.post(
    '/api/auth/register-teacher',
    wrap(async (req, res) => {
      const username = String(req.body?.username || '').trim();
      const password = String(req.body?.password || '');
      const fullName = String(req.body?.fullName || '').trim();

      if (!username || username.length < 3) {
        res.status(400).json({ error: 'Teacher username must be at least 3 characters.' });
        return;
      }
      if (password.length < 6) {
        res.status(400).json({ error: 'Password must be at least 6 characters.' });
        return;
      }

      const { authEmail } = await createAuthAccountAndProfile({
        username,
        password,
        role: 'TEACHER',
        fullName: fullName || username,
      });

      const anon = createSupabaseAnon();
      const { data: signData, error: signErr } = await anon.auth.signInWithPassword({
        email: authEmail,
        password,
      });
      if (signErr || !signData.session) {
        res.status(500).json({ error: signErr?.message || 'Account created, but sign-in failed.' });
        return;
      }

      res.json({
        token: signData.session.access_token,
        user: { username, role: 'TEACHER' as UserRole, fullName: fullName || username },
      });
    })
  );

  // Auth: login via Supabase Auth
  app.post(
    '/api/auth/login',
    wrap(async (req, res) => {
      const username = String(req.body?.username || '').trim();
      const password = String(req.body?.password || '');
      const expectedRole = String(req.body?.expectedRole || '').trim().toUpperCase();

      if (!username || !password) {
        res.status(400).json({ error: 'Username and password are required.' });
        return;
      }

      const admin = createSupabaseAdmin();
      const { data: profile, error: profErr } = await admin
        .from('user_profiles')
        .select('id, username, auth_email, role, full_name')
        .eq('username_lower', username.toLowerCase())
        .maybeSingle();

      if (profErr) {
        const mapped = mapSupabaseError(profErr, 'Database lookup failed during login.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }
      if (!profile) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }

      const anon = createSupabaseAnon();
      const { data: signData, error: signErr } = await anon.auth.signInWithPassword({
        email: profile.auth_email,
        password,
      });

      if (signErr || !signData.session) {
        res.status(401).json({ error: 'Invalid username or password.' });
        return;
      }

      if (expectedRole && profile.role !== expectedRole) {
        res.status(403).json({
          error: `Access Denied: This login portal is restricted to ${expectedRole} accounts.`,
        });
        return;
      }

      res.json({
        token: signData.session.access_token,
        user: {
          username: profile.username,
          role: profile.role as UserRole,
          fullName: profile.full_name,
        },
      });
    })
  );

  app.get(
    '/api/auth/me',
    requireAuth,
    wrap((req: AuthedRequest, res: Response) => {
      res.json({
        username: req.auth!.username,
        role: req.auth!.role,
        fullName: req.auth!.fullName,
      });
    })
  );

  // ---------------- TEACHER ROUTES (RLS-scoped via req.auth.rlsClient) ----------------
  async function loadTeacherStudents(client: SupabaseClient, teacherId: string): Promise<DbStudent[]> {
    const { data: stuRows, error: sErr } = await client
      .from('students')
      .select('id, user_id, teacher_user_id, name, roll_number, class_name, semester, photo_url, password_enc')
      .eq('teacher_user_id', teacherId)
      .order('roll_number', { ascending: true });

    if (sErr) {
      const mapped = mapSupabaseError(sErr, 'Failed to fetch students.');
      throw Object.assign(new Error(mapped.message), { status: mapped.status });
    }
    const list = (stuRows || []) as DbStudent[];
    if (list.length === 0) return [];

    const userIds = list.map((s) => s.user_id);
    const { data: profiles } = await client
      .from('user_profiles')
      .select('id, username')
      .in('id', userIds);

    const usernameMap = new Map(((profiles || []) as { id: string; username: string }[]).map((p) => [p.id, p.username]));
    return list.map((s) => ({ ...s, username: usernameMap.get(s.user_id) || '' }));
  }

  app.get(
    '/api/teacher/dashboard',
    requireAuth,
    requireRole('TEACHER'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const teacherId = req.auth!.userId;
      const client = req.auth!.rlsClient;

      const [stuRows, { data: subjRows, error: subErr }] = await Promise.all([
        loadTeacherStudents(client, teacherId),
        client
          .from('subjects')
          .select('id, teacher_user_id, code, name, credits')
          .eq('teacher_user_id', teacherId)
          .order('id', { ascending: true }),
      ]);

      if (subErr) {
        const mapped = mapSupabaseError(subErr, 'Failed to fetch subjects.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      const subjects = (subjRows || []) as DbSubject[];
      const studentIds = stuRows.map((s) => s.id);

      let allMarks: DbMark[] = [];
      let allAttendance: DbAttendance[] = [];

      if (studentIds.length > 0) {
        const [{ data: mData, error: mErr }, { data: aData, error: aErr }] = await Promise.all([
          client.from('marks').select('id, student_id, subject_id, exam_type, marks_obtained, max_marks').in('student_id', studentIds).order('id', { ascending: true }),
          client.from('attendance').select('student_id, subject_id, percentage').in('student_id', studentIds),
        ]);
        if (mErr || aErr) {
          const mapped = mapSupabaseError(mErr || aErr, 'Failed to load marks/attendance.');
          res.status(mapped.status).json({ error: mapped.message });
          return;
        }
        allMarks = (mData || []) as DbMark[];
        allAttendance = (aData || []) as DbAttendance[];
      }

      const examNames = collectOrderedExamNames(allMarks);
      const encKey = getEncryptionKey();

      const students = stuRows.map((row) =>
        buildStudentSummary(
          row,
          subjects,
          allMarks.filter((m) => m.student_id === row.id),
          allAttendance.filter((a) => a.student_id === row.id),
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
    })
  );

  app.post(
    '/api/teacher/students',
    requireAuth,
    requireRole('TEACHER'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const teacherId = req.auth!.userId;
      const client = req.auth!.rlsClient;
      const admin = createSupabaseAdmin();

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

      // Check global USN uniqueness before creating Auth user
      const { data: existingUsn } = await admin
        .from('students')
        .select('id')
        .eq('roll_number', rollNumber)
        .maybeSingle();

      if (existingUsn) {
        res.status(400).json({ error: `USN '${rollNumber}' is already registered.` });
        return;
      }

      const { userId } = await createAuthAccountAndProfile({
        username,
        password,
        role: 'STUDENT',
        fullName: name,
      });

      const enc = encryptForTeacher(password);
      const { data: inserted, error: insErr } = await client
        .from('students')
        .insert({
          user_id: userId,
          teacher_user_id: teacherId,
          name,
          roll_number: rollNumber,
          class_name: className,
          semester,
          password_enc: enc,
        })
        .select('id, user_id, teacher_user_id, name, roll_number, class_name, semester, photo_url, password_enc')
        .single();

      if (insErr || !inserted) {
        await admin.auth.admin.deleteUser(userId).catch(() => undefined);
        const mapped = mapSupabaseError(insErr, 'Failed to create student record.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      const { data: subjRows } = await client
        .from('subjects')
        .select('id, teacher_user_id, code, name, credits')
        .eq('teacher_user_id', teacherId)
        .order('id', { ascending: true });

      const summary = buildStudentSummary(
        { ...(inserted as DbStudent), username },
        (subjRows || []) as DbSubject[],
        [],
        [],
        [],
        true,
        getEncryptionKey()
      );
      res.json({ ...summary, visiblePassword: password });
    })
  );

  app.put(
    '/api/teacher/students/:id',
    requireAuth,
    requireRole('TEACHER'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const teacherId = req.auth!.userId;
      const client = req.auth!.rlsClient;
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

      const { data: existing, error: exErr } = await client
        .from('students')
        .select('id, user_id, roll_number')
        .eq('id', id)
        .eq('teacher_user_id', teacherId)
        .maybeSingle();

      if (exErr) {
        const mapped = mapSupabaseError(exErr, 'Unable to verify student.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }
      if (!existing) {
        res.status(404).json({ error: 'Student not found in your class.' });
        return;
      }

      const { data: updated, error: upErr } = await client
        .from('students')
        .update({
          name,
          roll_number: rollNumber,
          class_name: className,
          semester,
          updated_at: new Date().toISOString(),
        })
        .eq('id', id)
        .eq('teacher_user_id', teacherId)
        .select('id, user_id, teacher_user_id, name, roll_number, class_name, semester, photo_url, password_enc')
        .single();

      if (upErr || !updated) {
        const mapped = mapSupabaseError(upErr, 'Failed to update student record.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      res.json({
        id: updated.id,
        name: updated.name,
        rollNumber: updated.roll_number,
        className: updated.class_name,
        semester: updated.semester ?? null,
      });
    })
  );

  app.put(
    '/api/teacher/students/:id/password',
    requireAuth,
    requireRole('TEACHER'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const teacherId = req.auth!.userId;
      const client = req.auth!.rlsClient;
      const id = Number(req.params.id);
      const newPassword = String(req.body?.newPassword || '');

      if (newPassword.length < 6) {
        res.status(400).json({ error: 'New password must be at least 6 characters.' });
        return;
      }

      const { data: stu, error: stuErr } = await client
        .from('students')
        .select('id, user_id')
        .eq('id', id)
        .eq('teacher_user_id', teacherId)
        .maybeSingle();

      if (stuErr || !stu) {
        res.status(404).json({ error: 'Student not found in your class.' });
        return;
      }

      const admin = createSupabaseAdmin();
      const { error: authErr } = await admin.auth.admin.updateUserById(stu.user_id, {
        password: newPassword,
      });
      if (authErr) {
        res.status(500).json({ error: authErr.message || 'Unable to update student password.' });
        return;
      }

      const enc = encryptForTeacher(newPassword);
      const { error: upErr } = await client
        .from('students')
        .update({ password_enc: enc, updated_at: new Date().toISOString() })
        .eq('id', id)
        .eq('teacher_user_id', teacherId);

      if (upErr) {
        const mapped = mapSupabaseError(upErr, 'Password updated, but vault sync failed.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      res.json({ message: 'Student password updated successfully.' });
    })
  );

  app.delete(
    '/api/teacher/students/:id',
    requireAuth,
    requireRole('TEACHER'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const teacherId = req.auth!.userId;
      const client = req.auth!.rlsClient;
      const id = Number(req.params.id);

      const { data: stu, error: stuErr } = await client
        .from('students')
        .select('id, user_id')
        .eq('id', id)
        .eq('teacher_user_id', teacherId)
        .maybeSingle();

      if (stuErr || !stu) {
        res.status(404).json({ error: 'Student not found in your class.' });
        return;
      }

      const admin = createSupabaseAdmin();
      const { error: delAuthErr } = await admin.auth.admin.deleteUser(stu.user_id);
      if (delAuthErr) {
        res.status(500).json({ error: delAuthErr.message || 'Unable to delete student account.' });
        return;
      }

      res.json({ message: 'Student account deleted.' });
    })
  );

  app.post(
    '/api/teacher/subjects',
    requireAuth,
    requireRole('TEACHER'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const teacherId = req.auth!.userId;
      const client = req.auth!.rlsClient;
      const code = String(req.body?.code || '').trim().toUpperCase();
      const name = String(req.body?.name || '').trim();
      const credits = req.body?.credits !== undefined ? Number(req.body.credits) : 4;

      if (!code || !name) {
        res.status(400).json({ error: 'Subject code and name are required.' });
        return;
      }
      if (Number.isNaN(credits) || credits <= 0 || credits > 20) {
        res.status(400).json({ error: 'Credits must be between 0.5 and 20.' });
        return;
      }

      const { data: inserted, error } = await client
        .from('subjects')
        .insert({ teacher_user_id: teacherId, code, name, credits })
        .select('id, code, name, credits')
        .single();

      if (error || !inserted) {
        const mapped = mapSupabaseError(error, 'Unable to add subject.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      res.json({
        id: inserted.id,
        code: inserted.code,
        name: inserted.name,
        credits: Number(inserted.credits),
      });
    })
  );

  app.delete(
    '/api/teacher/subjects/:id',
    requireAuth,
    requireRole('TEACHER'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const teacherId = req.auth!.userId;
      const client = req.auth!.rlsClient;
      const id = Number(req.params.id);

      const { data: deleted, error } = await client
        .from('subjects')
        .delete()
        .eq('id', id)
        .eq('teacher_user_id', teacherId)
        .select('id')
        .maybeSingle();

      if (error) {
        const mapped = mapSupabaseError(error, 'Unable to delete subject.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }
      if (!deleted) {
        res.status(404).json({ error: 'Subject not found.' });
        return;
      }

      res.json({ message: 'Subject deleted.' });
    })
  );

  async function syncSubjectMarksToSemesterAndComputeSgpa(
    client: SupabaseClient,
    teacherId: string,
    stu: { id: number; semester: number | null },
    subj: { id: number; code: string; name: string; credits: number }
  ): Promise<number> {
    const [{ data: stuMarks }, { data: teacherSubjects }] = await Promise.all([
      client
        .from('marks')
        .select('student_id, subject_id, exam_type, marks_obtained, max_marks')
        .eq('student_id', stu.id),
      client
        .from('subjects')
        .select('id, teacher_user_id, code, name, credits')
        .eq('teacher_user_id', teacherId),
    ]);

    const marksList = (stuMarks || []) as DbMark[];
    const subjList = (teacherSubjects || []) as DbSubject[];

    if (stu.semester && Number.isInteger(stu.semester) && stu.semester >= 1 && stu.semester <= 12) {
      let subjObt = 0;
      let subjMax = 0;
      for (const m of marksList) {
        if (m.subject_id === subj.id) {
          subjObt += Number(m.marks_obtained);
          subjMax += Number(m.max_marks);
        }
      }
      if (subjMax > 0) {
        const avgPct = round2(Math.min(100, Math.max(0, (subjObt / subjMax) * 100)));
        await client.from('semester_records').upsert(
          {
            student_id: stu.id,
            semester: stu.semester,
            subject_code: subj.code.trim().toUpperCase(),
            subject_name: subj.name,
            credits: Number(subj.credits) || 4,
            marks: avgPct,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'student_id,semester,subject_code' }
        );
      } else {
        await client
          .from('semester_records')
          .delete()
          .eq('student_id', stu.id)
          .eq('semester', stu.semester)
          .eq('subject_code', subj.code.trim().toUpperCase());
      }
    }

    const summary = buildStudentSummary(
      {
        id: stu.id,
        user_id: '',
        teacher_user_id: teacherId,
        name: '',
        roll_number: '',
        class_name: '',
        semester: stu.semester,
        photo_url: null,
        password_enc: null,
      },
      subjList,
      marksList,
      [],
      collectOrderedExamNames(marksList),
      false,
      null
    );
    return summary.sgpa;
  }

  app.post(
    '/api/teacher/marks',
    requireAuth,
    requireRole('TEACHER'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const teacherId = req.auth!.userId;
      const client = req.auth!.rlsClient;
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

      const [{ data: stu }, { data: subj }] = await Promise.all([
        client.from('students').select('id, semester').eq('id', studentId).eq('teacher_user_id', teacherId).maybeSingle(),
        client.from('subjects').select('id, code, name, credits').eq('id', subjectId).eq('teacher_user_id', teacherId).maybeSingle(),
      ]);

      if (!stu) {
        res.status(404).json({ error: 'Student not found in your class.' });
        return;
      }
      if (!subj) {
        res.status(404).json({ error: 'Subject not found in your curriculum.' });
        return;
      }

      const { error } = await client.from('marks').upsert(
        {
          student_id: studentId,
          subject_id: subjectId,
          exam_type: examType,
          marks_obtained: marksObtained,
          max_marks: maxMarks,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'student_id,subject_id,exam_type' }
      );

      if (error) {
        const mapped = mapSupabaseError(error, 'Failed to save marks to database.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      const sgpa = await syncSubjectMarksToSemesterAndComputeSgpa(
        client,
        teacherId,
        { id: stu.id, semester: stu.semester ?? null },
        { id: subj.id, code: subj.code, name: subj.name, credits: Number(subj.credits) }
      );

      res.json({ message: 'Marks saved successfully.', sgpa });
    })
  );

  app.delete(
    '/api/teacher/marks',
    requireAuth,
    requireRole('TEACHER'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const teacherId = req.auth!.userId;
      const client = req.auth!.rlsClient;
      const studentId = Number(req.body?.studentId);
      const subjectId = Number(req.body?.subjectId);
      const examType = String(req.body?.examType || '').trim();

      if (!studentId || !subjectId || !examType) {
        res.status(400).json({ error: 'Student, subject, and test name are required.' });
        return;
      }

      const [{ data: stu }, { data: subj }] = await Promise.all([
        client.from('students').select('id, semester').eq('id', studentId).eq('teacher_user_id', teacherId).maybeSingle(),
        client.from('subjects').select('id, code, name, credits').eq('id', subjectId).eq('teacher_user_id', teacherId).maybeSingle(),
      ]);

      if (!stu) {
        res.status(404).json({ error: 'Student not found in your class.' });
        return;
      }

      const { error } = await client
        .from('marks')
        .delete()
        .eq('student_id', studentId)
        .eq('subject_id', subjectId)
        .eq('exam_type', examType);

      if (error) {
        const mapped = mapSupabaseError(error, 'Failed to remove mark.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      const sgpa = subj
        ? await syncSubjectMarksToSemesterAndComputeSgpa(
            client,
            teacherId,
            { id: stu.id, semester: stu.semester ?? null },
            { id: subj.id, code: subj.code, name: subj.name, credits: Number(subj.credits) }
          )
        : 0;

      res.json({ message: 'Mark removed.', sgpa });
    })
  );

  app.post(
    '/api/teacher/attendance',
    requireAuth,
    requireRole('TEACHER'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const teacherId = req.auth!.userId;
      const client = req.auth!.rlsClient;
      const studentId = Number(req.body?.studentId);
      const subjectId = Number(req.body?.subjectId);
      const percentage = Number(req.body?.percentage);

      if (Number.isNaN(percentage) || percentage < 0 || percentage > 100) {
        res.status(400).json({ error: 'Attendance percentage must be between 0 and 100.' });
        return;
      }

      const [{ data: stu }, { data: subj }] = await Promise.all([
        client.from('students').select('id').eq('id', studentId).eq('teacher_user_id', teacherId).maybeSingle(),
        client.from('subjects').select('id').eq('id', subjectId).eq('teacher_user_id', teacherId).maybeSingle(),
      ]);

      if (!stu) {
        res.status(404).json({ error: 'Student not found in your class.' });
        return;
      }
      if (!subj) {
        res.status(404).json({ error: 'Subject not found in your curriculum.' });
        return;
      }

      const { error } = await client.from('attendance').upsert(
        {
          student_id: studentId,
          subject_id: subjectId,
          percentage,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'student_id,subject_id' }
      );

      if (error) {
        const mapped = mapSupabaseError(error, 'Failed to update attendance.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      res.json({ message: 'Attendance updated successfully.' });
    })
  );

  app.get(
    '/api/teacher/students/:studentId/remarks',
    requireAuth,
    requireRole('TEACHER'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const teacherId = req.auth!.userId;
      const client = req.auth!.rlsClient;
      const studentId = Number(req.params.studentId);

      const { data: stu } = await client
        .from('students')
        .select('id')
        .eq('id', studentId)
        .eq('teacher_user_id', teacherId)
        .maybeSingle();

      if (!stu) {
        res.status(404).json({ error: 'Student not found in your class.' });
        return;
      }

      const { data: list, error } = await client
        .from('remarks')
        .select('id, student_id, message, author_name, created_at')
        .eq('student_id', studentId)
        .order('id', { ascending: false });

      if (error) {
        const mapped = mapSupabaseError(error, 'Failed to fetch remarks.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      res.json(
        (list || []).map((r) => ({
          id: r.id,
          studentId: r.student_id,
          message: r.message,
          authorName: r.author_name,
          createdAt: r.created_at,
        }))
      );
    })
  );

  app.post(
    '/api/teacher/remarks',
    requireAuth,
    requireRole('TEACHER'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const teacherId = req.auth!.userId;
      const client = req.auth!.rlsClient;
      const studentId = Number(req.body?.studentId);
      const message = String(req.body?.message || '').trim();

      if (!message) {
        res.status(400).json({ error: 'Remark text cannot be empty.' });
        return;
      }

      const { data: stu } = await client
        .from('students')
        .select('id')
        .eq('id', studentId)
        .eq('teacher_user_id', teacherId)
        .maybeSingle();

      if (!stu) {
        res.status(404).json({ error: 'Student not found in your class.' });
        return;
      }

      const { data: inserted, error } = await client
        .from('remarks')
        .insert({
          student_id: studentId,
          message,
          author_name: req.auth!.username,
        })
        .select('id, student_id, message, author_name, created_at')
        .single();

      if (error || !inserted) {
        const mapped = mapSupabaseError(error, 'Unable to post remark.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      res.json({
        id: inserted.id,
        studentId: inserted.student_id,
        message: inserted.message,
        authorName: inserted.author_name,
        createdAt: inserted.created_at,
      });
    })
  );

  app.delete(
    '/api/teacher/remarks/:id',
    requireAuth,
    requireRole('TEACHER'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const client = req.auth!.rlsClient;
      const id = Number(req.params.id);

      const { data: deleted, error } = await client
        .from('remarks')
        .delete()
        .eq('id', id)
        .select('id')
        .maybeSingle();

      if (error) {
        const mapped = mapSupabaseError(error, 'Unable to delete remark.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }
      if (!deleted) {
        res.status(404).json({ error: 'Remark not found.' });
        return;
      }

      res.json({ message: 'Remark deleted.' });
    })
  );

  app.get(
    '/api/teacher/students/:studentId/semesters',
    requireAuth,
    requireRole('TEACHER'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const teacherId = req.auth!.userId;
      const client = req.auth!.rlsClient;
      const studentId = Number(req.params.studentId);

      const { data: stu } = await client
        .from('students')
        .select('id')
        .eq('id', studentId)
        .eq('teacher_user_id', teacherId)
        .maybeSingle();

      if (!stu) {
        res.status(404).json({ error: 'Student not found in your class.' });
        return;
      }

      const transcript = await buildStudentSemesterTranscript(client, studentId);
      res.json(transcript);
    })
  );

  app.post(
    '/api/teacher/semester-records',
    requireAuth,
    requireRole('TEACHER'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const teacherId = req.auth!.userId;
      const client = req.auth!.rlsClient;
      const studentId = Number(req.body?.studentId);
      const semester = Number(req.body?.semester);
      const subjectCode = String(req.body?.subjectCode || '').trim().toUpperCase();
      const subjectName = String(req.body?.subjectName || '').trim();
      const credits = Number(req.body?.credits);
      const marks = Number(req.body?.marks);

      const { data: stu } = await client
        .from('students')
        .select('id')
        .eq('id', studentId)
        .eq('teacher_user_id', teacherId)
        .maybeSingle();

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

      const { error } = await client.from('semester_records').upsert(
        {
          student_id: studentId,
          semester,
          subject_code: subjectCode,
          subject_name: subjectName,
          credits,
          marks,
          updated_at: new Date().toISOString(),
        },
        { onConflict: 'student_id,semester,subject_code' }
      );

      if (error) {
        const mapped = mapSupabaseError(error, 'Failed to save semester subject.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      res.json(await buildStudentSemesterTranscript(client, studentId));
    })
  );

  app.delete(
    '/api/teacher/semester-records/:id',
    requireAuth,
    requireRole('TEACHER'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const client = req.auth!.rlsClient;
      const id = Number(req.params.id);

      const { data: deleted, error } = await client
        .from('semester_records')
        .delete()
        .eq('id', id)
        .select('student_id')
        .maybeSingle();

      if (error) {
        const mapped = mapSupabaseError(error, 'Failed to delete semester record.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }
      if (!deleted) {
        res.status(404).json({ error: 'Semester record not found.' });
        return;
      }

      res.json(await buildStudentSemesterTranscript(client, deleted.student_id));
    })
  );

  // ---------------- STUDENT ROUTES (Strictly scoped to own records via RLS) ----------------
  app.get(
    '/api/student/profile',
    requireAuth,
    requireRole('STUDENT'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const client = req.auth!.rlsClient;
      const userId = req.auth!.userId;

      const { data: myStu, error: stuErr } = await client
        .from('students')
        .select('id, user_id, teacher_user_id, name, roll_number, class_name, semester, photo_url, password_enc')
        .eq('user_id', userId)
        .maybeSingle();

      if (stuErr) {
        const mapped = mapSupabaseError(stuErr, 'Failed to fetch student profile.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }
      if (!myStu) {
        res.status(404).json({ error: 'Student profile not found.' });
        return;
      }

      const [
        { data: subjects, error: subErr },
        { data: marks, error: mErr },
        { data: attendances, error: aErr },
        { data: remarks, error: rErr },
        { data: rankRows },
      ] = await Promise.all([
        client
          .from('subjects')
          .select('id, teacher_user_id, code, name, credits')
          .eq('teacher_user_id', myStu.teacher_user_id)
          .order('id', { ascending: true }),
        client.from('marks').select('id, student_id, subject_id, exam_type, marks_obtained, max_marks').eq('student_id', myStu.id).order('id', { ascending: true }),
        client.from('attendance').select('student_id, subject_id, percentage').eq('student_id', myStu.id),
        client.from('remarks').select('id, message, author_name, created_at').eq('student_id', myStu.id).order('id', { ascending: false }),
        client.rpc('get_my_class_rank'),
      ]);

      const err = subErr || mErr || aErr || rErr;
      if (err) {
        const mapped = mapSupabaseError(err, 'Failed to load academic records.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      const typedMarks = (marks || []) as DbMark[];
      const examNames = collectOrderedExamNames(typedMarks);

      const summary = buildStudentSummary(
        { ...(myStu as DbStudent), username: req.auth!.username },
        (subjects || []) as DbSubject[],
        typedMarks,
        (attendances || []) as DbAttendance[],
        examNames,
        false,
        null
      );

      const rankRow = Array.isArray(rankRows) && rankRows.length > 0 ? rankRows[0] : null;
      const classRank = rankRow?.class_rank ? Number(rankRow.class_rank) : 1;
      const totalStudents = rankRow?.total_students ? Number(rankRow.total_students) : 1;

      res.json({
        ...summary,
        examNames,
        classRank,
        totalStudents,
        remarks: (remarks || []).map((r) => ({
          id: r.id,
          message: r.message,
          authorName: r.author_name,
          createdAt: r.created_at,
        })),
      });
    })
  );

  app.get(
    '/api/student/semesters',
    requireAuth,
    requireRole('STUDENT'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const client = req.auth!.rlsClient;
      const { data: myStu, error } = await client
        .from('students')
        .select('id')
        .eq('user_id', req.auth!.userId)
        .maybeSingle();

      if (error) {
        const mapped = mapSupabaseError(error, 'Failed to fetch student record.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }
      if (!myStu) {
        res.status(404).json({ error: 'Student profile not found.' });
        return;
      }

      res.json(await buildStudentSemesterTranscript(client, myStu.id));
    })
  );

  app.put(
    '/api/student/photo',
    requireAuth,
    requireRole('STUDENT'),
    wrap(async (req: AuthedRequest, res: Response) => {
      const client = req.auth!.rlsClient;
      const photoUrl = String(req.body?.photoUrl || '').trim();
      if (photoUrl !== '' && !isValidImageDataUrl(photoUrl)) {
        res.status(400).json({ error: 'Please upload a valid PNG, JPG, or WEBP image under 1.5 MB.' });
        return;
      }

      const { data: updated, error } = await client
        .from('students')
        .update({ photo_url: photoUrl || null, updated_at: new Date().toISOString() })
        .eq('user_id', req.auth!.userId)
        .select('photo_url')
        .maybeSingle();

      if (error) {
        const mapped = mapSupabaseError(error, 'Unable to update profile photo.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }
      if (!updated) {
        res.status(404).json({ error: 'Student profile not found.' });
        return;
      }

      res.json({
        photoUrl: updated.photo_url || null,
        message: photoUrl ? 'Profile photo updated.' : 'Profile photo removed.',
      });
    })
  );

  app.put(
    '/api/student/password',
    requireAuth,
    requireRole('STUDENT'),
    wrap(async (req: AuthedRequest, res: Response) => {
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

      const anon = createSupabaseAnon();
      const { error: checkErr } = await anon.auth.signInWithPassword({
        email: req.auth!.authEmail,
        password: currentPassword,
      });
      if (checkErr) {
        res.status(400).json({ error: 'Current password is incorrect.' });
        return;
      }

      const admin = createSupabaseAdmin();
      const { error: upAuthErr } = await admin.auth.admin.updateUserById(req.auth!.userId, {
        password: newPassword,
      });
      if (upAuthErr) {
        res.status(500).json({ error: upAuthErr.message || 'Unable to update password.' });
        return;
      }

      const enc = encryptForTeacher(newPassword);
      const { error: upVaultErr } = await req.auth!.rlsClient
        .from('students')
        .update({ password_enc: enc, updated_at: new Date().toISOString() })
        .eq('user_id', req.auth!.userId);

      if (upVaultErr) {
        const mapped = mapSupabaseError(upVaultErr, 'Password updated, but failed to sync profile.');
        res.status(mapped.status).json({ error: mapped.message });
        return;
      }

      res.json({ message: 'Password updated successfully.' });
    })
  );

  // Centralized error handler
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    if (err instanceof SupabaseConfigError) {
      res.status(503).json({ error: err.message });
      return;
    }
    const status = typeof err === 'object' && err !== null && 'status' in err ? Number((err as { status: number }).status) : 500;
    const message = err instanceof Error ? err.message : 'Unexpected server error.';
    res.status(status >= 400 && status < 600 ? status : 500).json({ error: message });
  });

  return app;
}
