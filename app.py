from flask import Flask, render_template, request, jsonify

import os

from pathlib import Path



app = Flask(__name__)

try:
    from requirements_engine import (
        load_program, generate_pathway, validate_program, list_programs)
except Exception:  # requirements engine optional; legacy map remains fallback
    load_program = generate_pathway = validate_program = list_programs = None



# Load environment variables from a local .env file if present.

def load_env_file(env_path=".env"):

    path = Path(env_path)

    if not path.is_file():

        return

    with path.open() as f:

        for raw_line in f:

            line = raw_line.strip()

            if not line or line.startswith("#"):

                continue

            if "=" not in line:

                continue

            key, value = line.split("=", 1)

            os.environ.setdefault(key.strip(), value.strip().strip('"').strip("'"))



load_env_file()

try:
    import google.generativeai as genai
    if os.getenv("GEMINI_API_KEY"):
        genai.configure(api_key=os.getenv("GEMINI_API_KEY"))
except ImportError:
    genai = None

try:

    import firebase_admin

    from firebase_admin import credentials, firestore

except ImportError:

    firebase_admin = None



# Build Firebase web config from environment variables.

def get_firebase_config():

    return {

        "apiKey": os.getenv("FIREBASE_API_KEY", ""),

        "authDomain": os.getenv("FIREBASE_AUTH_DOMAIN", ""),

        "projectId": os.getenv("FIREBASE_PROJECT_ID", ""),

        "storageBucket": os.getenv("FIREBASE_STORAGE_BUCKET", ""),

        "messagingSenderId": os.getenv("FIREBASE_MESSAGING_SENDER_ID", ""),

        "appId": os.getenv("FIREBASE_APP_ID", ""),

        "measurementId": os.getenv("FIREBASE_MEASUREMENT_ID", "")

    }



# Initialize Firestore

try:

    if firebase_admin is None:

        raise RuntimeError("firebase_admin is not installed")



    service_account_path = os.getenv("GOOGLE_APPLICATION_CREDENTIALS") or os.getenv("FIREBASE_SERVICE_ACCOUNT") or "firebase-key.json"

    if not Path(service_account_path).is_file():

        raise FileNotFoundError(f"Firebase service account file not found: {service_account_path}")



    cred = credentials.Certificate(service_account_path)

    firebase_admin.initialize_app(cred)

    db = firestore.client()

    print("Successfully connected to Firestore!")

except Exception as e:

    print("Firebase unavailable. Running application using local UTD CS catalog.")

    print("Reason:", e)

    db = None



