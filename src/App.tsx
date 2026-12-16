import { useEffect, useState } from 'react';
import { SessionState, UserRole } from './types';
import { LandingPage } from './components/LandingPage';
import { LoginPage } from './components/LoginPage';
import { AdminDashboard } from './components/AdminDashboard';
import { TeacherDashboard } from './components/TeacherDashboard';
import { StudentDashboard } from './components/StudentDashboard';
import { AccessDenied } from './components/AccessDenied';

type AdminTab = 'overview' | 'teachers' | 'students';
type TeacherTab = 'overview' | 'students' | 'marks' | 'semesters' | 'attendance' | 'subjects' | 'remarks';

type AppRoute =
  | { view: 'landing' }
  | { view: 'login'; role: UserRole }
  | { view: 'admin'; tab: AdminTab }
  | { view: 'teacher'; tab: TeacherTab }
  | { view: 'student' }
  | { view: 'denied' };

function parseHashRoute(): AppRoute {
  const hash = window.location.hash.replace(/^#/, '') || '/';
  if (hash === '/login/admin') return { view: 'login', role: 'ADMIN' };
  if (hash === '/login/teacher') return { view: 'login', role: 'TEACHER' };
  if (hash === '/login/student') return { view: 'login', role: 'STUDENT' };
  if (hash.startsWith('/admin')) {
    const seg = hash.split('/')[2] as AdminTab | undefined;
    const validTabs: AdminTab[] = ['overview', 'teachers', 'students'];
    return { view: 'admin', tab: seg && validTabs.includes(seg) ? seg : 'overview' };
  }
  if (hash.startsWith('/teacher')) {
    const seg = hash.split('/')[2] as TeacherTab | undefined;
    const validTabs: TeacherTab[] = ['overview', 'students', 'marks', 'semesters', 'attendance', 'subjects', 'remarks'];
    return { view: 'teacher', tab: seg && validTabs.includes(seg) ? seg : 'overview' };
  }
  if (hash.startsWith('/student')) return { view: 'student' };
  if (hash === '/access-denied') return { view: 'denied' };
  return { view: 'landing' };
}

export default function App() {
  // Authentication token & user are kept strictly in React memory (never localStorage)
  const [session, setSession] = useState<SessionState | null>(null);
  const [route, setRoute] = useState<AppRoute>(() => parseHashRoute());

  function navigate(next: AppRoute) {
    setRoute(next);
    if (next.view === 'landing') window.location.hash = '#/';
    else if (next.view === 'login') window.location.hash = `#/login/${next.role.toLowerCase()}`;
    else if (next.view === 'admin') window.location.hash = `#/admin/${next.tab}`;
    else if (next.view === 'teacher') window.location.hash = `#/teacher/${next.tab}`;
    else if (next.view === 'student') window.location.hash = '#/student/dashboard';
    else if (next.view === 'denied') window.location.hash = '#/access-denied';
  }

  useEffect(() => {
    const onHashChange = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHashChange);
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  function handleLogout() {
    setSession(null);
    navigate({ view: 'landing' });
  }

  function routeForRole(role: UserRole): AppRoute {
    if (role === 'ADMIN') return { view: 'admin', tab: 'overview' };
    if (role === 'TEACHER') return { view: 'teacher', tab: 'overview' };
    return { view: 'student' };
  }

  function handleLoginSuccess(newSession: SessionState) {
    setSession(newSession);
    navigate(routeForRole(newSession.user.role));
  }

  // Enforce role-based route protection
  if (route.view === 'denied') {
    return (
      <AccessDenied
        role={session?.user.role || null}
        onLogout={handleLogout}
        onReturnDashboard={() => {
          if (!session) navigate({ view: 'landing' });
          else navigate(routeForRole(session.user.role));
        }}
      />
    );
  }

  if (route.view === 'admin') {
    if (!session) {
      return (
        <LoginPage
          role="ADMIN"
          onBack={() => navigate({ view: 'landing' })}
          onSwitchRole={(r) => navigate({ view: 'login', role: r })}
          onLoginSuccess={handleLoginSuccess}
        />
      );
    }
    if (session.user.role !== 'ADMIN') {
      return (
        <AccessDenied
          role={session.user.role}
          onLogout={handleLogout}
          onReturnDashboard={() => navigate(routeForRole(session.user.role))}
        />
      );
    }
    return (
      <AdminDashboard
        session={session}
        activeTab={route.tab}
        onChangeTab={(tab) => navigate({ view: 'admin', tab })}
        onLogout={handleLogout}
        onForbidden={() => navigate({ view: 'denied' })}
      />
    );
  }

  if (route.view === 'teacher') {
    if (!session) {
      return (
        <LoginPage
          role="TEACHER"
          onBack={() => navigate({ view: 'landing' })}
          onSwitchRole={(r) => navigate({ view: 'login', role: r })}
          onLoginSuccess={handleLoginSuccess}
        />
      );
    }
    if (session.user.role !== 'TEACHER') {
      return (
        <AccessDenied
          role={session.user.role}
          onLogout={handleLogout}
          onReturnDashboard={() => navigate(routeForRole(session.user.role))}
        />
      );
    }
    return (
      <TeacherDashboard
        session={session}
        activeTab={route.tab}
        onChangeTab={(tab) => navigate({ view: 'teacher', tab })}
        onLogout={handleLogout}
        onForbidden={() => navigate({ view: 'denied' })}
      />
    );
  }

  if (route.view === 'student') {
    if (!session) {
      return (
        <LoginPage
          role="STUDENT"
          onBack={() => navigate({ view: 'landing' })}
          onSwitchRole={(r) => navigate({ view: 'login', role: r })}
          onLoginSuccess={handleLoginSuccess}
        />
      );
    }
    if (session.user.role !== 'STUDENT') {
      return (
        <AccessDenied
          role={session.user.role}
          onLogout={handleLogout}
          onReturnDashboard={() => navigate(routeForRole(session.user.role))}
        />
      );
    }
    return (
      <StudentDashboard
        session={session}
        onLogout={handleLogout}
        onForbidden={() => navigate({ view: 'denied' })}
      />
    );
  }

  if (route.view === 'login') {
    return (
      <LoginPage
        role={route.role}
        onBack={() => navigate({ view: 'landing' })}
        onSwitchRole={(r) => navigate({ view: 'login', role: r })}
        onLoginSuccess={handleLoginSuccess}
      />
    );
  }

  return (
    <LandingPage
      onSelectRole={(role) => navigate({ view: 'login', role })}
    />
  );
}
