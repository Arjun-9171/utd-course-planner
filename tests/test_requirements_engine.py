"""Standalone tests for requirements data + pathway generation.

Run: python3 -m unittest tests.test_requirements_engine (from repo root)
or:  python3 tests/test_requirements_engine.py
Authored Dec 25, 2026. Uses only the committed requirements JSON and a
small synthetic catalog; never the live Flask app.
"""
import json
import os
import sys
import unittest

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, ROOT)

from requirements_engine import (  # noqa: E402
    expand_units, generate_pathway, load_program, validate_program,
)


def program(year):
    p = load_program(ROOT, "bs-computer-science", year)
    assert p is not None, "missing CS %s requirements" % year
    return p


class TestData(unittest.TestCase):
    def test_both_years_validate_and_total_124(self):
        for year in (2025, 2026):
            p = program(year)
            errors, _ = validate_program(p)
            self.assertEqual(errors, [], "%s: %s" % (year, errors))
            self.assertEqual(p["totalCredits"], 124)
            self.assertTrue(p["verified"])
            self.assertIn("catalog.utdallas.edu/%d" % year, p["sourceUrl"])

    def test_2025_vs_2026_differences(self):
        units25 = {u["courseId"] for u in expand_units(program(2025))}
        units26 = {u["courseId"] for u in expand_units(program(2026))}
        self.assertIn("CS1200", units25)
        self.assertNotIn("ECS1210", units25)
        self.assertIn("ECS1210", units26)
        self.assertNotIn("CS1200", units26)
        for code in ("CS3162", "CS4141", "PHYS2325", "PHYS2326",
                     "PHYS2125", "PHYS2126"):
            self.assertIn(code, units25)
            self.assertIn(code, units26)
        g25 = {g["id"]: g["creditsRequired"] for g in program(2025)["groups"]}
        g26 = {g["id"]: g["creditsRequired"] for g in program(2026)["groups"]}
        self.assertEqual((g25["major-technical-electives"], g25["free-electives"]), (12, 10))
        self.assertEqual((g26["major-technical-electives"], g26["free-electives"]), (9, 13))
        self.assertIsNone(program(2025)["rules"]["majorMinGrade"])
        self.assertEqual(program(2026)["rules"]["majorMinGrade"], "C")

    def test_units_sum_to_degree_total(self):
        for year in (2025, 2026):
            total = sum(u["credits"] for u in expand_units(program(year)))
            self.assertEqual(total, 124, year)

    def test_validator_flags_missing_catalog_course(self):
        _, warnings = validate_program(program(2026), catalog_ids=set())
        self.assertTrue(any("CS3345" in w for w in warnings))


CATALOG = {
    "CS1436": {"title": "Programming Fundamentals", "credits": 4, "prereqs": []},
    "CS1337": {"title": "Computer Science I", "credits": 3, "prereqs": [["CS1436"]]},
    "CS2336": {"title": "Computer Science II", "credits": 3, "prereqs": [["CS1337"]]},
    "CS3345": {"title": "Data Structures", "credits": 3, "prereqs": [["CS2336"]]},
    "PHYS2325": {"title": "Mechanics", "credits": 3, "prereqs": [["MATH2414", "MATH2419"]]},
    "PHYS2125": {"title": "Physics Laboratory I", "credits": 1, "prereqs": [["PHYS2325"]]},
    "MATH2414": {"title": "Integral Calculus", "credits": 4, "prereqs": [["MATH2413", "MATH2417"]]},
}


class TestPathway(unittest.TestCase):
    def test_full_pathway_2026(self):
        result = generate_pathway(program(2026), CATALOG,
                                  semester_limits=[16] * 8, default_limit=16,
                                  start_term="2026FA")
        self.assertEqual(result["unscheduled"], [])
        self.assertEqual(result["totalPlannedCredits"], 124)
        for term in result["roadmap"]:
            self.assertLessEqual(term["credits"], 16)
        progress = {p["groupId"]: p for p in result["progress"]}
        self.assertEqual(progress["core"]["plannedCredits"], 42)
        self.assertEqual(progress["major-preparatory"]["plannedCredits"], 24)
        self.assertEqual(progress["major-core"]["plannedCredits"], 36)
        self.assertEqual(progress["free-electives"]["plannedCredits"], 13)

    def test_prereq_order_and_coreq_lab(self):
        result = generate_pathway(program(2026), CATALOG,
                                  semester_limits=[19] * 8, default_limit=19,
                                  start_term="2026FA")
        term_of = {}
        for i, term in enumerate(result["roadmap"]):
            for c in term["courses"]:
                if c["id"]:
                    term_of[c["id"]] = i
        self.assertLess(term_of["CS1436"], term_of["CS1337"])
        self.assertLess(term_of["CS1337"], term_of["CS2336"])
        self.assertLess(term_of["CS2336"], term_of["CS3345"])
        self.assertEqual(term_of["PHYS2125"], term_of["PHYS2325"])  # coreq

    def test_completed_and_transfer_excluded_with_equivalence(self):
        result = generate_pathway(
            program(2026), CATALOG,
            completed=["CS1436", "RHET1302"],
            transfer=["MATH2417", "MATH2419"],  # alt calculus sequence
            semester_limits=[16] * 8, default_limit=16, start_term="2026FA")
        planned_ids = {c["id"] for t in result["roadmap"] for c in t["courses"]}
        self.assertNotIn("CS1436", planned_ids)
        self.assertNotIn("MATH2413", planned_ids)
        self.assertNotIn("MATH2414", planned_ids)
        self.assertEqual(result["unscheduled"], [])

    def test_credit_limits_and_summers(self):
        tight = generate_pathway(program(2026), CATALOG,
                                 semester_limits=[12] * 8, default_limit=12,
                                 start_term="2026FA", include_summers=True)
        for i, term in enumerate(tight["roadmap"]):
            self.assertLessEqual(term["credits"], 12)
        self.assertEqual(tight["unscheduled"], [])

    def test_choice_slots_have_options_and_no_fake_id(self):
        result = generate_pathway(program(2026), CATALOG,
                                  semester_limits=[16] * 8, default_limit=16,
                                  start_term="2026FA")
        slots = [c for t in result["roadmap"] for c in t["courses"] if c["choice"]]
        self.assertTrue(slots)
        tech = [c for c in slots if c["groupId"] == "major-technical-electives"]
        self.assertEqual(len(tech), 3)  # 9 SCH in 2026
        self.assertTrue(all(c["options"] for c in tech))
        self.assertTrue(all(c["id"] == "" for c in tech))


if __name__ == "__main__":
    unittest.main()
