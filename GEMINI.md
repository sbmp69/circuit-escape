# Antigravity Game Studios -- Game Studio Architecture

Adapted from Claude Code Game Studios for Google Antigravity.
Indie game development managed through coordinated studio roles, skills, and subagents.

## Technology Stack

- **Target Platform**: Mobile (to be configured — Web/HTML5/Capacitor, Godot 4, or Unity)
- **Engine**: [CHOOSE: Web / Godot 4 / Unity]
- **Language**: [CHOOSE: TypeScript / GDScript / C#]
- **Version Control**: Git with trunk-based development

## Project Structure

See `.claude/docs/directory-structure.md` for the full layout (`design/`, `docs/`, `production/`, `src/`).

## Technical Preferences

`project.yaml` at the repo root is the primary config store — engine, specialists, naming, platform, performance, modes.
`.claude/docs/technical-preferences.md` is the fallback reference when a key is absent from `project.yaml`.

## Collaboration Protocol

**User-driven collaboration, not autonomous execution.**
Every task follows: **Question -> Options -> Decision -> Draft -> Approval**

- Show drafts or summaries before requesting approval for major changes.
- Multi-file architectural changes require explicit user approval.
- No git commits without user instruction.

## Studio Resources (for Antigravity)

- **Skills**: `.agent/skills/` (mirrored from `.claude/skills/`)
- **Agent Personas**: `.claude/agents/` (use with `invoke_subagent` when specialized roles are needed)
- **Rules & Docs**: `.claude/rules/` and `.claude/docs/`
- **Session Checkpoint**: `production/session-state/active.md` — read this first after any compaction or new session.
