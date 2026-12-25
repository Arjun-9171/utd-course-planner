# ☄️ UTD Course Planner & Degree Path Engine

A web-based interactive degree mapping and scheduling application tailored for undergraduate Computer Science (and related engineering) students at the University of Texas at Dallas (UTD).

This platform helps students visualise their academic trajectory, dynamically resolve complex course prerequisite networks, customize credits per semester, and consult a dedicated AI course advisor.

---

## 🚀 Key Features

* **Interactive Graduation Pathway Diagram** (Phase 5): prerequisite connector lines with hover/focus chain tracing, completed/current/planned/choice/warning course states with a colorblind-safe group legend, validation warnings (prerequisite order, corequisite splits, term overload incl. the 12 SCH summer cap, duplicates, below-C grades), critical-path highlighting with estimated graduation term and SCH remaining, click-for-details with grade entry, drag-and-drop term moves with keyboard/button fallback, and print/copyable term-by-term summary. Warnings never reorder the student's plan.
* **Topological Sort Scheduling Engine**: Dynamically calculates a valid path to graduation using a Directed Acyclic Graph (DAG) based on academic prerequisite guidelines.
* **Smart Parameters**:
  * Input completed courses (which are skipped in future planning).
  * Input transfer/AP credits (which count toward prerequisites and total credit requirements).
  * Set per-semester credit boundaries (defaults to 15, configurable up to 21).
  * Enable "Finish Early" optimizations to consolidate hours.
* **CometHelp AI Course Advisor**: A sidebar chat interface powered by **Google Gemini** that analyzes the active roadmap, validates the student's graduation feasibility, and offers advice on course loads.
* **UTD Undergraduate Catalog Scraper**: Crawls the official UTD catalog website (`https://catalog.utdallas.edu/`) to extract up-to-date courses, credit weights, prerequisites, and corequisites.
* **Flexible Database Fallbacks**:
  * Integrates with **Firebase/Firestore** for remote course catalogs and account authentication.
  * Falls back to a local JSON dataset (`courses_export.json`) or hardcoded sample mappings (`UTD_CS_CATALOG`) if Firebase credentials are not provided.
* **Authentication Gate**: Full Firebase Authentication layer (supporting Email/Password sign-ins, signup verification, password resets, and Google OAuth) alongside a Developer Bypass for local testing.

---

## 📁 Project Structure

```text
├── app.py                  # Flask backend containing endpoints, scheduling algorithms, and Gemini logic
├── scraper.py              # BeautifulSoup4 web scraper to compile UTD catalog course data
├── courses_export.json     # Local fallback cache containing scraped catalog data
├── firebase-key.json       # (Optional) Firestore service account credentials (git-ignored)
├── .env.example            # Environment configuration template
├── .env                    # (Optional) Local secret environment variables (git-ignored)
├── .gitignore              # Configured ignore patterns (e.g. env files, virtual envs, keys)
├── templates/
│   └── index.html          # Main HTML structure, Firebase configuration, and client-side gate
└── static/
    ├── app.js              # Client-side routing, roadmap building, and user interaction logic
    ├── diagram.js          # Pure pathway-diagram logic (chains, warnings, critical path; tested)
    ├── gpa.js              # Exact UTD GPA rules
    ├── terms.js            # Start-term / catalog-year mapping
    └── style.css           # Styling customizations built on top of Bootstrap
```

---

## 🛠️ Environment Setup & Installation

### 1. Clone & Set Up a Virtual Environment

Navigate to the project directory and create a Python virtual environment:

```bash
# Create virtual environment
python -m venv .venv

# Activate on Windows (PowerShell):
.venv\Scripts\Activate.ps1

# Activate on Unix/macOS:
source .venv/bin/activate
```

### 2. Install Required Packages

Install the application dependencies:

```bash
pip install Flask requests beautifulsoup4 firebase-admin google-generativeai
```

### 3. Configure Local Environment Variables

Create a file named `.env` in the root folder of the project. You can copy the structure from `.env.example`:

```bash
cp .env.example .env
```

Open `.env` and fill in the values:

```ini
# Firebase web configuration (for authentication and firestore keys)
FIREBASE_API_KEY=your_firebase_api_key
FIREBASE_AUTH_DOMAIN=your_project_id.firebaseapp.com
FIREBASE_PROJECT_ID=your_project_id
FIREBASE_STORAGE_BUCKET=your_project_id.appspot.com
FIREBASE_MESSAGING_SENDER_ID=your_sender_id
FIREBASE_APP_ID=your_app_id
FIREBASE_MEASUREMENT_ID=your_measurement_id

# (Optional) Local path to service account key JSON for Firestore writes
FIREBASE_SERVICE_ACCOUNT=firebase-key.json
# or: GOOGLE_APPLICATION_CREDENTIALS=firebase-key.json

# (Optional) Google Gemini API Key for CometHelp Advisor
GEMINI_API_KEY=your_gemini_api_key
```

