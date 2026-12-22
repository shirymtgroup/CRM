---
paths:
  - "apps/web/src/**/components/**/*.tsx"
  - "apps/web/src/**/pages/**/*.tsx"
  - "apps/web/src/app/**/*.tsx"
  - "apps/web/src/shared/ui/**"
  - "apps/web/src/shared/i18n/strings/**"
---

# Screens and components

`design/DESIGN.md` is the authority; its section 11 wins over the earlier ones. `docs/DESIGN_SYSTEM.md` is the old app.
Read section 11.1 before adding or rearranging anything on a screen, and section 7 for the screen you change.

- Say each thing once and give each action one place. An empty section is hidden or one line.
- Text a person typed, and quotes from the web, get `dir="auto"` or `<bdi>`. Addresses, codes and phone numbers are
  `dir="ltr"`, aligned to the start.
- Words come from `docs/GLOSSARY.md`, in both languages, and are the same words as the table and the type.
- Every region has its loading, empty and error state: `<Loaded query={…}>` gives the first and the last.
- Anything an agent wrote carries `AgentMark`.
- Finish by looking at it in Hebrew and English, light and dark, wide and at 390px (Storybook's toolbar switches the first
  two). After a deliberate change of look, say in the pull request that the Windows reference images need an update.
