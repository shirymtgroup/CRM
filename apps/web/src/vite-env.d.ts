/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SUPABASE_URL?: string;
  readonly VITE_SUPABASE_PUBLISHABLE_KEY?: string;
  /** Agent access: the client ID of the public OAuth client "Claude" (claude.ai, desktop, mobile). Not a secret. */
  readonly VITE_AGENT_CLIENT_ID?: string;
  /** Agent access: the client ID of the public OAuth client "Claude Code". Not a secret. */
  readonly VITE_AGENT_CODE_CLIENT_ID?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