UTD_CS_CATALOG = {
    "RHET1302": {"title": "Rhetoric", "credits": 3, "prereqs": []},
    "ECS2390": {"title": "Professional and Technical Communication", "credits": 3, "prereqs": [["RHET1302"]]},
    "GOVT2305": {"title": "American National Government", "credits": 3, "prereqs": []},
    "GOVT2306": {"title": "State and Local Government", "credits": 3, "prereqs": []},
    "ECS1100": {"title": "Introduction to Engineering and Computer Science", "credits": 1, "prereqs": []},
    "CS1200": {"title": "Introduction to Computer Science and Software Engineering", "credits": 3, "prereqs": []},
    "ECS1210": {"title": "Foundations in Engineering and Computer Science", "credits": 2, "prereqs": []},
    "MATH2413": {"title": "Differential Calculus", "credits": 4, "prereqs": []},
    "MATH2414": {"title": "Integral Calculus", "credits": 4, "prereqs": [["MATH2413", "MATH2417"]]},
    "MATH2418": {"title": "Linear Algebra", "credits": 4, "prereqs": [["MATH2413", "MATH2417"]]},
    "PHYS2325": {"title": "Mechanics", "credits": 3, "prereqs": [["MATH2414", "MATH2419"]]},
    "PHYS2125": {"title": "Physics Laboratory I", "credits": 1, "prereqs": [["PHYS2325"]]},
    "PHYS2326": {"title": "Electromagnetism and Waves", "credits": 3, "prereqs": [["PHYS2325"], ["MATH2414", "MATH2419"]]},
    "PHYS2126": {"title": "Physics Laboratory II", "credits": 1, "prereqs": [["PHYS2326"]]},
    "CS1436": {"title": "Programming Fundamentals", "credits": 4, "prereqs": []},
    "CS1337": {"title": "Computer Science I", "credits": 3, "prereqs": [["CS1436", "CS1336"]]},
    "CS2336": {"title": "Computer Science II", "credits": 3, "prereqs": [["CS1337", "SE1337", "CE1337"]]},
    "CS2305": {"title": "Discrete Mathematics I", "credits": 3, "prereqs": []},
    "CS2340": {"title": "Computer Architecture", "credits": 3, "prereqs": [["CS1337", "SE1337", "CE1337"], ["CS2305", "CE2305"]]},
    "CS3341": {"title": "Probability & Statistics in Computer Science", "credits": 3, "prereqs": [["MATH1326", "MATH2414", "MATH2419"], ["MATH2418"], ["CS2305", "CE2305"]]},
    "CS3345": {"title": "Data Structures & Algorithms", "credits": 3, "prereqs": [["CS2336", "SE2336"], ["CS2305", "CE2305"]]},
    "CS3354": {"title": "Software Engineering", "credits": 3, "prereqs": [["CS2336", "SE2336"], ["CS2305", "CE2305"]]},
    "CS3377": {"title": "Systems Programming", "credits": 3, "prereqs": [["CS2336", "SE2336"]]},
    "CS4337": {"title": "Programming Language Paradigms", "credits": 3, "prereqs": [["CS3345", "SE3345"]]},
    "CS4341": {"title": "Digital Logic and Computer Design", "credits": 3, "prereqs": [["CS2340", "SE2340"]]},
    "CS4347": {"title": "Database Systems", "credits": 3, "prereqs": [["CS3345", "SE3345"]]},
    "CS4348": {"title": "Operating Systems Concepts", "credits": 3, "prereqs": [["CS2340", "SE2340"], ["CS3377", "SE3377"]]},
    "CS4349": {"title": "Advanced Algorithm Design", "credits": 3, "prereqs": [["CS3345", "SE3345"]]},
    "CS4384": {"title": "Automata Theory", "credits": 3, "prereqs": [["CS2305", "CE2305"]]},
    "CS4485": {"title": "Computer Science Project", "credits": 4, "prereqs": [["CS3345", "SE3345"], ["CS3354", "SE3354"]]},
    "COMP_AREA": {"title": "Component Area Option", "credits": 3, "prereqs": []},
    "LPC": {"title": "Language, Philosophy and Culture", "credits": 3, "prereqs": []},
    "CREATIVE_ARTS": {"title": "Creative Arts", "credits": 3, "prereqs": []},
    "AM_HISTORY": {"title": "American History", "credits": 6, "prereqs": []},
    "SOC_BEHAV": {"title": "Social and Behavioral Sciences", "credits": 3, "prereqs": []},
    "LIFE_PHYS": {"title": "Life and Physical Sciences", "credits": 3, "prereqs": []},
    "CS_TECH_ELECTIVE_1": {"title": "CS Technical Elective", "credits": 3, "prereqs": []},
    "CS_TECH_ELECTIVE_2": {"title": "CS Technical Elective", "credits": 3, "prereqs": []},
    "CS_TECH_ELECTIVE_3": {"title": "CS Technical Elective", "credits": 3, "prereqs": []},
    "FREE_ELECTIVES": {"title": "Free Electives (10 credit hours)", "credits": 10, "prereqs": []}
}

