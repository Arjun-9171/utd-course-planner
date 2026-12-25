# Degree requirements data

One JSON file per program per catalog year:
`<programId>-<catalogYear>.json` (e.g. `bs-computer-science-2026.json`).

## Schema (schemaVersion 1)

- `programId`, `degree`, `major`, `school`, `catalogYear`, `totalCredits`
- `verified` (bool), `verifiedDate`, `sourceUrl` (official catalog page),
  `verification.method` + `verification.notes` (ambiguities, allocation rules)
- `rules`: `upperDivisionMinCredits`, `majorMinGrade` (null if the program
  page states none), notes for anything not stated on the program page
- `groups[]`: `{id, name, kind: core|major|elective, creditsRequired, items[]}`
  - Core group also has `components[]` (name, creditsRequired, recommended
    courses / alternatives) and `satisfiedByMajorCourses[]` (double-counting:
    major courses that also fill core components, with split-credit entries
    such as calculus 3 SCH Mathematics + 5 SCH Component Area Option).
  - Item kinds:
    - `course` — specific required course; `coreOverlapCredits` marks the
      portion already counted in Core (counted once toward the degree total);
      `corequisiteOf` for labs taken with their lecture.
    - `choiceSequence` — pick one sequence (e.g. MATH 2413+2414 or
      2417+2419); `options`, `optionTitles`, `optionCredits`.
    - `bucket` — credit slot the student fills by choosing a course
      (core choice slots, technical electives, free electives); optional
      `options` (preapproved list), `defaultCourse`, `choiceLabel`.

Group `creditsRequired` values must sum to `totalCredits`; non-core item
credits minus core overlap must equal each group's `creditsRequired`.
`requirements_engine.validate_program` enforces this; tests live in
`tests/test_requirements_engine.py`.

## Verified programs

| Program | Catalog | Source |
|---|---|---|
| BS Computer Science | 2025 | https://catalog.utdallas.edu/2025/undergraduate/programs/ecs/computer-science |
| BS Computer Science | 2026 | https://catalog.utdallas.edu/2026/undergraduate/programs/ecs/computer-science |

CS 2025 vs 2026: CS 1200 replaced by ECS 1210; Major Technical Electives
12 → 9 SCH; Free Electives 10 → 13 SCH; Major total 72 → 69 SCH; degree
total 124 SCH both years; 2026 adds the C-or-better Academic Progress rule.
Fall 2027 starters plan provisionally on the 2026 catalog (2027 catalog not
yet published) and are labelled provisional in the UI.

## Adding a major (Phase 4)

1. Extract requirements from the official catalog program page for each
   catalog year; never guess a course, credit value, or choice rule.
2. Write `<programId>-<catalogYear>.json` in this schema with `verified:
   false` until a human has checked every group against the official page
   and the credits reconcile to the degree total.
3. Add validator/pathway tests; flip `verified: true` with `verifiedDate`
   only after that check. The UI must label unverified programs as such.
4. Confirm with an advisor disclaimer stays in the UI; course term
   availability is assumed, not guaranteed.
