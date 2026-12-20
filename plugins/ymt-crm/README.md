# ymt-crm plugin

YMT's shared Claude plugin: the YMT CRM connector and the `lead-search` skill. The marketplace is this
repository (`.claude-plugin/marketplace.json`, marketplace name `ymt`).

## Install

Claude Code:

```bash
claude plugin marketplace add shirymtgroup/CRM
```

```bash
claude plugin install ymt-crm@ymt
```

Claude apps (claude.ai, desktop, Cowork): add the marketplace `shirymtgroup/CRM` on the plugins page, then add `ymt-crm`.

Turn on automatic updates for the `ymt` marketplace once (`/plugin`, Marketplaces). Every release must raise `version`
in `.claude-plugin/plugin.json`, or nobody receives it.

## lead-search

Runs one search session of a template: `/ymt-crm:lead-search SH1 45m` (the time budget is optional, 30 minutes by
default). The template says what to look for; the skill says how. A template picks its methods with one line in its
instructions, for example:

```
Methods: company-announcements, business-press, trade-shows-delegations, regulatory-registrations
```

The methods are the files in `skills/lead-search/methods/`. A template without the line lets the agent choose.

## The connector

`.mcp.json` names the CRM server and the public OAuth client ID of "Claude" (`docs/AGENT_ACCESS.md`). Whether a
plugin-bundled server can sign in with a pre-registered client ID is not confirmed yet: test it in Claude Code and in
the Claude app. Until then, connect the CRM as before (Settings › My agent).
