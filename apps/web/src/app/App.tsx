// The sign-in gate and the route table (documented in apps/web/README.md).

import { lazy } from 'react';
import { Navigate, Route, Routes, useLocation, useParams } from 'react-router-dom';
import { SignInPage, useAuth } from '@/features/auth/index.ts';
import { AppShell } from './AppShell.tsx';
import { Splash } from './Splash.tsx';
import { DETAIL_ROUTES, HOME_PATH, NAV_ITEMS, RENAMED_PATHS, renamedTarget } from './navigation.ts';

// Route-level code splitting: each screen downloads on first visit (fast first load on phones).
const TodayPage = lazy(() => import('@/features/today/pages/TodayPage.tsx').then((module) => ({ default: module.TodayPage })));
const FlowPage = lazy(() => import('@/features/flow/pages/FlowPage.tsx').then((module) => ({ default: module.FlowPage })));
const CompaniesPage = lazy(() => import('@/features/companies/pages/CompaniesPage.tsx').then((module) => ({ default: module.CompaniesPage })));
const CompanyPage = lazy(() => import('@/features/companies/pages/CompanyPage.tsx').then((module) => ({ default: module.CompanyPage })));
const LeadPage = lazy(() => import('@/features/leads/pages/LeadPage.tsx').then((module) => ({ default: module.LeadPage })));
const ComingSoonPage = lazy(() => import('./ComingSoonPage.tsx').then((module) => ({ default: module.ComingSoonPage })));

// A screen leaves these two lists when it is rebuilt and gets its own <Route> below.
const NOT_REBUILT_YET = NAV_ITEMS.filter((item) => item.to !== HOME_PATH);
const titleOf = (path: string) => NAV_ITEMS.find((item) => item.to === path)?.key ?? 'nav.today';

/** An old address: goes to the new one, keeping the record it pointed at. */
function Renamed({ to }: { to: string }) {
  const params = useParams();
  const { hash } = useLocation();
  return <Navigate to={`${renamedTarget(to, params)}${hash}`} replace />;
}

export function App() {
  const { status } = useAuth();
  if (status === 'loading') return <Splash />;
  if (status === 'signedOut') return <SignInPage />;
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path={HOME_PATH} element={<TodayPage />} />
        {/* Rebuilt screens come before the placeholders: of two routes with one path the first wins. */}
        <Route path="/flow" element={<FlowPage />} />
        <Route path="/companies" element={<CompaniesPage />} />
        <Route path="/companies/:id" element={<CompanyPage />} />
        <Route path="/leads/:id" element={<LeadPage />} />
        {NOT_REBUILT_YET.map((item) => <Route key={item.to} path={item.to} element={<ComingSoonPage titleKey={item.key} />} />)}
        {DETAIL_ROUTES.map((route) => <Route key={route.path} path={route.path} element={<ComingSoonPage titleKey={titleOf(route.parent)} />} />)}
        {Object.entries(RENAMED_PATHS).map(([from, to]) => <Route key={from} path={from} element={<Renamed to={to} />} />)}
        <Route path="*" element={<Navigate to={HOME_PATH} replace />} />
      </Route>
    </Routes>
  );
}
