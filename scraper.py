"""
scraper.py

Scrapes UTD undergraduate course data from the catalog index and uploads
all extracted courses to Firestore collection `courses`.

Usage:
  python scraper.py

Requirements:
  pip install requests beautifulsoup4 firebase-admin

This script also ensures `.gitignore` exists and contains `firebase-key.json`.
"""

import argparse
import json
import logging
import os
import re
import time
from typing import List, Dict, Optional

import requests
from bs4 import BeautifulSoup

try:
    import firebase_admin
    from firebase_admin import credentials, firestore
except ImportError:
    firebase_admin = None
    credentials = None
    firestore = None

logging.basicConfig(level=logging.INFO, format="%(levelname)s: %(message)s")

ROOT_DIR = os.path.dirname(os.path.abspath(__file__))
MAIN_INDEX_URL = "https://catalog.utdallas.edu/2025/undergraduate/courses"
BASE_URL = "https://catalog.utdallas.edu"
GITIGNORE_NAME = ".gitignore"
FIREBASE_KEY_NAME = "firebase-key.json"

COURSE_CODE_RE = re.compile(r"\b([A-Z]{2,5})\s*-?\s*(\d{3,4})\b")
CREDIT_RE = re.compile(r"(\d+)\s*(?:-\s*\d+)?\s*(?:semester\s*)?(?:credit|credit hour|credit hours)", re.IGNORECASE)
SUBJECT_LINK_RE = re.compile(r"^/2025/undergraduate/courses/([A-Za-z]{2,5})$")
SUBJECT_TEXT_RE = re.compile(r"^[A-Z]{2,5}$")


def ensure_gitignore() -> None:
    gitignore_path = os.path.join(ROOT_DIR, GITIGNORE_NAME)
    if not os.path.exists(gitignore_path):
        with open(gitignore_path, "w", encoding="utf-8") as f:
            f.write(f"# Local ignores\n{FIREBASE_KEY_NAME}\n")
        logging.info("Created %s and added %s", GITIGNORE_NAME, FIREBASE_KEY_NAME)
        return

    with open(gitignore_path, "r", encoding="utf-8") as f:
        lines = [line.rstrip("\n") for line in f]

    if FIREBASE_KEY_NAME not in lines:
        if lines and lines[-1].strip() != "":
            lines.append("")
        lines.append(FIREBASE_KEY_NAME)
        with open(gitignore_path, "w", encoding="utf-8") as f:
            f.write("\n".join(lines) + "\n")
        logging.info("Added %s to %s", FIREBASE_KEY_NAME, GITIGNORE_NAME)
    else:
        logging.info("%s already contains %s", GITIGNORE_NAME, FIREBASE_KEY_NAME)


def fetch_soup(url: str, session: requests.Session) -> BeautifulSoup:
    response = session.get(url, timeout=30)
    response.raise_for_status()
    return BeautifulSoup(response.text, "html.parser")


def find_subject_urls(session: requests.Session) -> List[str]:
    logging.info("Fetching subject index page: %s", MAIN_INDEX_URL)
    soup = fetch_soup(MAIN_INDEX_URL, session)
    subject_urls = set()

    for a in soup.find_all("a", href=True):
        text = a.get_text(" ", strip=True).strip()
        href = a["href"].strip()
        if SUBJECT_TEXT_RE.fullmatch(text) and SUBJECT_LINK_RE.fullmatch(href):
            subject_urls.add(requests.compat.urljoin(BASE_URL, href))

    logging.info("Found %d subject pages", len(subject_urls))
    return sorted(subject_urls)


