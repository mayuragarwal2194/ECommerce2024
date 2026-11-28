# Engineering Rules & Guidelines for Marwar Shop

This document defines the mandatory, always-active engineering standards and protocol for all AI agents (including Antigravity) working on the Marwar Shop repository (`backend/`, `admin/`, and `frontend/`).

---

## Core Engineering Rules

### 1. Minimal Change Policy — Highest Priority
- **Smallest Viable Change:** Make the smallest possible modification that completely satisfies the explicit requirement.
- **No Unnecessary Rewrites:** Never rewrite an entire file or component when only a small section needs modification.
- **No Preference-Based Refactoring:** Never replace working code simply because you prefer a different syntax, style, or implementation pattern.
- **Preserve Unrelated Code:** Never refactor unrelated functions, components, controllers, routes, models, or utilities.
- **No Unwarranted Abstractions:** Never introduce new abstractions, helper files, custom wrapper libraries, or architectural changes without an explicit requirement.
- **Respect Surrounding Patterns:** Preserve existing code structure, naming conventions, formatting, and patterns unless changing them is strictly necessary.
- **No Unrelated Optimizations:** Do not optimize or clean up code unrelated to the requested task.
- **Justify Every Edit:** Every changed line must have a clear, demonstrable reason tied directly to the requirement.
- **The 10-Line Rule:** A 10-line requirement must never turn into a 200-line rewrite.

### 2. Strict Scope Control
- **Confine Changes to Scope:** Work only within the explicitly requested module and its direct, strictly necessary dependencies.
- **No Silent Scope Expansion:** Do not expand the scope of a task unilaterally.
- **Do Not Fix Unrelated Bugs:** If you discover unrelated bugs or code smells during implementation, do not fix them. Record and report them separately in your completion summary without touching their code.
- **Stop on Blockers:** If a requirement cannot be completed safely within the agreed scope, stop and explain the situation to the user.
- **Seek Prior Approval:** Always request user approval before expanding scope beyond what was explicitly asked.

### 3. Understand Before Implementing
Before modifying any code:
1. **Read Existing Code:** Read and understand the relevant existing implementation thoroughly.
2. **Trace Execution Flow:** Trace the actual runtime execution flow from request to response or UI event to state update.
3. **Identify Root Cause:** Identify the exact cause of any defect or the exact insertion point for new functionality.
4. **Identify Affected Files:** Determine all files directly affected by the change.
5. **Check Callers and Consumers:** Check how existing callers, consumers, APIs, and client components use the affected functionality.
6. **Determine Smallest Safe Change:** Plan the most minimal and safe change before making edits.
7. **Never Guess:** Never guess or assume how existing functionality works—verify it by reading the code.

### 4. Preserve Existing Functionality
- **Preserve API Contracts:** Do not break existing API request parameters, query strings, headers, or response payloads unless explicitly authorized.
- **Preserve Security & Auth:** Preserve all existing authentication checks, authorization middleware, user ownership validations, and input sanitization.
- **Preserve Frontend UX:** Preserve existing user workflows, UI layouts, navigation, and state behavior.
- **Preserve Data Compatibility:** Ensure existing stored database documents, schema structures, and relationships remain fully compatible.
- **Preserve Naming & Routing:** Do not alter unrelated route paths, field names, model schemas, or environment variable names.
- **Backward Compatibility:** Maintain backward compatibility whenever touching shared utilities or middleware.

### 5. Code Quality Standards
All new or modified code must adhere to the following standards:
- **Readable & Maintainable:** Prioritize clarity, readability, and idiomatic JavaScript/React over brevity or cleverness.
- **Architecturally Consistent:** Match the existing architecture of the respective workspace (`backend/`, `admin/`, or `frontend/`).
- **Explicit Logic:** Write explicit, predictable logic rather than overly compressed or clever one-liners.
- **Proper Error Handling:** Always include comprehensive, graceful error handling; never swallow errors silently.
- **No Duplication:** Avoid introducing redundant or copy-pasted logic.
- **No Dead Code:** Remove any dead code, unused imports, or temporary debugging logs introduced during your changes.
- **Security-First:** Ensure all inputs are validated and sanitized; prevent injection, unauthorized access, and credential leakage.
- **Avoid Over-Engineering:** Avoid deep conditional nesting when early returns or guard clauses work cleanly.
- **Clean Comments:** Do not write comments that merely re-state what the code obviously does.
- **Use Existing Capabilities:** Never install or introduce an external dependency when standard runtime APIs or existing libraries can solve the problem cleanly.

### 6. Existing Code & Formatting Preservation
- **Preserve Surrounding Context:** Preserve surrounding code formatting, indentation (tabs/spaces), and quote conventions.
- **Targeted Edits Only:** Modify only the specific functions or lines that need to change.
- **No Bulk Formatting:** Never run automated formatters (e.g., Prettier/ESLint auto-fix) across entire files unless explicitly asked.
- **Preserve Identifiers:** Do not rename existing variables, functions, or exports unnecessarily.
- **Preserve Project Structure:** Do not move files, create new directory hierarchies, or rename existing files unless strictly required.
- **Cautious Deletion:** Do not delete existing code unless it is demonstrably obsolete and directly replaced by the approved task.