> [!NOTE]
> If Firestore/Firebase config variables are left blank, the application automatically runs in local offline mode using the catalog fallback data in `courses_export.json`. You can also bypass client authentication by clicking the **"Bypass authentication for local testing"** link on the login page.

---

## 🏃 Running the Application

### Running the Web Scraper (Optional)
To pull fresh course listings directly from the UTD catalog website:

```bash
python scraper.py
```
This crawls the UTD undergraduate pages, processes prerequisites into logical constraints, creates `courses_export.json`, and uploads them to your Firestore collection if Firestore is available.

### Running the Flask Server
Start the local server in development mode:

```bash
python app.py
```

The app will start at `http://127.0.0.1:5000/`. Open this URL in your browser, press the **Bypass Authentication** button (or sign up), and start planning your degree roadmaps!

---

## ⚙️ How the Scheduling Engine Works

The scheduler builds roadmap sequences by modeling courses as a **Directed Acyclic Graph (DAG)**:
1. **Node Filtering**: It excludes already completed courses and transfer/AP credits.
2. **In-Degree Setup**: It tracks the prerequisites of each course. A course is ready to be taken when its in-degree count drops to zero.
3. **Topological Sort**: Semesters are populated level-by-level:
   * Ready courses are sorted alphabetically (to keep sequences deterministic).
   * Courses are added to the active semester until the semester's credit boundary is hit.
   * If a boundary is reached, remaining ready courses are deferred to subsequent terms.
   * Once scheduled, course prerequisites are cleared for neighboring courses, decrementing their in-degree values.
4. **Error Detection**: Detects deadlocks and prerequisite loops, notifying the student if their selected constraints or boundaries make the degree path impossible.


---

## GPA, start term, and saving your plan (Dec 2026)

- **GPA** follows the UT Dallas Undergraduate Catalog exactly: A+/A 4.000, A- 3.670,
  B+ 3.330, B 3.000, B- 2.670, C+ 2.330, C 2.000, C- 1.670, D+ 1.330, D 1.000,
  D- 0.670, F 0.000; credit-weighted; only UTD grades count; CR/NC/I/W/AU and
  transfer credit are excluded; rounded to three decimals; first repeat substitutes
  for the original, a second repeat means both repeats count. Logic: `static/gpa.js`,
  tests: `node --test tests/gpa.test.mjs`. C- counts in GPA but does not satisfy
  C-or-better major/prerequisite rules.
- **Start term** (Fall 2025–Fall 2027) sets the governing catalog: Fall 2025–Summer 2026
  → 2025 catalog, Fall 2026–Summer 2027 → 2026 catalog, Fall 2027 → 2027 catalog
  (not yet published, so Fall 2027 plans provisionally on 2026 and is labelled as such).
  Terms are labelled by calendar term; summer terms are opt-in. Logic: `static/terms.js`,
  tests: `node --test tests/terms.test.mjs`.
- **Majors:** all Erik Jonsson School of Engineering and Computer Science
  bachelor's programs are **verified** against the official 2025 and 2026
  catalogs — BA Engineering and BS Biomedical, Computational and Geospatial
  Science, Computer, Computer Science, Cybersecurity Technology and Policy,
  Data Science, Electrical, Materials Science and Engineering, Mechanical,
  Software, and Systems Engineering (the BA, Cybersecurity, and Materials
  programs first appear in 2026). Data, schema, sources, and ambiguities:
  `static/data/requirements/`; pathway generated by
  `requirements_engine.py`; tests: `python3 tests/test_requirements_engine.py`
  and `python3 tests/test_ecs_requirements.py`. The roadmap is built from
  those requirements for your catalog year and start term, with choice
  slots for you to pick and requirement-group progress shown. Fall 2027
  remains provisional on the 2026 catalog. Other schools will be added
  school by school after the same verification. Always confirm degree
  requirements with your advisor.
- **Saving:** signed-in students' plans autosave to Firestore
  (`users/{uid}/plans/default`, inputs only; GPA is recomputed on load).
  Bypass/local mode never writes to Firestore.

### Firebase setup required

1. Copy `.env.example` to `.env` and fill in your Firebase web config values
   (`FIREBASE_API_KEY`, `FIREBASE_AUTH_DOMAIN`, `FIREBASE_PROJECT_ID`,
   `FIREBASE_STORAGE_BUCKET`, `FIREBASE_MESSAGING_SENDER_ID`, `FIREBASE_APP_ID`,
   `FIREBASE_MEASUREMENT_ID`). Never commit `.env` or `firebase-key.json`.
2. Apply `firestore.rules` in the Firebase console (Firestore → Rules) or via the
   Firebase CLI. Without these rules, plan save/load will fail.
3. In Firebase Authentication, enable Email/Password and Google providers, and add
   your hosting domain (and `localhost` for local dev) under Authorized domains.
