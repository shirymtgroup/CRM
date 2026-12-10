export interface NavCounts {
  /** Leads waiting for a review decision. */
  review: number;
  /** Leads in the lead flow whose next step waits for the signed-in person. */
  flow: number;
  /** Drafts to approve plus follow-ups that are due. */
  outreach: number;
  /** Meetings that are over and have no summary yet. */
  meetings: number;
}

const NOTHING_WAITING: NavCounts = { review: 0, flow: 0, outreach: 0, meetings: 0 };

/**
 * The numbers on the navigation badges. Zeros for now: each number is supplied here by the feature that owns it
 * when that feature is built (one query per number, kept fresh by the live updates).
 */
export function useNavCounts(): NavCounts {
  return NOTHING_WAITING;
}