### 7. Database & Data Safety
- **Non-Destructive Operations:** Never drop collections, delete databases, or overwrite persistent data.
- **No Destructive Operations Without Approval:** Never run destructive database scripts or migrations without explicit user authorization.
- **Schema Changes:** Do not modify Mongoose schemas or add migrations unless the task genuinely requires it. Always document and explain the impact of schema changes first.
- **Production Data Awareness:** Always assume the database contains real, non-empty production records with legacy shapes.
- **Backward Compatibility in Queries:** Ensure queries, default values, and schema definitions support both new and existing documents.

### 8. Dependencies & Configuration
- **Package Discipline:** Do not install, remove, or upgrade npm packages unless strictly required and approved for the task.
- **Lock Versions:** Do not alter `package.json` dependency versions without explicit authorization.
- **Environment Variables:**
  - Never overwrite or wipe existing `.env` files.
  - Never print actual secret values, API keys, passwords, or tokens in outputs or logs.
  - Clearly explain any newly required environment variable names and their purpose.
  - Never commit `.env` files, secrets, credentials, or private keys to Git.

### 9. Git Safety
Before beginning any implementation:
- **Check Git State:** Verify the current branch using `git branch` and check pending changes with `git status`.
- **Preserve Existing Modifications:** Inspect any pre-existing unstaged or staged changes. Never overwrite, revert, or discard them.
- **Prohibited Git Actions:** Never run `git reset --hard`, `git clean -f`, or destructive git commands without explicit user instruction.
- **No Unsolicited Branch Switching:** Never create, switch, or merge Git branches unless requested.
- **No Automated Commits/Pushes:** Never run `git commit` or `git push` unless explicitly instructed by the user.
- **Preserve Untracked Files:** Do not delete or overwrite untracked files or assets created by the user.

### 10. Testing Discipline
- **Targeted Verification:** Test only what is directly relevant to the approved change.
- **Avoid Costly Full Builds:** Avoid running full-project builds, expansive test suites, or heavy tasks when targeted checks suffice.
- **Honest Test Reporting:** Never state that a test passed unless it was actually executed and succeeded.
- **Precise Status Categories:** When reporting on changes, clearly distinguish between:
  - *Implemented*
  - *Static inspection completed*
  - *Test executed successfully*
  - *Not tested* (with explanation)
- **Document Obstacles:** If a test cannot be executed (e.g., missing live database or third-party service credentials), state the exact reason clearly.

### 11. No Unrequested Improvements
Do not independently initiate:
- UI or layout redesigns.
- File or directory renaming.
- Architectural overhauls or pattern migrations.
- Library or framework upgrades.
- Controller, route, or service refactoring.
- Unprompted additions of features, helpers, or utilities.

*Remember: An improvement is not automatically part of the requirement.*

### 12. Mandatory Completion Report
Upon completing any implementation task, provide a structured completion report covering:
1. **Requirement:** Concise statement of what was requested.
2. **Root Cause / Objective:** What was wrong or what needed to be achieved.
3. **Files Changed:** Exact file paths modified or created.
4. **Changes Made:** Focused explanation of each specific change.
5. **Scope Check:** Explicit confirmation that unrelated files, models, and routes were left untouched.
6. **Tests & Verification:** Exact commands or inspection methods used and their outcomes.
7. **Remaining Concerns:** Any known limitations, edge cases, or potential follow-up items.
8. **Git Diff Summary:** Concise summary or snippet of the Git diff.

### 13. Stop-and-Ask Rule
Stop immediately and ask the user for clarification or guidance whenever:
- The requirement is ambiguous or contains conflicting directives.
- Completing the task safely requires expanding the agreed scope.
- An existing API contract or core user experience must be modified.
- A database schema modification or data migration is necessary.
- A new package or external service integration appears required.
- The existing codebase does not provide enough clarity to determine a safe implementation.

*Never make high-risk assumptions silently.*

---

## Mandatory Working Protocol

For every coding or bugfix task in this repository, follow this execution sequence:

1. **Review Rules:** Read and adhere to this `AGENTS.md`.
2. **Inspect Git State:** Run `git status` to ensure a clean starting point and preserve existing user work.
3. **Understand the Requirement:** Clarify the specific objective and boundaries before touching code.
4. **Targeted Inspection:** Read only the relevant files, models, controllers, and components to understand the execution path.
5. **Plan Minimal Change:** Determine the smallest, least invasive safe change.
6. **Execute within Scope:** Implement only the approved changes without altering unrelated code.
7. **Review Diff:** Check `git diff` to verify that no unnecessary lines, formatting changes, or side effects were introduced.
8. **Targeted Verification:** Run relevant tests or static checks to verify functionality.
9. **Deliver Completion Report:** Provide the mandatory completion report detailed in Rule 12.

**Audit / Investigation Mode:**
When the user requests an audit, investigation, or review (e.g. "Investigate...", "Check whether...", "Verify..."), remain strictly **READ-ONLY**. Do not modify, create, delete, or rename files unless implementation is explicitly authorized.

---

## Final Principle

> **Solve the actual requirement with the smallest maintainable change. Do not turn a small task into a refactoring project.**
