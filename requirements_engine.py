"""Requirements-driven degree pathway generation (authored Dec 25, 2026).

Data model (see static/data/requirements/README.md): a program JSON has
groups (core / major / elective); each group has items of kind:
  - "course": a specific required course (may double-count toward Core via
    coreOverlapCredits; counted once toward the degree total)
  - "choiceSequence": pick one sequence of courses (e.g. calculus tracks)
  - "bucket": a credit bucket the student fills by choosing a course
    (core choice slots, technical electives, free electives)

This module is pure logic over (program, catalog) dicts so it can be unit
tested without Flask or the live catalog. It never invents requirements:
everything scheduled comes from the program data file.
"""

import json
import os


# Suggested scheduling order for known CS-pathway courses (authored guidance,
# not an official sequence). Lower schedules earlier, subject to prereqs and
# per-term credit limits. Unknown courses fall back to group/item order.
SUGGESTED_ORDER = {
    "ECS1100": 10, "CS1200": 11, "ECS1210": 11, "RHET1302": 12,
    "MATH2413": 13, "MATH2417": 13, "CS1436": 14,
    "MATH2414": 20, "MATH2419": 20, "CS1337": 21, "GOVT2305": 22,
    "CS2305": 30, "CS2336": 31, "PHYS2325": 32, "PHYS2125": 33,
    "MATH2418": 40, "CS2340": 41, "PHYS2326": 42, "PHYS2126": 43,
    "ECS2390": 44, "CS3345": 50, "CS3377": 51, "CS3341": 52,
    "CS3354": 60, "CS3162": 61, "CS4341": 62, "CS4141": 63,
    "CS4337": 70, "CS4347": 71, "CS4348": 72, "CS4349": 73,
    "CS4384": 80, "CS4485": 90,
}
GROUP_ORDER = {"core": 35, "major-preparatory": 15, "major-engineering": 45,
               "major-core": 55, "major-related": 75,
               "major-concentration": 80, "depth-field": 80,
               "guided-electives": 85, "technical-electives": 85,
               "major-electives": 85, "major-technical-electives": 85,
               "secondary-field": 85, "breadth-field": 90,
               "free-electives": 95}
GROUP_KIND_ORDER = {"core": 35, "major": 65, "elective": 95}


def load_program(base_dir, program_id, catalog_year):
    """Load static/data/requirements/<programId>-<catalogYear>.json or None."""
    path = os.path.join(base_dir, "static", "data", "requirements",
                        "%s-%s.json" % (program_id, catalog_year))
    if not os.path.isfile(path):
        return None
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def list_programs(base_dir):
    """Metadata for every requirements data file, sorted for UI display.

    Returns [{programId, degree, major, school, catalogYear,
    totalCredits, verified, sourceUrl}] — one entry per program-year.
    Unreadable files are skipped rather than breaking the planner page.
    """
    folder = os.path.join(base_dir, "static", "data", "requirements")
    programs = []
    if not os.path.isdir(folder):
        return programs
    for name in sorted(os.listdir(folder)):
        if not name.endswith(".json"):
            continue
        try:
            with open(os.path.join(folder, name), encoding="utf-8") as f:
                prog = json.load(f)
        except (OSError, ValueError):
            continue
        if not prog.get("programId") or not prog.get("catalogYear"):
            continue
        programs.append({
            "programId": prog["programId"],
            "degree": prog.get("degree"),
            "major": prog.get("major"),
            "school": prog.get("school"),
            "catalogYear": prog["catalogYear"],
            "totalCredits": prog.get("totalCredits"),
            "verified": bool(prog.get("verified")),
            "sourceUrl": prog.get("sourceUrl"),
        })
    programs.sort(key=lambda p: (p["major"] or "", p["degree"] or "",
                                 p["catalogYear"]))
    return programs