COURSE_MAPS = {
    "25-26": {
        "label": "UTD 2025-2026 Catalog",
        "terms": [
            ["RHET1302", "MATH2413", "ECS1100", "CS1436"],
            ["GOVT2305", "MATH2414", "CS1200", "CS1337"],
            ["GOVT2306", "PHYS2125", "CS2336", "LPC"],
            ["ECS2390", "MATH2418", "CS3345", "COMP_AREA"],
            ["LIFE_PHYS", "CS2340", "CS3377", "CREATIVE_ARTS"],
            ["CS3341", "CS4347", "CS4348", "AM_HISTORY"],
            ["CS4384", "CS4349", "CS4485", "SOC_BEHAV"],
            ["FREE_ELECTIVES", "CS_TECH_ELECTIVE_1", "CS_TECH_ELECTIVE_2", "CS_TECH_ELECTIVE_3"]
        ]
    },
    "26-27": {
        "label": "UTD 2026-2027 Catalog",
        "terms": [
            ["RHET1302", "MATH2413", "ECS1100", "CS1436"],
            ["GOVT2305", "MATH2414", "CS1200", "CS1337"],
            ["GOVT2306", "PHYS2125", "CS2336", "LPC"],
            ["ECS2390", "MATH2418", "CS3345", "COMP_AREA"],
            ["LIFE_PHYS", "CS2340", "CS3377", "CREATIVE_ARTS"],
            ["CS3341", "CS4347", "CS4348", "AM_HISTORY"],
            ["CS4384", "CS4349", "CS4485", "SOC_BEHAV"],
            ["FREE_ELECTIVES", "CS_TECH_ELECTIVE_1", "CS_TECH_ELECTIVE_2", "CS_TECH_ELECTIVE_3"]
        ]
    }
}



def load_courses():
    import copy

    def deserialize_prereqs(courses_dict):
        for cid, data in courses_dict.items():
            raw_prereqs = data.get("prereqs", [])
            data["prereqs"] = [
                clause.split(",") if isinstance(clause, str) else (clause if isinstance(clause, list) else [clause])
                for clause in raw_prereqs
            ]
        return courses_dict

    if not db:
        try:
            import json
            json_path = Path("courses_export.json")
            if json_path.is_file():
                with json_path.open(encoding="utf-8") as f:
                    return deserialize_prereqs(json.load(f))
        except Exception as e:
            print("Error loading local courses_export.json:", e)
        return deserialize_prereqs(copy.deepcopy(UTD_CS_CATALOG))

    try:
        courses = {}
        docs = db.collection("courses").stream()
        for doc in docs:
            courses[doc.id] = doc.to_dict()
        if courses:
            return deserialize_prereqs(courses)
        return deserialize_prereqs(copy.deepcopy(UTD_CS_CATALOG))
    except Exception:
        try:
            import json
            json_path = Path("courses_export.json")
            if json_path.is_file():
                with json_path.open(encoding="utf-8") as f:
                    return deserialize_prereqs(json.load(f))
        except Exception:
            pass
        return deserialize_prereqs(copy.deepcopy(UTD_CS_CATALOG))





def get_course_maps():

    catalog = load_courses()

    maps = {}

    for key, value in COURSE_MAPS.items():

        term_details = []

        for term in value["terms"]:

            term_details.append([

                {

                    "id": course_id,

                    "title": catalog.get(course_id, {}).get("title", course_id),

                    "credits": catalog.get(course_id, {}).get("credits", 3),

                    "prereqs": catalog.get(course_id, {}).get("prereqs", [])

                }

                for course_id in term

            ])

        maps[key] = {"label": value["label"], "terms": term_details}

    return maps



