// The sign-in gate and the route table (documented in apps/web/README.md).

import { lazy } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { SignInPage, useAuth } from '@/features/auth/index.ts';
import { ConsentPage } from '@/features/agent/pages/ConsentPage.tsx';
import { CONSENT_PATH, useReturnAfterSignIn } from '@/features/agent/returnAfterSignIn.ts';
import { SettingsIndex, SettingsLayout } from '@/features/settings/index.ts';
import { AppShell } from './AppShell.tsx';
import { Splash } from './Splash.tsx';
import { HOME_PATH, RENAMED_PATHS, renamedTarget } from './navigation.ts';
import { NotFoundPage } from './NotFoundPage.tsx';

// Route-level code splitting: each screen downloads on first visit (fast first load on phones).
const TodayPage = lazy(() => import('@/features/today/pages/TodayPage.tsx').then((module) => ({ default: module.TodayPage })));
const FlowPage = lazy(() => import('@/features/leads/pages/FlowPage.tsx').then((module) => ({ default: module.FlowPage })));
const CompaniesPage = lazy(() => import('@/features/companies/pages/CompaniesPage.tsx').then((module) => ({ default: module.CompaniesPage })));
const CompanyPage = lazy(() => import('@/features/companies/pages/CompanyPage.tsx').then((module) => ({ default: module.CompanyPage })));
const LeadPage = lazy(() => import('@/features/leads/pages/LeadPage.tsx').then((module) => ({ default: module.LeadPage })));
const WeeklyReviewPage = lazy(() => import('@/features/review/pages/WeeklyReviewPage.tsx').then((module) => ({ default: module.WeeklyReviewPage })));
const ReviewPage = lazy(() => import('@/features/review/pages/ReviewPage.tsx').then((module) => ({ default: module.ReviewPage })));
const TemplatesPage = lazy(() => import('@/features/templates/pages/TemplatesPage.tsx').then((module) => ({ default: module.TemplatesPage })));
const NewTemplatePage = lazy(() => import('@/features/templates/pages/NewTemplatePage.tsx').then((module) => ({ default: module.NewTemplatePage })));
const TemplatePage = lazy(() => import('@/features/templates/pages/TemplatePage.tsx').then((module) => ({ default: module.TemplatePage })));
const ListsPage = lazy(() => import('@/features/lists/pages/ListsPage.tsx').then((module) => ({ default: module.ListsPage })));
const WatchListPage = lazy(() => import('@/features/lists/pages/WatchListPage.tsx').then((module) => ({ default: module.WatchListPage })));
const MeetingsPage = lazy(() => import('@/features/meetings/pages/MeetingsPage.tsx').then((module) => ({ default: module.MeetingsPage })));
const CallsPage = lazy(() => import('@/features/calls/pages/CallsPage.tsx').then((module) => ({ default: module.CallsPage })));
const CallForMeetingPage = lazy(() => import('@/features/calls/pages/CallForMeetingPage.tsx').then((module) => ({ default: module.CallForMeetingPage })));
const CallPage = lazy(() => import('@/features/calls/pages/CallPage.tsx').then((module) => ({ default: module.CallPage })));
const TasksPage = lazy(() => import('@/features/tasks/pages/TasksPage.tsx').then((module) => ({ default: module.TasksPage })));
const OutreachPage = lazy(() => import('@/features/outreach/pages/OutreachPage.tsx').then((module) => ({ default: module.OutreachPage })));
const OutreachSettingsPage = lazy(() => import('@/features/outreach/pages/OutreachSettingsPage.tsx').then((module) => ({ default: module.OutreachSettingsPage })));
const ReportsPage = lazy(() => import('@/features/reports/pages/ReportsPage.tsx').then((module) => ({ default: module.ReportsPage })));
const AgentSettingsPage = lazy(() => import('@/features/agent/pages/AgentSettingsPage.tsx').then((module) => ({ default: module.AgentSettingsPage })));
const GeneralSettingsPage = lazy(() => import('@/features/settings/pages/GeneralSettingsPage.tsx').then((module) => ({ default: module.GeneralSettingsPage })));
const PeopleSettingsPage = lazy(() => import('@/features/settings/pages/PeopleSettingsPage.tsx').then((module) => ({ default: module.PeopleSettingsPage })));
const AuditSettingsPage = lazy(() => import('@/features/settings/pages/AuditSettingsPage.tsx').then((module) => ({ default: module.AuditSettingsPage })));

/** An old address: goes to the new one, keeping the record it pointed at. */
function Renamed({ to }: { to: string }) {
  const params = useParams();
  const { hash } = useLocation();
  return <Navigate to={`${renamedTarget(to, params)}${hash}`} replace />;
}

export function App() {
  const { status } = useAuth();
  // An agent's sign-in (OAuth consent) that started signed out comes back to its page after Google.
  useReturnAfterSignIn(status);
  if (status === 'loading') return <Splash />;
  if (status === 'signedOut') return <SignInPage />;
  return (
    <Routes>
      {/* A step of an agent's sign-in, outside the app shell. */}
      <Route path={CONSENT_PATH} element={<ConsentPage />} />
      <Route element={<AppShell />}>
        <Route path="/" element={<Navigate to={HOME_PATH} replace />} />
        <Route path={HOME_PATH} element={<TodayPage />} />
        <Route path="/review" element={<WeeklyReviewPage />} />
        <Route path="/review/list" element={<ReviewPage />} />
        <Route path="/flow" element={<FlowPage />} />
        <Route path="/companies" element={<CompaniesPage />} />
        <Route path="/companies/:id" element={<CompanyPage />} />
        <Route path="/leads/:id" element={<LeadPage />} />
        <Route path="/search" element={<TemplatesPage />} />
        <Route path="/search/new" element={<NewTemplatePage />} />
        <Route path="/search/:id" element={<TemplatePage />} />
        <Route path="/lists" element={<ListsPage />} />
        <Route path="/lists/watch/:id" element={<WatchListPage />} />
        <Route path="/meetings" element={<MeetingsPage />} />
        <Route path="/calls" element={<CallsPage />} />
        <Route path="/calls/meeting/:id" element={<CallForMeetingPage />} />
        <Route path="/calls/:id" element={<CallPage />} />
        <Route path="/tasks" element={<TasksPage />} />
        <Route path="/reports" element={<ReportsPage />} />
        <Route path="/outreach" element={<OutreachPage />} />
        {/* Settings: one section list (features/settings/sections.ts), a child route per section. */}
        <Route path="/settings" element={<SettingsLayout />}>
          <Route index element={<SettingsIndex />} />
          <Route path="general" element={<GeneralSettingsPage />} />
          <Route path="outreach" element={<OutreachSettingsPage />} />
          <Route path="people" element={<PeopleSettingsPage />} />
          <Route path="agent" element={<AgentSettingsPage />} />
          <Route path="audit" element={<AuditSettingsPage />} />
          <Route path="*" element={<NotFoundPage />} />
        </Route>
        {Object.entries(RENAMED_PATHS).map(([from, to]) => <Route key={from} path={from} element={<Renamed to={to} />} />)}
        <Route path="*" element={<NotFoundPage />} />
      </Route>
    </Routes>
  );
}
