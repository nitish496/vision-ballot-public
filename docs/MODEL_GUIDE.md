# When to switch models

Nitish switches models manually — this file (and a flag in the chat response) is how an agent
tells him it'd help. Rough guide, not a hard rule:

## Favor a stronger/reasoning-heavy model for:
- Defining the data model / API contract from a fuzzy spec
- Architecture or security-sensitive decisions (auth design, validation strategy edge cases)
- Debugging a gnarly, non-obvious bug across multiple files
- Reviewing a diff for correctness/security before it's marked done

## Favor a faster/cheaper model for:
- Writing boilerplate once the pattern is established (a new CRUD route following an existing
  schema/handler pattern)
- Straightforward UI components from a clear description
- Writing tests for an already-defined endpoint
- Updating docs/changelog entries

## Signal to switch, in-chat

When a task clearly fits the "favor stronger model" bucket and the current model is a lighter
one (or vice versa), say so plainly in the response, e.g.:
"This next step (designing the vote-integrity data model) would benefit from a stronger model —
want to switch before I continue?"

Don't switch models yourself or ask this on trivial tasks — only when it meaningfully changes
output quality or token efficiency.