@app.route("/api/comethelp", methods=["POST"])
def comet_help():
    """Simple local AI-like analysis of a submitted schedule.

    Accepts JSON: { message: str, schedule: { semesters: [ { rows: [ { courseId, grade, overridePrereqs } ] } ] } }
    Returns: { reply: str }
    If GEMINI_API_KEY is provided in env, this endpoint can be extended to proxy to Gemini.
    """
    payload = request.get_json() or {}
    message = payload.get("message", "")
    schedule = payload.get("schedule") or {}
    catalog = load_courses()
    semester_limits = payload.get("semester_limits", [15]*8)
    completed = payload.get("completed", [])
    transfer = payload.get("transfer", [])
    selected_map = payload.get("selected_map", "25-26")

    # If Gemini is configured, use it
    api_key = os.getenv("GEMINI_API_KEY")
    if genai and api_key:
        try:
            genai.configure(api_key=api_key)
            
            # Format catalog and schedule for the model
            catalog_summary = {}
            for cid, info in catalog.items():
                catalog_summary[cid] = {
                    "title": info.get("title", ""),
                    "credits": info.get("credits", 3),
                    "prereqs": info.get("prereqs", [])
                }
            
            import json
            catalog_json = json.dumps(catalog_summary, indent=2)
            
            semesters_summary = []
            semesters = schedule.get("semesters", []) if isinstance(schedule, dict) else []
            for idx, sem in enumerate(semesters):
                courses_in_sem = []
                rows = sem.get("rows", [])
                for row in rows:
                    cid = (row.get("courseId") or "").strip().upper()
                    if cid:
                        grade = row.get("grade", "")
                        override = row.get("overridePrereqs", False)
                        courses_in_sem.append(f"{cid} (Grade/Transfer: '{grade}'" + (", Override Prereqs" if override else "") + ")")
                sem_str = f"Semester {idx+1}: " + (", ".join(courses_in_sem) if courses_in_sem else "Empty")
                semesters_summary.append(sem_str)
            schedule_str = "\n".join(semesters_summary)
            
            system_instruction = (
                "You are CometHelp, an academic advisor for Computer Science at the University of Texas at Dallas (UTD).\n"
                "Your role is to help students with their degree plan, schedules, and class selection based on the UTD Course Catalog.\n"
                "Strictly follow the degree rules:\n"
                "- Students must satisfy prerequisites before taking a class. Prerequisites are met if the prerequisite course is in the 'Completed Courses', 'Transfer/AP Credits', or taken in a prior semester with a passing grade (C or better, or marked as 'T').\n"
                "- If a course is taken in the same semester as its prerequisite, that is invalid (unless it's co-requisite, but assume strictly prior terms for prerequisites).\n"
                "- The standard credit load target is usually 15-18 credits per semester, up to a maximum (credit limits for each semester are provided).\n"
                "- If there are prerequisite violations, clearly point them out to the student and suggest how they can adjust their schedule.\n"
                "- Be encouraging, professional, and clear. Format your response using clean Markdown."
            )
            
            prompt = (
                f"=== UTD CS COURSE CATALOG (Course ID, title, credits, prerequisites) ===\n"
                f"{catalog_json}\n\n"
                f"=== DEGREE PLAN CATALOG YEAR ===\n"
                f"{selected_map}\n\n"
                f"=== COMPLETED COURSES (UTD) ===\n"
                f"{', '.join(completed) if completed else 'None'}\n\n"
                f"=== TRANSFER / AP CREDITS ===\n"
                f"{', '.join(transfer) if transfer else 'None'}\n\n"
                f"=== SEMESTER CREDIT LIMITS ===\n"
                f"{semester_limits}\n\n"
                f"=== STUDENT'S PLANNED SCHEDULE ===\n"
                f"{schedule_str if schedule_str else 'No schedule built yet.'}\n\n"
                f"=== STUDENT'S QUESTION OR REQUEST ===\n"
                f"\"{message}\"\n\n"
                f"Provide your analysis, suggestions, or direct answer to the student's question/request based on the above information."
            )
            
            model = genai.GenerativeModel(
                model_name='gemini-1.5-flash',
                system_instruction=system_instruction
            )
            response = model.generate_content(prompt)
            return jsonify({"reply": response.text})
        except Exception as gemini_err:
            print("Gemini API call failed, falling back to rule-based validation. Error:", gemini_err)

    # Basic analysis (fallback)
    suggestions = []
    try:
        semesters = schedule.get("semesters", []) if isinstance(schedule, dict) else []
        completed_set = {c.strip().upper() for c in completed if c.strip()}
        transfer_set = {t.strip().upper() for t in transfer if t.strip()}
        passed = completed_set.union(transfer_set)
        
        for i, sem in enumerate(semesters):
            rows = sem.get("rows", [])
            sem_credits = 0
            sem_courses = []
            for row in rows:
                cid = (row.get("courseId") or "").strip().upper()
                if not cid:
                    continue
                data = catalog.get(cid, {})
                credits = int(data.get("credits", 3))
                sem_credits += credits
                sem_courses.append(cid)
                # assume passing if grade in payload
                grade = row.get("grade")
                if grade and grade.upper() in {"A+","A","A-","B+","B","B-","C+","C","CR","T"}:  # C or better (C- does not satisfy prerequisites)
                    passed.add(cid)

            # Credit load suggestion
            limit = semester_limits[i] if i < len(semester_limits) else 15
            if sem_credits > limit:
                suggestions.append(f"Semester {i+1} exceeds your target limit of {limit} credits ({sem_credits} credits). Consider moving one course to another term.")

            # Prereq checks
            for row in rows:
                cid = (row.get("courseId") or "").strip().upper()
                if not cid:
                    continue
                override = bool(row.get("overridePrereqs"))
                prereqs = catalog.get(cid, {}).get("prereqs", [])
                missing_clauses = []
                for clause in prereqs:
                    c_list = clause if isinstance(clause, list) else [clause]
                    if not any(p in passed for p in c_list):
                        missing_clauses.append(c_list)
                if missing_clauses and not override:
                    missing_strs = [" or ".join(clause) for clause in missing_clauses]
                    suggestions.append(f"{cid} missing prereq(s): {', and '.join(missing_strs)} before the term where it appears.")

        if not semesters:
            suggestions.append("No schedule found to analyze — try building a schedule first, then click Analyze.")

    except Exception as e:
        suggestions.append(f"Schedule analysis failed: {e}")

    # If the user sent a natural question, we include a short echo plus our suggestions.
    reply_lines = []
    if message:
        reply_lines.append(f"You asked: {message}")
    if suggestions:
        reply_lines.append("Suggestions:")
        reply_lines.extend(suggestions[:12])
    else:
        reply_lines.append("No obvious issues found. Your plan looks reasonable from a structural check.")

    reply_lines.append("Note: Running in rule-based fallback mode. Ensure GEMINI_API_KEY is configured properly.")
    return jsonify({"reply": "\n".join(reply_lines)})




