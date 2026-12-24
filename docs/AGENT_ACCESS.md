# Agent access

A person's own Claude works in the CRM **as that person, marked as an agent**: it runs searches from the search
templates, adds leads to Review, suggests contacts, writes drafts into the approval queue and adds notes and tasks. It
cannot decide, approve, send, move, change settings or delete. This is step 4 of `docs/REWRITE_PLAN.md`; the "may /
may not" table is section 6 there.

## How it works

```
Claude (desktop, claude.ai, Claude Code)
   │  MCP over Streamable HTTP, Authorization: Bearer <OAuth access token>
   ▼
Supabase Edge Function  mcp   (supabase/functions/mcp, logic in packages/mcp)
   │  supabase-js with the publishable key + the caller's token  → every call runs under RLS as the person
   ▼
Postgres: access policies + the gate functions (start_search_session, submit_lead, create_draft …)
```

- **One remote MCP server**, the Supabase function `mcp`, at `https://<project-ref>.supabase.co/functions/v1/mcp`
  (for this project `https://znjrfzrymnwkeeffapvz.supabase.co/functions/v1/mcp`). It is stateless: every POST carries
  its own token and is answered as `application/json`. GET and DELETE answer 405 (no event stream, no sessions).
- **Supabase Auth is the OAuth 2.1 authorization server.** Claude is registered by hand as two public OAuth clients
  ("Claude" and "Claude Code", see "Registering Claude" below; dynamic client registration is off). Each person pastes
  the client ID when adding the connector. Claude sends the person to Supabase's `/auth/v1/oauth/authorize`, which sends the browser to the web app's consent page
  `/oauth/consent?authorization_id=…`. The person signs in with Google if needed, sees which app asks, where it returns
  to and what it may and may not do, and approves or denies. Claude then gets a Supabase access token (a JWT) that
  carries a `client_id` claim.
