## Agent skills

### Issue tracker

Issues are tracked in this repo's GitHub Issues (Constantijn-Dinklo/ArchtectuurPlanner), through the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

The five default triage labels: needs-triage, needs-info, ready-for-agent, ready-for-human, wontfix. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and one `docs/adr/` at the repo root. See `docs/agents/domain.md`.

### How the app behaves

The documents below say what is meant to happen; the code says what does happen. When they differ, tell the user instead of choosing one. When you change behaviour, update the document in the same change.

- `docs/information-model.md`: how resources, information, flows, connections and apis behave. Read it before changing what adding, sending, moving or removing something does.
- `docs/problems.md`: every error and warning, and where it shows. Read it before changing what is flagged as wrong, or its colour.
- `docs/code-map.md`: which service owns what, and which places to check together. Read it before a change to information, or to a type table.

### Coding standards

How code is written here, such as the names to use: `CODING_STANDARDS.md` at the repo root. Read it before writing or reviewing code.