def build_course_map_roadmap(selected_map, completed_courses, transfer_courses=None, semester_limits=None, finish_early=False):
    selected_map = selected_map if selected_map in COURSE_MAPS else "25-26"
    catalog = load_courses()

    if transfer_courses is None:
        transfer_courses = []
    if semester_limits is None:
        semester_limits = [15] * 8

    # Normalize inputs
    completed_set = {c.strip().upper() for c in completed_courses if c.strip()}
    transfer_set = {t.strip().upper() for t in transfer_courses if t.strip()}
    all_completed = completed_set.union(transfer_set)

    # Force Semester 8 to 0 credits if finishing early
    limits = list(semester_limits)
    if finish_early:
        if len(limits) >= 8:
            limits[7] = 0

    # Collect all courses in the map in order
    map_courses = []
    for term in COURSE_MAPS[selected_map]["terms"]:
        for course_id in term:
            if course_id not in map_courses:
                map_courses.append(course_id)

    # Priority dictionary based on catalog order
    course_priority = {c: idx for idx, c in enumerate(map_courses)}

    # Remaining courses to be scheduled
    remaining = [c for c in map_courses if c not in all_completed]

    # Let's keep track of scheduled semesters (0-indexed 0 to 7)
    scheduled = [[] for _ in range(8)]
    sem_credits = [0 for _ in range(8)]

    # Course to semester mapping
    course_sem = {c: -1 for c in all_completed}

    # Loop over semesters 1 to 8 (idx 0 to 7)
    for sem_idx in range(8):
        limit = limits[sem_idx] if sem_idx < len(limits) else 15
        if limit <= 0:
            continue

        while True:
            # Find all unscheduled remaining courses that have prereqs satisfied
            available = []
            for c in remaining:
                c_data = catalog.get(c, {})
                prereqs = c_data.get("prereqs", [])
                
                # Check prereqs
                met = True
                for clause in prereqs:
                    c_list = clause if isinstance(clause, list) else [clause]
                    # 1. Is the clause already satisfied?
                    if any(p in course_sem and course_sem[p] < sem_idx for p in c_list):
                        continue
                    # 2. If not, only enforce if at least one option is in the degree plan
                    active_prereqs = [p for p in c_list if p in map_courses]
                    if active_prereqs:
                        met = False
                        break
                if met:
                    available.append(c)

            if not available:
                break

            # Sort available by priority (original catalog map index)
            available.sort(key=lambda x: course_priority[x])

            # Try to schedule the highest priority course that fits in the remaining credits of this semester
            scheduled_any = False
            for c in available:
                c_credits = catalog.get(c, {}).get("credits", 3)
                if sem_credits[sem_idx] + c_credits <= limit:
                    scheduled[sem_idx].append(c)
                    sem_credits[sem_idx] += c_credits
                    course_sem[c] = sem_idx
                    remaining.remove(c)
                    scheduled_any = True
                    break

            if not scheduled_any:
                break

    if remaining:
        missing_str = ", ".join(remaining)
        err_msg = f"Could not schedule all required courses. Unscheduled: {missing_str}."
        if finish_early:
            err_msg += " (Try unchecking 'Finish a semester early' or increasing credit limits.)"
        else:
            err_msg += " (Try increasing credit limits or adding transfer credits.)"
        return [{"error": err_msg}]

    # Format the roadmap to match the frontend expected structure
    roadmap = []
    for sem_idx in range(8):
        term_courses = []
        for course_id in scheduled[sem_idx]:
            data = catalog.get(course_id, {"title": "Unknown Course", "credits": 3, "prereqs": []})
            term_courses.append({
                "id": course_id,
                "title": data.get("title", "Unknown Course"),
                "credits": data.get("credits", 3),
                "prereqs": data.get("prereqs", []),
                "completed": False
            })
        roadmap.append({
            "courses": term_courses,
            "credits": sem_credits[sem_idx]
        })

    return roadmap



