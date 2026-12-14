// What a person's agent may and may not do (docs/REWRITE_PLAN.md section 6). The database enforces it; these lines
// tell the person before they approve. Keys of agent.may.* and agent.mayNot.* strings.

export const AGENT_MAY = ['read', 'research', 'leads', 'contacts', 'drafts', 'notes'] as const;
export const AGENT_MAY_NOT = ['send', 'decide', 'approve', 'stage', 'settings', 'delete'] as const;
