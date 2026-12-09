import { Skeleton } from '@/shared/ui/index.ts';

/** Shown while the stored sign-in is being read. */
export function Splash() {
  return <div className="flex min-h-dvh items-center justify-center bg-sidebar"><Skeleton className="h-11 w-11 rounded-[10px] opacity-40" /></div>;
}