def kahn_topological_sort(completed_courses, max_credits):

    catalog = load_courses()

    in_degree = {}

    adjacency_list = {}

   

    for course_id in catalog:

        if course_id not in completed_courses:

            in_degree[course_id] = 0

            adjacency_list[course_id] = []



    for course_id in in_degree:
        prereqs = catalog[course_id].get("prereqs", [])
        for clause in prereqs:
            c_list = clause if isinstance(clause, list) else [clause]
            if not any(p in completed_courses for p in c_list):
                prereq = c_list[0]
                if prereq in adjacency_list:
                    adjacency_list[prereq].append(course_id)
                    in_degree[course_id] += 1
                else:
                    return [{"error": f"Missing prerequisite data for: {prereq}"}]



    semesters = []

   

    while in_degree:

        available_nodes = [n for n, d in in_degree.items() if d == 0]

       

        if not available_nodes:

            return [{"error": "Prerequisite cycle or logical deadlock detected."}]

           

        available_nodes.sort()

        current_semester_courses = []

        current_semester_credits = 0

       

        for course in available_nodes:

            credits = catalog[course].get("credits", 3)

            if current_semester_credits + credits <= max_credits:

                current_semester_courses.append(course)

                current_semester_credits += credits

       

        if not current_semester_courses:

            return [{"error": "Max credit boundary is too low."}]

           

        semesters.append(current_semester_courses)

       

        for course in current_semester_courses:

            del in_degree[course]

            for neighbor in adjacency_list.get(course, []):

                if neighbor in in_degree:

                    in_degree[neighbor] -= 1



    return semesters



@app.route("/")

def index():

    programs = []
    verified = {}
    if list_programs is not None:
        programs = list_programs(str(Path(__file__).parent))
        for _prog in programs:
            verified.setdefault(_prog["programId"], {})[str(_prog["catalogYear"])] = bool(_prog.get("verified"))
    return render_template("index.html", firebase_config=get_firebase_config(), maps=get_course_maps(), requirements_verified=verified, requirements_programs=programs)



@app.route("/api/catalog")

def get_catalog():

    return jsonify({

        "catalog": load_courses(),

        "maps": get_course_maps()

    })