def validate_program(program, catalog_ids=None):
    """Return (errors, warnings) for a program dict. Pure; no I/O."""
    errors, warnings = [], []
    if not program or not isinstance(program, dict):
        return ["program is not an object"], warnings
    for field in ("programId", "degree", "major", "catalogYear",
                  "totalCredits", "sourceUrl", "groups"):
        if field not in program:
            errors.append("missing field: %s" % field)
    groups = program.get("groups") or []
    group_sum = sum(g.get("creditsRequired", 0) for g in groups)
    if group_sum != program.get("totalCredits"):
        errors.append("group credits sum %s != totalCredits %s"
                      % (group_sum, program.get("totalCredits")))
    seen_specific = {}
    for group in groups:
        gid = group.get("id", "?")
        items = group.get("items") or []
        if group.get("kind") == "core":
            comp_sum = sum(c.get("creditsRequired", 0)
                           for c in group.get("components") or [])
            if comp_sum != group.get("creditsRequired"):
                errors.append("core components sum %s != %s"
                              % (comp_sum, group.get("creditsRequired")))
            bucket_sum = sum(i.get("credits", 0) for i in items)
            satisfied = sum(s.get("credits", 0)
                            for s in group.get("satisfiedByMajorCourses") or [])
            if bucket_sum + satisfied != group.get("creditsRequired"):
                errors.append("core buckets %s + satisfied-by-major %s != %s"
                              % (bucket_sum, satisfied,
                                 group.get("creditsRequired")))
            continue
        # Non-core group: item credits minus core overlap = creditsRequired.
        net = 0
        for item in items:
            kind = item.get("kind")
            if kind == "course":
                code = item.get("course")
                if code in seen_specific:
                    errors.append("duplicate specific course %s (%s, %s)"
                                  % (code, seen_specific[code], gid))
                seen_specific[code] = gid
                if catalog_ids is not None and code not in catalog_ids:
                    warnings.append("course %s not in catalog data" % code)
                net += item.get("credits", 0) - item.get("coreOverlapCredits", 0)
            elif kind == "choiceSequence":
                options = item.get("options") or []
                if len(options) < 2 or any(not o for o in options):
                    errors.append("choiceSequence %s needs 2+ non-empty options"
                                  % item.get("id"))
                net += item.get("credits", 0) - item.get("coreOverlapCredits", 0)
            elif kind == "bucket":
                if item.get("credits", 0) <= 0:
                    errors.append("bucket %s has non-positive credits"
                                  % item.get("id"))
                net += item.get("credits", 0)
            else:
                errors.append("unknown item kind %r in %s" % (kind, gid))
        if net != group.get("creditsRequired"):
            errors.append("group %s net credits %s != creditsRequired %s"
                          % (gid, net, group.get("creditsRequired")))
    return errors, warnings


def _unit_priority(unit):
    if unit.get("courseId") in SUGGESTED_ORDER:
        return SUGGESTED_ORDER[unit["courseId"]]
    return GROUP_ORDER.get(unit.get("groupId"),
                           GROUP_KIND_ORDER.get(unit.get("groupKind"), 65))


