// The sign-in gate and the route table (documented in apps/web/README.md).

import { lazy } from 'react';
import { Navigate, Route, Routes } from 'react-router-dom';
import { SignInPage, useAuth } from '@/features/auth/index.ts';
import { AppShell } from './AppShell.tsx';
import { Splash } from './Splash.tsx';
import { HOME_PATH, NAV_ITEMS, RENAMED_PATHS } from './navigation.ts';

// Route-level code splitting: each screen downloads on first visit (fast first load on phones).
const TodayPage = lazy(() => import('@/features/today/pages/TodayPage.tsx').then((module) => ({ default: module.TodayPage })));
const ComingSoonPage = lazy(() => import('./ComingSoonPage.tsx').then((module) => ({ default: module.ComingSoonPage })));

const NOT_REBUILT_YET = NAV_ITEMS.filter((item) => item.to !== HOME_PATH);

export function App() {
  const { status } = useAuth();
  if (status === 'loading') return <Splash />;
  if (status === 'signedOut') return <SignInPage />;
  return (
    <Routes>
      <Route element={<AppShell />}>
        <Route path={HOME_PATH} element={<TodayPage />} />
        {NOT_REBUILT_YET.map((item) => <Route key={item.to} path={item.to} element={<ComingSoonPage titleKey={item.key} />} />)}
        {Object.entries(RENAMED_PATHS).map(([from, to]) => <Route key={from} path={from} element={<Navigate to={to} replace />} />)}
        <Route path="*" element={<Navigate to={HOME_PATH} replace />} />
      </Route>
    </Routes>
  );
}
