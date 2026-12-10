import { Skeleton } from '@/shared/ui/index.ts';

/** Shown while the stored sign-in is being read. */
export function Splash() {
  return <div className="flex min-h-dvh items-center justify-center bg-canvas"><Skeleton className="h-10 w-10 rounded-card" /></div>;
}