def expand_units(program):
    """Flatten program groups into schedulable units (degree credits once)."""
    units = []
    for group in program.get("groups") or []:
        gid = group["id"]
        for item in group.get("items") or []:
            kind = item.get("kind")
            if kind == "course":
                units.append({
                    "unitId": item["course"], "groupId": gid, "groupKind": group.get("kind"), "kind": "course",
                    "courseId": item["course"], "title": item.get("title", item["course"]),
                    "credits": item["credits"], "choice": False, "options": [],
                    "corequisiteOf": item.get("corequisiteOf"),
                    "coreOverlapCredits": item.get("coreOverlapCredits", 0),
                })
            elif kind == "choiceSequence":
                # Default to the first sequence; alternatives satisfy it too.
                default = item["options"][0]
                _credits = [(item.get("optionCredits") or {}).get(c, 3)
                            for c in default]
                _overlap_total = item.get("coreOverlapCredits", 0)
                _alloc, _remainders = [], []
                for _cr in _credits:
                    _exact = _overlap_total * _cr / max(1, item.get("credits", 1))
                    _alloc.append(int(_exact))
                    _remainders.append(_exact - int(_exact))
                for _i in sorted(range(len(default)),
                                 key=lambda i: -_remainders[i]):
                    if sum(_alloc) >= _overlap_total:
                        break
                    _alloc[_i] += 1
                for idx, code in enumerate(default):
                    units.append({
                        "unitId": "%s-%d" % (item["id"], idx + 1),
                        "groupId": gid, "groupKind": group.get("kind"), "kind": "choiceSequence",
                        "courseId": code,
                        "title": (item.get("optionTitles") or {}).get(code, code),
                        "credits": (item.get("optionCredits") or {}).get(code, 3),
                        "choice": True,
                        "options": [seq[idx] for seq in item["options"]
                                    if idx < len(seq)],
                        "sequenceId": item["id"],
                        "coreOverlapCredits": _alloc[idx],
                    })
            elif kind == "bucket":
                units.append({
                    "unitId": item["id"], "groupId": gid, "groupKind": group.get("kind"), "kind": "bucket",
                    "courseId": item.get("defaultCourse") or "",
                    "title": item.get("title", item["id"]),
                    "credits": item["credits"], "choice": True,
                    "options": item.get("options") or [],
                    "choiceLabel": item.get("choiceLabel", "Choose a course"),
                })
    units.sort(key=_unit_priority)
    return units


def _norm(ids):
    return {str(c).strip().upper() for c in (ids or []) if str(c).strip()}


def _term_is_summer(start_term, index, include_summers):
    # Mirror static/terms.js sequence: FA -> SP -> (SU) -> FA ...
    seasons = []
    cur = start_term or "2026FA"
    for _ in range(index + 1):
        seasons.append(cur[-2:])
        year, season = int(cur[:4]), cur[-2:]
        if season == "FA":
            cur = "%dSP" % (year + 1)
        elif season == "SP":
            cur = "%dSU" % year if include_summers else "%dFA" % year
        else:
            cur = "%dFA" % year
    return seasons[index] == "SU"