def extract_prereqs(text: str) -> List[List[str]]:
    match = re.search(r"Prerequisite[s]?:\s*(.*?)(?=(?:Corequisite|Co-requisite|Prerequisite[s]?:|Note:|$))", text, re.IGNORECASE | re.DOTALL)
    prereq_text = match.group(1) if match else ""
    if not prereq_text.strip():
        return []

    # Normalize whitespace and strip cross-listing notices
    prereq_text = re.sub(r"\s+", " ", prereq_text)
    prereq_text = re.sub(r"\(\s*Same\s+as\s+[^)]+\)", "", prereq_text, flags=re.IGNORECASE)
    prereq_text = re.sub(r"\(\s*Cross-listed\s+with\s+[^)]+\)", "", prereq_text, flags=re.IGNORECASE)

    # Helper to split by conjunctions outside of parentheses
    depth = 0
    parts = []
    current = []
    i = 0
    n = len(prereq_text)
    while i < n:
        char = prereq_text[i]
        if char == '(':
            depth += 1
            current.append(char)
            i += 1
        elif char == ')':
            depth -= 1
            current.append(char)
            i += 1
        elif depth == 0:
            if prereq_text[i:i+5].lower() == ' and ':
                parts.append("".join(current))
                current = []
                i += 5
            elif prereq_text[i:i+6].lower() == ', and ':
                parts.append("".join(current))
                current = []
                i += 6
            elif char == ';':
                parts.append("".join(current))
                current = []
                i += 1
            elif char == '&':
                parts.append("".join(current))
                current = []
                i += 1
            else:
                current.append(char)
                i += 1
        else:
            current.append(char)
            i += 1
    if current:
        parts.append("".join(current))

    clauses = [p.strip() for p in parts if p.strip()]
    result = []
    
    for clause in clauses:
        # If clause doesn't contain 'or' (case-insensitive, word boundary), split it by commas
        if not re.search(r"\bor\b", clause, re.IGNORECASE):
            subparts = [sp.strip() for sp in clause.split(",") if sp.strip()]
        else:
            subparts = [clause]

        for subpart in subparts:
            codes = COURSE_CODE_RE.findall(subpart)
            clause_courses = []
            seen = set()
            for s, num in codes:
                cid = f"{s.upper()}{num}"
                if cid not in seen:
                    clause_courses.append(cid)
                    seen.add(cid)
            if clause_courses:
                result.append(clause_courses)

    return result


def extract_course_data(record_text: str) -> Optional[Dict[str, object]]:
    record_text = re.sub(r"\s+", " ", record_text).strip()
    code_match = COURSE_CODE_RE.search(record_text)
    if not code_match:
        return None

    subject, number = code_match.groups()
    course_id = f"{subject.upper()}{number}"
    remainder = record_text[code_match.end():].strip()

    title_match = re.match(r"[-–—:\s]*([^()\d]+?)(?:\(|\d+\s*(?:-\s*\d+)?\s*(?:semester\s*)?(?:credit|credit hour|credit hours)|$)", remainder)
    title = title_match.group(1).strip(" .,-–—:") if title_match else ""
    if not title:
        title = remainder.split("(", 1)[0].strip(" .,-–—:")

    credits = 0
    credit_match = CREDIT_RE.search(remainder) or CREDIT_RE.search(record_text)
    if credit_match:
        try:
            credits = int(credit_match.group(1))
        except ValueError:
            credits = 0

    prereqs = extract_prereqs(record_text)
    # Filter out course self-reference to avoid circular dependency
    prereqs = [[c for c in clause if c != course_id] for clause in prereqs]
    prereqs = [clause for clause in prereqs if clause]
    # Serialize as flat list of comma-joined strings for Firestore compatibility (nested arrays are not allowed)
    serialized_prereqs = [",".join(clause) for clause in prereqs]

    return {
        "id": course_id,
        "subject": subject.upper(),
        "title": title,
        "credits": credits,
        "prereqs": serialized_prereqs,
    }


