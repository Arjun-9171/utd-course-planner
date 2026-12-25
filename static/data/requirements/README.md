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

All Erik Jonsson School of Engineering and Computer Science bachelor's
programs are verified for the 2025 and 2026 catalogs, except BA in
Engineering, BS in Cybersecurity Technology and Policy, and BS in Materials
Science and Engineering, which first appear in the 2026 catalog (no 2025
counterparts; the UI disables them for 2025-catalog start terms). Data
Science is jointly offered by NSM Mathematics and ECS Computer Science;
Computational and Geospatial Science is listed under both EPPS and ECS;
Cybersecurity Technology and Policy is jointly offered by ECS Computer
Science and EPPS. Fall 2027 starters plan provisionally on the 2026
catalog (2027 catalog not yet published) and are labelled provisional.

| Program | Catalog | SCH | Status | Source |
|---|---|---|---|---|
| BS Biomedical Engineering | 2025 | 128 | verified | https://catalog.utdallas.edu/2025/undergraduate/programs/ecs/biomedical-engineering |
| BS Biomedical Engineering | 2026 | 128 | verified | https://catalog.utdallas.edu/2026/undergraduate/programs/ecs/biomedical-engineering |
| BS Computational and Geospatial Science | 2025 | 120 | verified | https://catalog.utdallas.edu/2025-undergraduate/programs/epps/computational-and-geospatial-sciences |
| BS Computational and Geospatial Science | 2026 | 120 | verified | https://catalog.utdallas.edu/2026-undergraduate/programs/ecs/computational-and-geospatial-sciences |
| BS Computer Engineering | 2025 | 126 | verified | https://catalog.utdallas.edu/2025/undergraduate/programs/ecs/computer-engineering |
| BS Computer Engineering | 2026 | 126 | verified | https://catalog.utdallas.edu/2026/undergraduate/programs/ecs/computer-engineering |
| BS Computer Science | 2025 | 124 | verified | https://catalog.utdallas.edu/2025/undergraduate/programs/ecs/computer-science |
| BS Computer Science | 2026 | 124 | verified | https://catalog.utdallas.edu/2026/undergraduate/programs/ecs/computer-science |
| BS Cybersecurity Technology and Policy | 2026 | 120 | verified | https://catalog.utdallas.edu/2026-undergraduate/programs/ecs/cybersecurity-technology-and-policy |
| BS Data Science | 2025 | 120 | verified | https://catalog.utdallas.edu/2025/undergraduate/programs/ecs/data-science |
| BS Data Science | 2026 | 120 | verified | https://catalog.utdallas.edu/2026/undergraduate/programs/ecs/data-science |
| BS Electrical Engineering | 2025 | 128 | verified | https://catalog.utdallas.edu/2025/undergraduate/programs/ecs/electrical-engineering |
| BS Electrical Engineering | 2026 | 128 | verified | https://catalog.utdallas.edu/2026/undergraduate/programs/ecs/electrical-engineering |
| BA Engineering | 2026 | 120 | verified | https://catalog.utdallas.edu/2026/undergraduate/programs/ecs/engineering |
| BS Materials Science and Engineering | 2026 | 120 | verified | https://catalog.utdallas.edu/2026/undergraduate/programs/ecs/materials-science |
| BS Mechanical Engineering | 2025 | 127 | verified | https://catalog.utdallas.edu/2025/undergraduate/programs/ecs/mechanical-engineering |
| BS Mechanical Engineering | 2026 | 127 | verified | https://catalog.utdallas.edu/2026/undergraduate/programs/ecs/mechanical-engineering |
| BS Software Engineering | 2025 | 123 | verified | https://catalog.utdallas.edu/2025/undergraduate/programs/ecs/software-engineering |
| BS Software Engineering | 2026 | 123 | verified | https://catalog.utdallas.edu/2026/undergraduate/programs/ecs/software-engineering |
| BS Systems Engineering | 2025 | 120 | verified | https://catalog.utdallas.edu/2025/undergraduate/programs/ecs/systems-engineering |
| BS Systems Engineering | 2026 | 120 | verified | https://catalog.utdallas.edu/2026/undergraduate/programs/ecs/systems-engineering |

Notes and ambiguities are recorded in each file's `verification.notes`.
Notable catalog inconsistencies, documented rather than silently resolved:
Biomedical Engineering's program page states 128 SCH (sections reconcile
to 128) while the programs list page says 122; Computer Engineering 2026
guided electives heading says 12 SCH while its text still says 6 (12
reconciles with the major range). Several programs have sequence-dependent
SCH ranges (calculus/physics paths); files encode a stated default path
with the compensating elective adjustment documented in notes — picking
the alternate sequence does not auto-shrink elective groups.

CS 2025 vs 2026: CS 1200 replaced by ECS 1210; Major Technical Electives
12 → 9 SCH; Free Electives 10 → 13 SCH; Major total 72 → 69 SCH; degree
total 124 SCH both years; 2026 adds the C-or-better Academic Progress rule.

## Adding a major (next schools)

1. Extract requirements from the official catalog program page for each
   catalog year; never guess a course, credit value, or choice rule.
2. Write `<programId>-<catalogYear>.json` in this schema with `verified:
   false` until a human has checked every group against the official page
   and the credits reconcile to the degree total.
3. Add validator/pathway tests; flip `verified: true` with `verifiedDate`
   only after that check. The UI must label unverified programs as such.
4. Confirm with an advisor disclaimer stays in the UI; course term
   availability is assumed, not guaranteed.