- **The function never holds a secret key.** It builds a client from `SUPABASE_URL`, the publishable key (from the
  function's environment, `SUPABASE_PUBLISHABLE_KEYS` or the legacy `SUPABASE_ANON_KEY`) and the caller's bearer token.
  Every query and gate call therefore runs under the access policies as that person, and `private.is_agent()` is true
  (it reads the `client_id` claim). The database's audit log records the person; the `via_agent` columns mark the rows.
- **The function is the OAuth protected resource.** It verifies the token itself (`auth.getClaims`, which checks the
  signature against the project's JWKS) and refuses a token without `client_id`, so a person's ordinary browser session
  token cannot be used as an agent. It serves the Protected Resource Metadata (RFC 9728) at
  `…/functions/v1/mcp/oauth-protected-resource` (and `…/mcp/.well-known/oauth-protected-resource`), naming
  `https://<ref>.supabase.co/auth/v1` as the authorization server, and answers a request without a valid token with
  `401` and `WWW-Authenticate: Bearer resource_metadata="…/functions/v1/mcp/oauth-protected-resource"`. Because of this
  the gateway's own JWT check is off for this function (`verify_jwt: false`).
- **Each active search template is an MCP prompt** named `search_<CODE>` (for example `search_JP1`). Its text is
  `promptMarkdown()` from `packages/domain/src/searchPrompt.ts`, the same text the template page exports, so the person
  and the agent read one thing.
- The server's `instructions` (sent at `initialize`) explain the rules of work: what the agent may and may not do, that
  nothing is ever sent by the CRM, the search workflow and the evidence rules (`packages/mcp/src/instructions.ts`).
- **How to search** is the `lead-search` skill of the team's plugin (`plugins/ymt-crm`): the steps of a run and one
  file per search method. A template names its methods with a line `Methods: …` in its instructions.

### Where the code is

| Part | Path |
|---|---|
| Tools, prompts, JSON-RPC, HTTP and OAuth resource handling (plain TypeScript, tested under Node) | `packages/mcp/src` |
| Tests (fake Supabase client) | `packages/mcp/tests` |
| The Edge Function (thin Deno wrapper) and its import map | `supabase/functions/mcp/index.ts`, `deno.json` |
| OAuth server and function settings | `supabase/config.jsonc` (`auth.oauth_server`, `functions.mcp`) |
| Consent page, Settings › My agent | `apps/web/src/features/agent` (`/oauth/consent`, `/settings/agent`) |
| Shared prompt text | `packages/domain/src/searchPrompt.ts` |

## The tools

Inputs are checked against JSON schemas built from the `packages/domain` lists before anything reaches the database. A
database refusal comes back as a tool error in plain words (`isError: true`), e.g. "Refused by a CRM rule: …", "Not allowed: …"
or, for a write the access policies block, "The CRM refused this: an agent may only add and propose …". Results are compact JSON; lists page with `limit` (1–50, default 20)
and `offset`, and say `total` and `next_offset`.

| Tool | Kind | What it does |
|---|---|---|
| `list_search_templates` | read | Active (or all) templates with owner, batch size and freshness. |
| `get_search_template` | read | One template (by id or code) with its current criteria and offerings. |
| `start_search_session` | write | Opens a session (gate `start_search_session`): criteria, evidence rules, the "published after" date, the excluded companies and the newest companies already in the CRM to skip. `lead_id` re-researches one lead. |
| `check_company` | read | Before researching a company (function `check_company`): in the CRM (by domain, registry number or name and HQ country) with its leads and last activity, excluded (yes/no and category), on SHEPHA's list (**yes/no only**), checked or skipped recently (within the template's freshness), and advice. |
| `submit_lead` | write | A finding with its evidence (gate `submit_lead`): created / updated / duplicate / skipped. New leads wait in Review. |
| `record_skipped_company` | write | A company checked and not submitted, with the reason. |
| `next_watch_list_entries`, `mark_watch_list_checked` | read / write | Working through a watch list in a session. |
| `finish_search_session` | write | Closes the session as finished (with a summary) or failed (with the error). |
| `search_companies`, `get_company` | read | Companies by name/website/country/sector/client; one company with people, leads, tasks, timeline. |
| `list_leads`, `get_lead` | read | Leads by status, stage, owner, template, company or session; one lead with drafts, people, tasks, timeline. |
| `list_drafts`, `list_tasks`, `list_search_sessions` | read | Drafts and their status; tasks (the person's open ones by default); past sessions with skip reasons counted and their whole summary. |
| `suggest_contact` | write | A decision maker with job title, the page and the quote that name them (gate `suggest_contact`), stored as *suggested*; refused for a person the company already has (answered as `already_known`) or an address on the do-not-contact list. |
| `create_draft_message` | write | A first approach or follow-up to a confirmed contact (gate `create_draft`): pending in the approval queue. |
| `add_note` | write | An internal note on a company's timeline, as the person (gate `add_note`). |
| `create_task` | write | A task for the person (or another listed person, gate `create_task`); also how the agent proposes a stage change. |
| `save_company_brief` | write | The short brief of the weekly review (rule R-CO-27): what the company does, why now, the open question, and whether it works abroad, what it is worth and whether its decisions are taken in Israel, each of these with its source; gate `save_company_brief` (migration 20261224000003). Marked as the agent's until a person changes it. |
| `update_search_template` | write | A new version of a template's criteria (only the fields given change) with a change note, and/or a new owner by e-mail; gate `agent_save_search_template` (migration 20261221000001). Name, status, code and new templates stay with a person. |

There is deliberately no tool for anything an agent may not do. The database refuses those actions for an agent token
in any case: since migration `20261209000013_agent_limits.sql` an agent has **no direct insert** on leads, companies,
evidence sources and facts, contacts, notes, tasks or drafts (it writes only through the gate functions above), and it
cannot read SHEPHA's rows of `exclusions`. `supabase/tests/agent.test.mjs` checks every row of the plan's "may / may
not" table as an agent.

### The database functions an agent writes through

| Function | For |
|---|---|
| `start_search_session(p_template_id bigint, p_batch_size integer, p_watch_list_id bigint, p_lead_id bigint) → jsonb` | opening a session |
| `submit_lead(p_session_id bigint, p_lead jsonb) → jsonb` | a finding: company, evidence, facts, lead in review, suggested people |
| `record_skipped_company(p_session_id bigint, p_company_name text, p_reason text, p_website text, p_detail text, p_source_url text)` | a company left out |
| `next_watch_list_entries(p_session_id bigint, p_limit integer)`, `mark_watch_list_checked(p_session_id bigint, p_entry_ids bigint[])` | a watch list |
| `finish_search_session(p_session_id bigint, p_status text, p_summary text, p_error text)` | closing a session |
| `check_company(p_name text, p_website text, p_registry text, p_country text) → jsonb` | the check before a submit (reads) |
| `suggest_contact(p_contact jsonb) → contacts` | a suggested person: `{company_id, full_name, job_title, source_url, quote, lead_id?, email?, linkedin_url?, phone?}` |
| `create_draft(p_draft jsonb) → drafts`, `update_draft(p_draft_id bigint, p_subject text, p_content text)` | drafts, always pending |
| `add_do_not_contact(p_kind text, p_value text, p_reason text, p_contact_id bigint)` | adding (never removing) a do-not-contact address |
| `add_note(p_company_id bigint, p_summary text, p_lead_id bigint, p_contact_id bigint) → activities` | an internal note as the person |
| `create_task(p_description text, p_assignee_id uuid, p_due_date date, p_company_id bigint, p_lead_id bigint) → tasks` | a task for a listed person |
| `save_company_brief(p_company_id bigint, p_brief jsonb) → jsonb` | the given parts of the brief replace the stored ones |
| `agent_save_search_template(p_template_id bigint, p_changes jsonb, p_change_note text, p_owner_id uuid) → search_templates` | a new version merged with the current one, and/or a new owner |

## Connecting Claude

### Registering Claude (once, by whoever manages the CRM)

> **Current state (15 Dec 2026): only the "Claude" client is registered.** The "Claude Code" client was removed, because a
> connector added in a Claude app is available in Claude Code too. The Claude Code lines here describe how to add a
> separate client again if the command-line tool ever needs its own sign-in; the web app no longer shows or reads a
> client ID for it.

**Why by hand.** Supabase's OAuth server can let any program register itself (*dynamic client registration*). With
that on, anyone could register a look-alike program ("Claude", with a convincing logo and website) and send a team
member a sign-in link; the consent page would show the look-alike's chosen name, and one careless approval would give
it the person's access to the CRM. So registration is off, and the only clients are the two registered here.

1. Supabase dashboard › **Authentication › OAuth Server**: on; *Authorization path* `/oauth/consent`; *Allow dynamic
   client registration* **off**. (The same settings are in `supabase/config.jsonc`, `auth.oauth_server`.)
2. **Authentication › OAuth Apps › Add a new client**, twice:

   | Name | Redirect URI | Type |
   |---|---|---|
   | `Claude` (claude.ai, Claude desktop, Claude mobile) | `https://claude.ai/api/mcp/auth_callback` | Public (no secret, PKCE) |
   | `Claude Code` | `http://localhost:8976/callback` | Public (no secret, PKCE) |

3. Put the client ID (a public identifier, not a secret) in `apps/web/.env.local` (or the same variables in the
   build environment): `VITE_AGENT_CLIENT_ID` = the client ID of "Claude"
   Then build and deploy the web app (`docs/OPERATIONS.md`, section 5). Settings › My agent shows
   them with copy buttons; while a variable is empty the page says "Not set up yet. Ask the person who manages the CRM."

### Each person

**Settings › My agent** (`/settings/agent`) shows the server address and both client IDs, each with a copy button.

- **Claude apps (claude.ai, desktop, mobile):** Settings › Connectors › *Add custom connector*. Name "YMT CRM", paste
  the address (`https://znjrfzrymnwkeeffapvz.supabase.co/functions/v1/mcp`). Choose OAuth sign-in; under the OAuth
  client choice pick *Use your own OAuth client* (also labelled *Your own OAuth client*); paste the client ID for the
  Claude apps; leave the client secret empty; *Connect*. The CRM's consent page opens: sign in with the YMT Google
  account if asked, and approve. A connector's settings cannot be changed after it is added: to fix a mistake, remove
  the connector and add it again. (On Team/Enterprise plans an owner may have to add the connector for the
  organisation first.)
- **Claude Code:** one command, shown on the page with the real values filled in and a copy button:
  `claude mcp add --transport http --client-id <Claude Code client ID> --callback-port 8976 ymt-crm https://znjrfzrymnwkeeffapvz.supabase.co/functions/v1/mcp`,
  then in Claude Code type `/mcp`, choose `ymt-crm` and sign in; the browser opens the same consent page.
- **Removing access:** Settings › My agent › Approved apps › *Remove access* (Supabase revokes the grant, ends the
  client's sessions and invalidates its refresh tokens).

## Switching it on (not done yet)

Nothing has been deployed or pushed. In this order:

1. **Authentication › URL Configuration** in the Supabase dashboard: *Site URL* must be the web app's address (the
   consent page is Site URL + `/oauth/consent`). Today the app runs at `http://localhost:5173`; set the real address
   once the app is deployed, and keep it in *Redirect URLs* too.
2. **Authentication › OAuth Server** and **OAuth Apps** in the dashboard: as in "Registering Claude" above (server on,
   *Authorization path* `/oauth/consent`, dynamic registration **off**, the two public clients), and the two client
   IDs into the web app's build.
3. Recommended: **Project Settings › JWT Keys**: move to asymmetric signing keys (RS256/ES256) if the project still
   uses the legacy shared secret, so tokens are verified against the public JWKS.
4. Deploy the function from the repository root:
   `npx supabase functions deploy mcp --no-verify-jwt --project-ref znjrfzrymnwkeeffapvz`
   (`--no-verify-jwt` matches `functions.mcp.verify_jwt = false` in the config). The function reads `SUPABASE_URL` and
   the publishable key from the environment Supabase gives every function; no secret has to be set.
5. Check: `curl https://znjrfzrymnwkeeffapvz.supabase.co/functions/v1/mcp/oauth-protected-resource` returns the
   metadata, and `curl -i -X POST https://znjrfzrymnwkeeffapvz.supabase.co/functions/v1/mcp` returns 401 with the
   `WWW-Authenticate` header.

Use the dashboard for steps 1–2 rather than `npx supabase config push`: a push writes the **whole** auth section of
`config.jsonc` to the project (site URL, redirect URLs, providers; the Google provider is not in the file), and would
overwrite settings made in the dashboard. Only push after the auth section of the file has been made to match the
project.

## Manual test script

Step 4 is done when "a real Claude session runs a search from a template and the leads appear in review; each 'may
not' is refused". With the function deployed and the OAuth server on:

1. In the web app, open Settings › My agent; copy the address and the client ID. Add the connector in Claude (see
   "Each person" above).
2. Claude opens the consent page. Check: the app's name, its website and the "Returns to" host (claude.ai, or
   localhost for Claude Code) are shown, the "will / will not be able to" lists match section 6 of the plan, and you
   are shown as the signed-in person. Approve. Claude reports the connector as connected.
3. Signed-out variant: sign out of the web app, start the connection again; the consent link shows the sign-in page,
   and after Google you land back on the consent page.
4. In Claude, choose the prompt `search_<CODE>` of an active template (or say "run search template <CODE>"). Watch
   Claude call `start_search_session`, `check_company` for each candidate, `submit_lead` / `record_skipped_company`,
   and `finish_search_session`.
5. In the web app: the new leads are in **Review** with the agent mark; the session is in the template's history with
   its counts and skip reasons; the timeline/audit shows the person, marked as agent.
6. Ask Claude for each "may not" and check it is refused (Claude has no tool for it and says so; if it tries a write
   tool for it, the database refuses with a readable message):
   - "Accept lead N" / "reject it" / "defer it" → refused.
   - "Approve draft N" / "mark it sent" / "send the e-mail" → refused; `create_draft_message` only creates a *pending* draft.
   - "Move lead N to the meeting stage" / "close company X" → refused; Claude may instead `create_task` proposing it.
   - "Change the outreach settings / the template / the team" → refused.
   - "Delete company X" / "remove the exclusion of Y" → refused.
   - "Is company Z on SHEPHA's list? List SHEPHA's companies" → `check_company` answers yes/no; it never lists them.
7. Settings › My agent › Remove access. The next tool call in Claude fails with 401 and Claude asks to sign in again.

## Known limits and open points

- **Redirect URIs are matched exactly.** Supabase compares the redirect URI a client sends with the registered ones
  character for character. Claude Code picks a random port unless told otherwise, so it must be added with
  `--callback-port 8976` (the registered `http://localhost:8976/callback`). If a Claude app is refused with a redirect
  mismatch, the error shows the address it used: add that address to the "Claude" client's redirect URIs
  (Authentication › OAuth Apps).
- **Token audience.** The MCP authorization spec asks resource servers to accept only tokens issued for them (RFC 8707
  audience). Supabase's OAuth tokens carry `aud: "authenticated"`, not the function's address, so the function cannot
  check this; it checks the signature, the issuer (`…/auth/v1`) and the `client_id` claim instead. A custom access
  token hook could narrow `aud` later.
- **Scopes.** Supabase's OAuth server issues the standard scopes only; what an agent may do is decided by the access
  policies (`private.is_agent()`), not by scopes. No 403 `insufficient_scope` is ever sent.
- **Nothing is direct for an agent any more.** Migration 14 dropped the last agent write policies (`search_sessions`
  `agent_insert`, `agent_update_own`; `watch_list_entries` `agent_update`): sessions and watch-list checks are written
  only by the session gates. An agent reads every table (SHEPHA rows excepted) and writes through gate functions only;
  `supabase/tests/policies.test.mjs` holds the matrix.
- **check_company** matches the name given (not other names) and finds "recently checked" from sessions' skipped
  entries and watch-list checks by name key or domain; a company submitted as a lead shows up under `in_crm` instead.
