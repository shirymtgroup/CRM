export interface NavCounts {
  /** Drafts waiting for approval. */
  drafts: number;
  /** Lead cards on the board whose next action waits for the signed-in person. */
  flow: number;
  /** Lead cards waiting for review. */
  review: number;
  /** Conversations that need an answer or a follow-up. */
  conversations: number;
}

const NOTHING_WAITING: NavCounts = { drafts: 0, flow: 0, review: 0, conversations: 0 };

/**
 * The numbers on the navigation badges. Zeros for now: each number is supplied here by the feature that owns it
 * when that feature is built (one query per number, kept fresh by the live updates).
 */
export function useNavCounts(): NavCounts {
  return NOTHING_WAITING;
}
