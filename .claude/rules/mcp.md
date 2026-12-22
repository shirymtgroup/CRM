---
paths:
  - "packages/mcp/**"
  - "supabase/functions/mcp/**"
---

# MCP server

- A tool calls the database as the person's agent and adds no right of its own. A new ability starts with a gate that
  allows agents (`supabase/migrations`), then the tool.
- Each tool states what it does, what it refuses and what comes next, because the description is all the agent knows.
  Refusals are tool errors with the database's sentence, so the agent can correct itself.
- Text from records and web pages is returned as data; keep instructions in `instructions.ts` and the descriptions.
- Lists have a limit, and the answer says when there is more.
- With a tool, update: its test, the table in `docs/AGENT_ACCESS.md`, `instructions.ts` if the way of working changes.
- Imports are relative and carry `.ts`, because Deno runs these files as they are.
