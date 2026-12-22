# Design practices

Two kinds of design: the shape of the code (part A) and the shape of the screen (part B). Each rule says what holds it:
types, lint, test or review.

## Part A: designing modules

1. **Deep modules.** A module is worth having when what it hides is much larger than what its caller must know.
   `useAction` hides busy, error, refresh and double clicks behind `{ run, busy, error }`. A wrapper that passes everything
   through hides nothing: remove it. *Review.*
2. **Pull the decision out of the plumbing.** Reading, deciding and showing are three things. The deciding part is a pure
   function with its own test (`apps/web/src/features/reports/pipeline.ts`), and the component is what is left. *Review.*
3. **Start in the area, move when it is shared.** Code begins beside its only user. The second user is a reason to look, a
   third with the same meaning is a reason to move it to `shared/` or `packages/domain`. Two things that only look alike
   stay apart. *Review.*
4. **One place for each decision.** If a change of one rule needs edits in several files, the rule has no home yet. *Review.*
5. **Pass in what varies.** The clock, the database client, `fetch`: as arguments with a sensible default. That is what
   makes the MCP server run in two runtimes and the rules testable. *Lint in `packages/`, review elsewhere.*
6. **A name for each case instead of a switch in the arguments.** Three booleans are eight cases, most of them impossible.
   Use a union, or two components. *Review.*
7. **Compose components, do not configure them.** Prefer `children` and small parts to a component with many options.
   When a primitive of `shared/ui` almost fits, extend it there with a story, not by a copy in the area. *Review.*
8. **Remove what nothing uses.** No setting, argument or layer for later. Postponed ideas are listed in
   `docs/COMING_SOON.md`. *Review.*

## Part B: designing screens

`design/DESIGN.md` is the design system and the authority: principles (section 2), tokens (4), components (5), states,
accessibility and right to left (9), and the rules for the app as it is today (11), which win over the earlier sections.
`docs/DESIGN_SYSTEM.md` describes the old app. Below is only what a change most often gets wrong, and what checks it.

| Rule | Held by |
|---|---|
| Right to left first: `ms`, `pe`, `start`, `text-start`, never left or right. Arrows are mirrored, clocks and checks are not. | lint (classes), review |
| Colours come from tokens, by meaning (`bg-surface`, `text-danger-fg`), so dark mode follows. | lint |
| Text someone typed or a site wrote has `dir="auto"` or `<bdi>`; addresses and numbers are left-to-right islands. | review |
| Every string exists in Hebrew and English. | types, lint |
| Every screen has its loading, empty, error and full state. | review |
| WCAG 2.1 AA: names for controls, contrast in both themes, the keyboard reaches everything, focus returns. | lint, test: `apps/web/e2e/specs/a11y.spec.ts` |
| Colour is never the only signal. | review |
| Each thing is said once, and each action has one place. | review |
| One primary button per record: its next step. | review |
| An agent's work is always marked as an agent's (`AgentMark`). | review |
| The screen works at a phone's width, with targets of at least 40px. | review |
| A new `shared/ui` component has a story, which is drawn in both languages. | test: `tools/repo-rules/tests/architecture.test.mjs`, `npm test -w apps/web` |

Before calling a change to a screen done, look at it in Hebrew and English, light and dark, wide and at a phone's width.

A new screen is a page in its area, a route in `apps/web/src/app/navigation.ts`, and an entry in the browser tests'
accessibility list.

## Sources

Part A uses the vocabulary of John Ousterhout's *A Philosophy of Software Design* (deep modules) and the
`codebase-design` skill enabled in this repository. React's
[You might not need an effect](https://react.dev/learn/you-might-not-need-an-effect) is behind rule 2. Part B is
`design/DESIGN.md`; the level is [WCAG 2.1](https://www.w3.org/TR/WCAG21/) AA.