def generate_pathway(program, catalog, completed=None, transfer=None,
                     semester_limits=None, default_limit=15,
                     finish_early=False, start_term="2026FA",
                     include_summers=False, max_terms=14):
    """Greedy prereq-aware scheduling of requirement units into terms.

    Returns {roadmap, progress, unscheduled, totalPlannedCredits}.
    roadmap terms: {courses:[{id,title,credits,prereqs,groupId,slotId,
    choice,options,completed}], credits}. Choice slots keep id='' until the
    student picks (defaultCourse pre-fills id but stays choice=True).
    """
    catalog = catalog or {}
    done = _norm(completed) | _norm(transfer)
    units = expand_units(program)
    unit_ids = {u["courseId"] for u in units if u["courseId"]}
    option_ids = {o for u in units for o in u["options"]}

    # A unit is already satisfied if its course (or a choice alternative)
    # is completed/transferred.
    remaining, satisfied = [], []
    for unit in units:
        candidates = set(unit["options"]) | ({unit["courseId"]} if unit["courseId"] else set())
        if candidates & done:
            satisfied.append(unit)
        else:
            remaining.append(unit)

    limits = list(semester_limits or [])
    term_cap = 7 if finish_early else max_terms
    scheduled = [[] for _ in range(term_cap)]
    sem_credits = [0] * term_cap
    course_sem = {c: -1 for c in done}

    def prereqs_met(unit, sem_idx):
        course_id = unit["courseId"]
        if not course_id:
            return True  # unfilled choice slot: no prereqs until chosen
        for clause in (catalog.get(course_id) or {}).get("prereqs") or []:
            options = clause if isinstance(clause, list) else [clause]
            if any(p in course_sem and course_sem[p] < sem_idx for p in options):
                continue
            # A prerequisite that is merely the alternative choice for this
            # same slot (e.g. MATH 2417 for a MATH 2414 calculus slot) does
            # not block scheduling the default choice.
            if any(p in unit["options"] and p != course_id for p in options):
                continue
            # Corequisite lecture scheduled this same term satisfies the lab.
            if unit.get("corequisiteOf") in options and \
                    course_sem.get(unit["corequisiteOf"]) == sem_idx:
                continue
            if any(p in unit_ids or p in option_ids for p in options):
                return False
            # Clause with no in-plan option: not enforceable here.
        return True

    for sem_idx in range(term_cap):
        if not remaining:
            break
        limit = limits[sem_idx] if sem_idx < len(limits) and limits[sem_idx] else default_limit
        if include_summers and _term_is_summer(start_term, sem_idx, True):
            limit = min(limit, 12)
        if limit <= 0:
            continue
        while True:
            available = [u for u in remaining if prereqs_met(u, sem_idx)]
            available.sort(key=_unit_priority)
            placed = None
            for unit in available:
                if sem_credits[sem_idx] + unit["credits"] <= limit:
                    placed = unit
                    break
            if placed is None:
                break
            scheduled[sem_idx].append(placed)
            sem_credits[sem_idx] += placed["credits"]
            if placed["courseId"]:
                course_sem[placed["courseId"]] = sem_idx
            remaining.remove(placed)

    # Trim trailing empty terms (keep at least one).
    last = max([i for i, t in enumerate(scheduled) if t] + [0])
    roadmap = []
    for sem_idx in range(last + 1):
        courses = []
        for unit in scheduled[sem_idx]:
            data = catalog.get(unit["courseId"]) or {}
            courses.append({
                "id": unit["courseId"],
                "title": data.get("title") or unit["title"],
                "credits": unit["credits"],
                "prereqs": data.get("prereqs") or [],
                "groupId": unit["groupId"],
                "slotId": unit["unitId"],
                "choice": unit["choice"],
                "options": unit["options"],
                "choiceLabel": unit.get("choiceLabel", ""),
                "corequisiteOf": unit.get("corequisiteOf"),
                "groupKind": unit.get("groupKind"),
                "completed": False,
            })
        roadmap.append({"courses": courses, "credits": sem_credits[sem_idx]})

    progress = []
    for group in program.get("groups") or []:
        gid = group["id"]
        done_cr = sum(u["credits"] - u.get("coreOverlapCredits", 0) for u in satisfied if u["groupId"] == gid)
        planned_cr = sum(u["credits"] - u.get("coreOverlapCredits", 0) for t in scheduled for u in t
                         if u["groupId"] == gid)
        # Core group: core bucket units plus the core-overlap portion of
        # satisfied/planned major units (counted once toward the degree).
        if gid == "core":
            done_cr = sum(u["credits"] for u in satisfied
                          if u["groupId"] == "core")
            planned_cr = sum(u["credits"] for t in scheduled for u in t
                             if u["groupId"] == "core")
            done_cr += sum(u.get("coreOverlapCredits", 0) for u in satisfied
                           if u["groupId"] != "core")
            planned_cr += sum(u.get("coreOverlapCredits", 0)
                              for t in scheduled for u in t
                              if u["groupId"] != "core")
        progress.append({
            "groupId": gid, "name": group.get("name", gid),
            "creditsRequired": group.get("creditsRequired", 0),
            "completedCredits": done_cr, "plannedCredits": planned_cr,
            "remainingCredits": max(0, group.get("creditsRequired", 0)
                                    - done_cr - planned_cr),
        })

    return {
        "roadmap": roadmap,
        "progress": progress,
        "unscheduled": [u["unitId"] for u in remaining],
        "totalPlannedCredits": sum(sem_credits),
    }
