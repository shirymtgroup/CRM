import { createContext, useContext } from 'react';

export interface NavCounts {
  /** Leads waiting for a review decision by the signed-in person, or for anyone to own them. */
  review: number;
  /** The person's leads past review whose next step waits for them (those in review are counted under `review`). */
  flow: number;
  /** Drafts waiting for the signed-in person: to approve plus to send (on their leads, or written by them for a lead without owner). */
  outreach: number;
  /** Meetings that are over and have no summary yet. */
  meetings: number;
  /** The person's open tasks that are due today or late. */
  tasks: number;
}

export const NOTHING_WAITING: NavCounts = { review: 0, flow: 0, outreach: 0, meetings: 0, tasks: 0 };

/**
 * The numbers on the navigation badges. The shell (AppShell) reads them, one query per number kept fresh by the live
 * updates, and hands them down; without the shell (Storybook) every number is zero.
 */
export const NavCountsContext = createContext<NavCounts>(NOTHING_WAITING);

export function useNavCounts(): NavCounts {
  return useContext(NavCountsContext);
}