@app.route("/api/plan", methods=["POST"])
def get_plan():
    data = request.get_json() or {}
    selected_map = data.get("selected_map", "25-26")
    completed = [c.strip().upper() for c in data.get("completed", []) if isinstance(c, str) and c.strip()]
    transfer = [t.strip().upper() for t in data.get("transfer", []) if isinstance(t, str) and t.strip()]
    semester_limits = data.get("semester_limits", [15]*8)
    finish_early = bool(data.get("finish_early", False))
    major_id = data.get("major_id") or "bs-computer-science"
    catalog_year = data.get("catalog_year")
    start_term = data.get("start_term") or "2026FA"
    include_summers = bool(data.get("include_summers", False))
    try:
        default_limit = int(data.get("default_limit") or 15)
    except (TypeError, ValueError):
        default_limit = 15
    clean_limits = []
    for value in semester_limits if isinstance(semester_limits, list) else []:
        try:
            clean_limits.append(int(value))
        except (TypeError, ValueError):
            clean_limits.append(default_limit)

    catalog = load_courses()
    # Requirements-driven generation for verified programs (Phase 3).
    if load_program is not None and generate_pathway is not None and catalog_year:
        program = load_program(str(Path(__file__).parent), major_id, catalog_year)
        if program:
            # Augment catalog: requirement courses get title/credits/major flag
            # so GPA major calculation and dropdowns work even if the scrape
            # is missing an entry. Existing catalog values win for prereqs.
            for group in program.get("groups", []):
                for item in group.get("items", []):
                    codes = []
                    if item.get("kind") == "course":
                        codes = [(item["course"], item.get("title"), item.get("credits"))]
                    elif item.get("kind") == "choiceSequence":
                        codes = [(c, (item.get("optionTitles") or {}).get(c),
                                  (item.get("optionCredits") or {}).get(c))
                                 for seq in item.get("options", []) for c in seq]
                    elif item.get("kind") == "bucket":
                        codes = [(c, None, 3) for c in item.get("options", [])]
                    for code, title, credits in codes:
                        entry = catalog.setdefault(code, {"title": title or code,
                                                          "credits": credits or 3,
                                                          "prereqs": []})
                        if group.get("kind") == "major":
                            entry["major"] = True
                        if title and not entry.get("title"):
                            entry["title"] = title
                        if credits and not entry.get("credits"):
                            entry["credits"] = credits
            result = generate_pathway(
                program, catalog, completed=completed, transfer=transfer,
                semester_limits=clean_limits, default_limit=default_limit,
                finish_early=finish_early, start_term=start_term,
                include_summers=include_summers)
            roadmap = result["roadmap"]
            if result["unscheduled"]:
                roadmap = [{"error": "Could not schedule all required courses within the term/credit limits. Unscheduled: "
                            + ", ".join(result["unscheduled"])
                            + ". Try increasing credit limits, including summers, or adding transfer credits."}]
            return jsonify({
                "roadmap": roadmap,
                "catalog": catalog,
                "selected_map": selected_map,
                "requirements": {
                    "programId": program.get("programId"),
                    "major": program.get("major"),
                    "degree": program.get("degree"),
                    "catalogYear": program.get("catalogYear"),
                    "totalCredits": program.get("totalCredits"),
                    "verified": bool(program.get("verified")),
                    "verifiedDate": program.get("verifiedDate"),
                    "sourceUrl": program.get("sourceUrl"),
                },
                "progress": result["progress"],
                "unscheduled": result["unscheduled"],
            })

    if catalog_year and major_id:
        # A major/catalog was requested but no requirements data exists for
        # it (e.g. a program introduced in a later catalog). Never silently
        # substitute the legacy CS map.
        return jsonify({
            "roadmap": [{"error": "No verified requirements data for this major in the "
                                  + str(catalog_year) + " catalog. Pick a start term whose "
                                  "catalog includes this program, or another major."}],
            "catalog": catalog,
            "selected_map": selected_map,
            "requirements": None,
            "progress": [],
            "unscheduled": [],
        })
    roadmap = build_course_map_roadmap(selected_map, completed, transfer, clean_limits, finish_early)
    return jsonify({
        "roadmap": roadmap,
        "catalog": catalog,
        "selected_map": selected_map
    })



if __name__ == "__main__":

    app.run(debug=True)