def parse_subject_page(subject_url: str, session: requests.Session) -> List[Dict[str, object]]:
    logging.info("Fetching subject page: %s", subject_url)
    soup = fetch_soup(subject_url, session)
    courses: List[Dict[str, object]] = []
    seen_ids = set()

    for a in soup.find_all("a", href=True):
        link_text = a.get_text(" ", strip=True)
        if not COURSE_CODE_RE.match(link_text):
            continue

        block = a
        while block and block.name not in ("p", "div"):
            block = block.parent
        if not block:
            continue

        record_text = block.get_text(" ", strip=True)
        course = extract_course_data(record_text)
        if not course or course["id"] in seen_ids:
            continue

        seen_ids.add(course["id"])
        courses.append(course)

    logging.info("Parsed %d courses from %s", len(courses), subject_url)
    return courses


def init_firestore(key_path: str):
    if firebase_admin is None:
        raise RuntimeError("firebase_admin package is not installed")
    if not os.path.isfile(key_path):
        raise FileNotFoundError(f"Firebase key file not found: {key_path}")
    if not getattr(firebase_admin, "_apps", None):
        cred = credentials.Certificate(key_path)
        firebase_admin.initialize_app(cred)
    return firestore.client()


def save_local_json(courses: List[Dict[str, object]], path: str) -> None:
    output = {
        course["id"]: {
            "title": course["title"],
            "subject": course["subject"],
            "credits": course["credits"],
            "prereqs": course["prereqs"],
        }
        for course in courses
    }
    with open(path, "w", encoding="utf-8") as f:
        json.dump(output, f, indent=2, ensure_ascii=False)
    logging.info("Saved %d courses to %s", len(output), path)


def upload_to_firestore(courses: List[Dict[str, object]], key_path: str) -> None:
    db = init_firestore(key_path)
    failures = []
    for course in courses:
        payload = {
            "title": course["title"],
            "subject": course["subject"],
            "credits": course["credits"],
            "prereqs": course["prereqs"],
        }
        try:
            db.collection("courses").document(course["id"]).set(payload)
            logging.info("Uploaded %s", course["id"])
        except Exception as exc:
            logging.error("Failed to upload %s: %s", course["id"], exc)
            failures.append(course["id"])
    logging.info("Upload finished: %d succeeded, %d failed", len(courses) - len(failures), len(failures))
    if failures:
        logging.warning("Upload failures: %s", ", ".join(failures))


def main() -> None:
    parser = argparse.ArgumentParser(description="Scrape UTD undergraduate courses and upload to Firestore")
    parser.add_argument("--key", default=os.path.join(ROOT_DIR, FIREBASE_KEY_NAME), help="Path to Firebase service account JSON")
    parser.add_argument("--sleep", type=float, default=1.0, help="Seconds to sleep between subject page requests")
    parser.add_argument("--dry-run", action="store_true", help="Parse courses without uploading to Firestore")
    parser.add_argument("--limit", type=int, default=0, help="Limit number of subject pages to fetch (0 = all)")
    args = parser.parse_args()

    ensure_gitignore()

    session = requests.Session()
    try:
        subject_urls = find_subject_urls(session)
    except Exception as exc:
        logging.error("Unable to fetch course index: %s", exc)
        return

    if args.limit > 0:
        subject_urls = subject_urls[: args.limit]

    all_courses: List[Dict[str, object]] = []
    seen_ids = set()
    for subject_url in subject_urls:
        try:
            courses = parse_subject_page(subject_url, session)
        except Exception as exc:
            logging.warning("Skipping %s because of error: %s", subject_url, exc)
            continue

        for course in courses:
            if course["id"] in seen_ids:
                continue
            seen_ids.add(course["id"])
            all_courses.append(course)

        time.sleep(max(0.1, args.sleep))

    if not all_courses:
        logging.error("No courses extracted")
        return

    save_local_json(all_courses, os.path.join(ROOT_DIR, "courses_export.json"))

    if args.dry_run:
        logging.info("Dry run complete; skipping Firestore upload")
        if firebase_admin is None:
            logging.warning("Install firebase-admin to enable upload")
        return

    try:
        upload_to_firestore(all_courses, args.key)
    except Exception as exc:
        logging.error("Failed to upload courses: %s", exc)
        logging.info("Saved parsed course data to courses_export.json")


if __name__ == "__main__":
    main()
