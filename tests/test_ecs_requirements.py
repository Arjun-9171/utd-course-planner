"""Standalone tests for Phase 4 ECS requirements data + pathways.

Run: python3 tests/test_ecs_requirements.py (from repo root)
Authored Dec 25, 2026. Uses only committed requirements JSON and a small
synthetic catalog; never the live Flask app.
"""
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from requirements_engine import (  # noqa: E402
    expand_units, generate_pathway, list_programs, load_program,
    validate_program,
)

# programId -> {catalogYear: totalCredits}; CS verified in Phase 3.
EXPECTED = {
    "ba-engineering": {2026: 120},
    "bs-biomedical-engineering": {2025: 128, 2026: 128},
    "bs-computational-and-geospatial-science": {2025: 120, 2026: 120},
    "bs-computer-engineering": {2025: 126, 2026: 126},
    "bs-computer-science": {2025: 124, 2026: 124},
    "bs-cybersecurity-technology-and-policy": {2026: 120},
    "bs-data-science": {2025: 120, 2026: 120},
    "bs-electrical-engineering": {2025: 128, 2026: 128},
    "bs-materials-science-and-engineering": {2026: 120},
    "bs-mechanical-engineering": {2025: 127, 2026: 127},
    "bs-software-engineering": {2025: 123, 2026: 123},
    "bs-systems-engineering": {2025: 120, 2026: 120},
}

# Synthetic prereq chains (authored) to check ordering where both courses
# are scheduled by a program's pathway.
CATALOG = {
    "MATH2413": {"title": "Differential Calculus", "credits": 4, "prereqs": []},
    "MATH2414": {"title": "Integral Calculus", "credits": 4,
                 "prereqs": [["MATH2413", "MATH2417"]]},
    "MATH2417": {"title": "Calculus I", "credits": 4, "prereqs": []},
    "MATH2419": {"title": "Calculus II", "credits": 4,
                 "prereqs": [["MATH2414", "MATH2417"]]},
    "PHYS2325": {"title": "Mechanics", "credits": 3,
                 "prereqs": [["MATH2414", "MATH2419"]]},
    "PHYS2125": {"title": "Physics Laboratory I", "credits": 1,
                 "prereqs": [["PHYS2325"]]},
    "CS1436": {"title": "Programming Fundamentals", "credits": 4, "prereqs": []},
    "CS1337": {"title": "Computer Science I", "credits": 3,
               "prereqs": [["CS1436"]]},
}


def all_programs():
    for program_id, years in EXPECTED.items():
        for year, total in years.items():
            prog = load_program(ROOT, program_id, year)
            assert prog is not None, "missing %s %s" % (program_id, year)
            yield program_id, year, total, prog


class TestEcsData(unittest.TestCase):
    def test_every_ecs_program_year_present_and_verified(self):
        listed = {(p["programId"], p["catalogYear"])
                  for p in list_programs(ROOT)}
        for program_id, years in EXPECTED.items():
            for year in years:
                self.assertIn((program_id, year), listed)
        # New 2026 programs must not appear in the 2025 catalog.
        for program_id in ("ba-engineering",
                           "bs-cybersecurity-technology-and-policy",
                           "bs-materials-science-and-engineering"):
            self.assertNotIn((program_id, 2025), listed)
            self.assertIsNone(load_program(ROOT, program_id, 2025))

    def test_all_validate_and_reconcile(self):
        for program_id, year, total, prog in all_programs():
            errors, _ = validate_program(prog)
            self.assertEqual(errors, [], "%s %s: %s" % (program_id, year, errors))
            self.assertEqual(prog["totalCredits"], total, program_id)
            self.assertTrue(prog["verified"], program_id)
            self.assertIn("catalog.utdallas.edu", prog["sourceUrl"])
            self.assertEqual(
                sum(u["credits"] for u in expand_units(prog)), total,
                "%s %s unit credits" % (program_id, year))
            self.assertEqual(
                sum(g["creditsRequired"] for g in prog["groups"]), total,
                "%s %s group credits" % (program_id, year))


class TestEcsPathways(unittest.TestCase):
    def test_pathway_smoke_every_program(self):
        for program_id, year, total, prog in all_programs():
            for limit in (15, 18):
                result = generate_pathway(
                    prog, CATALOG, semester_limits=[limit] * 14,
                    default_limit=limit, start_term="%dFA" % year)
                self.assertEqual(result["unscheduled"], [],
                                 "%s %s limit %d" % (program_id, year, limit))
                self.assertEqual(result["totalPlannedCredits"], total,
                                 "%s %s" % (program_id, year))
                for term in result["roadmap"]:
                    self.assertLessEqual(term["credits"], limit)
                for group in result["progress"]:
                    self.assertEqual(group["remainingCredits"], 0,
                                     "%s %s %s" % (program_id, year,
                                                    group["groupId"]))
                    self.assertEqual(group["plannedCredits"],
                                     group["creditsRequired"],
                                     "%s %s %s" % (program_id, year,
                                                    group["groupId"]))

    def test_prereq_order_where_scheduled(self):
        for program_id, year, total, prog in all_programs():
            result = generate_pathway(
                prog, CATALOG, semester_limits=[18] * 14, default_limit=18,
                start_term="%dFA" % year)
            term_of = {}
            for i, term in enumerate(result["roadmap"]):
                for course in term["courses"]:
                    if course["id"]:
                        term_of[course["id"]] = i
            if "CS1436" in term_of and "CS1337" in term_of:
                self.assertLess(term_of["CS1436"], term_of["CS1337"],
                                program_id)
            if "PHYS2325" in term_of and "PHYS2125" in term_of:
                # Lab corequisite: same term or later, never before lecture.
                self.assertGreaterEqual(term_of["PHYS2125"],
                                        term_of["PHYS2325"], program_id)

    def test_start_term_and_summers(self):
        prog = load_program(ROOT, "bs-electrical-engineering", 2026)
        result = generate_pathway(
            prog, CATALOG, semester_limits=[15] * 14, default_limit=15,
            start_term="2026FA", include_summers=True)
        self.assertEqual(result["unscheduled"], [])
        self.assertEqual(result["totalPlannedCredits"], 128)


if __name__ == "__main__":
    unittest.main()
