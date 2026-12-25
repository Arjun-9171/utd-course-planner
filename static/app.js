// GPA rules live in static/gpa.js (exact UTD catalog rules, integer arithmetic).
const GRADE_OPTIONS = window.UTDGPA.GRADE_OPTIONS;
const PASSING_GRADES = new Set(GRADE_OPTIONS.filter(g => window.UTDGPA.isPassingGrade(g)));

const mapSelect = document.getElementById('mapSelect');
const completedInput = document.getElementById('completedInput');
const transferInput = document.getElementById('transferInput');
const creditInput = document.getElementById('creditInput');
const semCreditLimits = document.querySelectorAll('.sem-credit-limit');
const finishEarlySwitch = document.getElementById('finishEarlySwitch');
const outputContainer = document.getElementById('outputContainer');
const builderContainer = document.getElementById('builderContainer');
const previewContainer = document.getElementById('previewContainer');
const previewCard = previewContainer ? previewContainer.closest('.card') : null;
const emailInput = document.getElementById('emailInput');
const passwordInput = document.getElementById('passwordInput');
const authMessage = document.getElementById('authMessage');
const emailSignInBtn = document.getElementById('emailSignInBtn');
const registerBtn = document.getElementById('registerBtn');
const forgotPasswordBtn = document.getElementById('forgotPasswordBtn');
const cometToggleBtn = document.getElementById('cometToggleBtn');
const planPane = document.getElementById('planPane');
const cometPane = document.getElementById('cometPane');
const cometChat = document.getElementById('cometChat');
const cometInput = document.getElementById('cometInput');
const cometSend = document.getElementById('cometSend');
const cometAnalyze = document.getElementById('cometAnalyze');
const planTabBtn = document.getElementById('plan-tab');
const cometTabBtn = document.getElementById('comet-tab');

function displayAuthMessage(type, message) {
    if (!authMessage) return;
    authMessage.innerHTML = `<div class="alert alert-${type} py-2 mb-3">${message}</div>`;
}

let catalogData = {};
let currentMap = mapSelect ? mapSelect.value : '25-26';
let completedSet = new Set();
let transferSet = new Set();
let builderState = { semesters: [] };
let requirementsMeta = null;
let progressData = [];
let planCourseIds = new Set();

function parseCourseCredits(courseId) {
    if (!courseId) return null;
    const courseData = catalogData[courseId];
    if (courseData && typeof courseData.credits === 'number' && courseData.credits > 0) {
        return Number(courseData.credits);
    }
    return null; // unknown credits: never guess from the course number
}

function formatPrereqs(prereqs) {
    if (!prereqs || prereqs.length === 0) return 'None';
    return prereqs.map(clause => {
        const cList = Array.isArray(clause) ? clause : [clause];
        if (cList.length === 1) return cList[0];
        return `(${cList.join(' or ')})`;
    }).join(' and ');
}

function builderAttempts() {
    const attempts = [];
    const unknownCredits = [];
    builderState.semesters.forEach((semester, semIndex) => {
        semester.rows.forEach(row => {
            if (!row.courseId || !row.grade) return;
            const credits = parseCourseCredits(row.courseId);
            if (credits === null) { unknownCredits.push(row.courseId); return; }
            const data = catalogData[row.courseId] || {};
            attempts.push({
                courseId: row.courseId,
                canonicalId: data.canonicalId || row.courseId,
                credits,
                grade: row.grade,
                termIndex: semIndex,
                source: row.grade === 'T' ? 'transfer' : 'utd',
                repeatable: data.repeatable === true,
                major: data.major === true
            });
        });
    });
    return { attempts, unknownCredits };
}

function calculateGPA() {
    const { attempts, unknownCredits } = builderAttempts();
    const semesterGPAs = builderState.semesters.map((_, idx) => {
        const r = window.UTDGPA.termGPA(attempts, idx);
        return r.display; // string with exactly 3 decimals, or null
    });
    const total = window.UTDGPA.cumulativeGPA(attempts);
    const major = window.UTDGPA.majorGPA(attempts);
    return {
        semesterGPAs,
        totalGPA: total.display,
        majorGPA: major.display,
        totalCredits: total.credits,
        unknownCredits
    };
}

if (mapSelect && previewContainer) {
    renderMapPreview(currentMap);
    mapSelect.addEventListener('change', () => renderMapPreview(mapSelect.value));
}

// Synchronize custom credit inputs with the default credit limit
if (creditInput && semCreditLimits) {
    creditInput.addEventListener('input', () => {
        const val = creditInput.value;
        semCreditLimits.forEach(input => {
            if (!input.disabled) {
                input.value = val;
            }
        });
    });
}

// Handle finish early switch toggling
if (finishEarlySwitch) {
    finishEarlySwitch.addEventListener('change', () => {
        const sem8Input = document.querySelector('.sem-credit-limit[data-sem="8"]');
        if (sem8Input) {
            if (finishEarlySwitch.checked) {
                sem8Input.value = 0;
                sem8Input.disabled = true;
            } else {
                sem8Input.value = creditInput.value || 15;
                sem8Input.disabled = false;
            }
        }
    });
}

// Auth Event Listeners
document.getElementById('loginBtn').addEventListener('click', () => {
    window.signInWithGoogle().catch(err => displayAuthMessage('danger', `Google login failed: ${err.message || err}`));
});

document.getElementById('logoutBtn').addEventListener('click', () => {
    window.logoutUser().catch(err => console.error('Logout Error: ', err));
});

if (emailSignInBtn) {
    emailSignInBtn.addEventListener('click', async () => {
        const email = emailInput.value.trim();
        const password = passwordInput.value.trim();
        if (!email || !password) {
            displayAuthMessage('warning', 'Enter both email and password.');
            return;
        }
        try {
            await window.signInWithEmail(email, password);
            displayAuthMessage('success', 'Signed in successfully.');
        } catch (err) {
            displayAuthMessage('danger', `Email sign-in failed: ${err.message || err}`);
        }
    });
}

if (registerBtn) {
    registerBtn.addEventListener('click', async () => {
        const email = emailInput.value.trim();
        const password = passwordInput.value.trim();
        if (!email || !password) {
            displayAuthMessage('warning', 'Enter both email and password before creating an account.');
            return;
        }
        try {
            await window.registerWithEmail(email, password);
            displayAuthMessage('success', 'Account created. Verification email sent.');
        } catch (err) {
            displayAuthMessage('danger', `Account creation failed: ${err.message || err}`);
        }
    });
}

if (forgotPasswordBtn) {
    forgotPasswordBtn.addEventListener('click', async () => {
        const email = emailInput.value.trim();
        if (!email) {
            displayAuthMessage('warning', 'Enter your email to reset your password.');
            return;
        }
        try {
            await window.resetPassword(email);
            displayAuthMessage('success', 'Password reset sent. Check your inbox.');
        } catch (err) {
            displayAuthMessage('danger', `Password reset failed: ${err.message || err}`);
        }
    });
}

// Planner Engine
document.getElementById('plannerForm').addEventListener('submit', async (e) => {
    e.preventDefault();

    const rawInput = completedInput.value;
    const rawTransfer = transferInput ? transferInput.value : '';
    currentMap = mapSelect.value;

    const completed = rawInput.split(',').map(item => item.trim().toUpperCase()).filter(item => item.length > 0);
    completedSet = new Set(completed);

    const transfer = rawTransfer.split(',').map(item => item.trim().toUpperCase()).filter(item => item.length > 0);
    transferSet = new Set(transfer);

    const semester_limits = Array.from(semCreditLimits).map(input => Number(input.value) || 15);
    const finish_early = finishEarlySwitch ? finishEarlySwitch.checked : false;

    outputContainer.innerHTML = `
        <div class="text-center py-5">
            <div class="spinner-border text-success mb-3" role="status"></div>
            <p class="text-muted">Analyzing course map and prerequisite flow...</p>
        </div>
    `;

    try {
        const response = await fetch('/api/plan', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                selected_map: currentMap,
                completed,
                transfer,
                semester_limits,
                finish_early,
                major_id: (document.getElementById('majorSelect') || {}).value || 'bs-computer-science',
                catalog_year: window.UTDTerms.catalogForStartTerm(currentStartTerm()).catalogYear,
                start_term: currentStartTerm(),
                include_summers: includeSummers(),
                default_limit: Number(creditInput && creditInput.value) || 15
            })
        });

        if (!response.ok) throw new Error('Backend process failed.');

        const data = await response.json();
        catalogData = data.catalog || {};
        currentMap = data.selected_map || currentMap;
        requirementsMeta = data.requirements || null;
        progressData = data.progress || [];
        planCourseIds = new Set();
        (data.roadmap || []).forEach(term => (term.courses || []).forEach(c => {
            if (c.id) planCourseIds.add(c.id);
            (c.options || []).forEach(o => planCourseIds.add(o));
        }));

        renderRoadmap(data.roadmap, currentMap);
        if (data.roadmap && data.roadmap.length > 0 && !data.roadmap[0].error) {
            initializeBuilder(data.roadmap);
            if (previewCard) previewCard.style.display = 'none';
        }
        
        if (emailInput && passwordInput) {
            emailInput.value = '';
            passwordInput.value = '';
        }
    } catch (err) {
        console.error(err);
        outputContainer.innerHTML = `<div class="alert alert-danger">Unable to generate roadmap. Please try again.</div>`;
    }
});

function renderRoadmap(roadmap, selectedMap) {
    outputContainer.innerHTML = '';

    if (!Array.isArray(roadmap) || roadmap.length === 0) {
        outputContainer.innerHTML = `<div class="alert alert-success">All required courses are completed on this roadmap.</div>`;
        return;
    }

    if (roadmap[0].error) {
        outputContainer.innerHTML = `<div class="alert alert-warning">${roadmap[0].error}</div>`;
        return;
    }

    // Render completed and transfer courses at the top if they exist
    if (completedSet.size > 0 || transferSet.size > 0) {
        const completedCard = document.createElement('div');
        completedCard.className = 'card mb-4 border-0 shadow-sm bg-light';
        
        let completedListHtml = '';
        completedSet.forEach(cid => {
            const title = catalogData[cid] ? catalogData[cid].title : 'Completed Course';
            const credits = catalogData[cid] ? catalogData[cid].credits : 3;
            completedListHtml += `
                <span class="badge bg-success p-2 me-2 mb-2" style="font-size:0.85rem;" title="${title}">
                    ✅ ${cid} (${credits} cr) - UTD
                </span>
            `;
        });
        
        transferSet.forEach(cid => {
            const title = catalogData[cid] ? catalogData[cid].title : 'Transfer Course';
            const credits = catalogData[cid] ? catalogData[cid].credits : 3;
            completedListHtml += `
                <span class="badge bg-info text-dark p-2 me-2 mb-2" style="font-size:0.85rem;" title="${title}">
                    ✈️ ${cid} (${credits} cr) - Transfer
                </span>
            `;
        });
        
        completedCard.innerHTML = `
            <div class="card-body p-3">
                <h6 class="fw-bold mb-2 text-secondary">Prior Credits (UTD & Transfer)</h6>
                <div class="d-flex flex-wrap">${completedListHtml}</div>
            </div>
        `;
        outputContainer.appendChild(completedCard);
    }

    const header = document.createElement('div');
    header.className = 'mb-4';
    header.innerHTML = `
        <div class="d-flex align-items-center justify-content-between">
            <div>
                <h5 class="fw-bold">${requirementsMeta ? requirementsMeta.major + ' (' + requirementsMeta.degree + ') — ' + requirementsMeta.catalogYear + ' catalog' : selectedMap + ' Roadmap'}</h5>
                <p class="small text-muted mb-0">${requirementsMeta ? (requirementsMeta.verified ? 'Requirements verified against the official catalog (' + requirementsMeta.verifiedDate + '). ' : 'Requirements unverified. ') + 'Choice slots are yours to pick; confirm with your advisor.' : 'Courses in the selected UTD map. Completed classes are marked.'}</p>
            </div>
            <span class="badge bg-success">C or higher required</span>
        </div>
    `;
    outputContainer.appendChild(header);
    if (progressData && progressData.length) {
        const prog = document.createElement('div');
        prog.className = 'card mb-4 border-0 shadow-sm';
        prog.innerHTML = '<div class="card-body p-3"><h6 class="fw-bold mb-2">Requirement progress</h6>' +
            progressData.map(g => {
                const pct = g.creditsRequired ? Math.min(100, Math.round(100 * (g.completedCredits + g.plannedCredits) / g.creditsRequired)) : 0;
                return '<div class="mb-2"><div class="d-flex justify-content-between small"><span>' + g.name + '</span><span>' +
                    g.completedCredits + ' completed + ' + g.plannedCredits + ' planned / ' + g.creditsRequired + ' SCH</span></div>' +
                    '<div class="progress" style="height:8px"><div class="progress-bar bg-success" style="width:' + pct + '%"></div></div></div>';
            }).join('') + '</div>';
        outputContainer.appendChild(prog);
    }

    const mapGrid = document.createElement('div');
    mapGrid.className = 'map-grid';

    roadmap.forEach((semester, index) => {
        let coursesHtml = '';
        if (semester.courses.length === 0 || semester.credits === 0) {
            coursesHtml = `
                <div class="text-center py-4 bg-white border rounded shadow-sm">
                    <span class="fs-4">🎓</span>
                    <div class="fw-semibold text-success mt-2">Term Completed / Graduated!</div>
                    <div class="small text-muted">No courses remaining.</div>
                </div>
            `;
        } else {
            semester.courses.forEach(course => {
                const completedBadge = course.completed ? '<span class="badge bg-success ms-2">Completed</span>' : '';
                const prereqText = formatPrereqs(course.prereqs);
                coursesHtml += `
                    <div class="map-node shadow-sm rounded bg-white p-3 mb-3">
                        <div class="d-flex justify-content-between align-items-start mb-2">
                            <div>
                                <span class="badge course-badge me-2 p-2">${course.id || 'CHOICE'}</span>
                                <span class="fw-semibold text-dark">${course.title}</span>
                            </div>
                            <span class="text-muted small fw-bold">${course.credits} cr</span>
                        </div>
                        <div class="small text-secondary mb-2">${course.choice ? (course.choiceLabel || 'Choose a course') + (course.options && course.options.length ? ' (' + course.options.length + ' preapproved options)' : '') : 'Prereqs: ' + prereqText}</div>
                        ${completedBadge}
                    </div>
                `;
            });
        }

        const semCard = document.createElement('div');
        semCard.className = 'map-column';
        semCard.innerHTML = `
            <div class="map-term-card rounded-3 shadow-sm p-3 bg-light mb-4">
                <div class="d-flex justify-content-between align-items-center mb-3">
                    <div>
                        <h5 class="mb-1 fw-bold text-success">${termLabelForIndex(index)}</h5>
                        <div class="small text-muted">${semester.credits} planned credits</div>
                    </div>
                    <span class="badge bg-primary rounded-pill">Term ${index + 1}</span>
                </div>
                <div>${coursesHtml}</div>
            </div>
        `;
        mapGrid.appendChild(semCard);
    });

    outputContainer.appendChild(mapGrid);
}

function renderMapPreview(selectedMap) {
    if (!previewContainer || !window.courseMaps) return;

    const map = window.courseMaps[selectedMap];
    if (!map) {
        previewContainer.innerHTML = `<div class="alert alert-secondary">No roadmap preview available for ${selectedMap}.</div>`;
        return;
    }

    let totalCredits = 0;
    const semestersHtml = map.terms.map((term, index) => {
        let termCredits = 0;
        const coursesHtml = term.map(course => {
            termCredits += course.credits;
            const prereqText = formatPrereqs(course.prereqs);
            return `
                <div class="map-node shadow-sm rounded bg-white p-3 mb-3">
                    <div class="d-flex justify-content-between align-items-start mb-2">
                        <div>
                            <span class="badge course-badge me-2 p-2">${course.id}</span>
                            <span class="fw-semibold text-dark">${course.title}</span>
                        </div>
                        <span class="text-muted small fw-bold">${course.credits} cr</span>
                    </div>
                    <div class="small text-secondary">Prereqs: ${prereqText}</div>
                </div>
            `;
        }).join('');
        totalCredits += termCredits;
        return `
            <div class="map-column">
                <div class="map-term-card rounded-3 shadow-sm p-3 bg-light mb-4">
                    <div class="d-flex justify-content-between align-items-center mb-3">
                        <div>
                            <h5 class="mb-1 fw-bold text-success">${termLabelForIndex(index)}</h5>
                            <div class="small text-muted">${termCredits} credits</div>
                        </div>
                        <span class="badge bg-primary rounded-pill">Term ${index + 1}</span>
                    </div>
                    <div>${coursesHtml}</div>
                </div>
            </div>
        `;
    }).join('');

    const average = (totalCredits / map.terms.length).toFixed(1);
    previewContainer.innerHTML = `
        <div class="mb-4">
            <div class="d-flex justify-content-between align-items-center mb-2">
                <div>
                    <h6 class="fw-bold mb-1">${map.label}</h6>
                    <p class="small text-muted mb-0">Exact roadmap showing the planned 25-26 or 26-27 path.</p>
                </div>
                <div class="text-end">
                    <div class="small text-secondary">Average load</div>
                    <div class="fw-semibold">${average} credits / term</div>
                </div>
            </div>
        </div>
        ${semestersHtml}
    `;
}

function initializeBuilder(roadmap) {
    builderState.semesters = roadmap.map(term => {
        const rows = term.courses.filter(course => !course.completed).map(course => ({ courseId: course.id || '', grade: '', overridePrereqs: false, groupId: course.groupId || '', slotId: course.slotId || '', options: course.options || [], choiceLabel: course.choiceLabel || '', slotTitle: course.title || '', credits: course.credits }));
        if (rows.length === 0) rows.push({ courseId: '', grade: '', overridePrereqs: false });
        return { rows };
    });

    builderContainer.innerHTML = `
        <div class="card shadow-sm border-0 rounded-3 mb-4">
            <div class="card-body p-4">
                <div class="d-flex justify-content-between align-items-start mb-3">
                    <div>
                        <h4 class="card-title mb-1 fw-bold">Semester Schedule Builder</h4>
                        <p class="text-muted small mb-0">Select each semester's courses, mark grades or transfer credit, and validate prerequisites.</p>
                    </div>
                    <button id="resetBuilderBtn" class="btn btn-outline-secondary btn-sm">Reset Builder</button>
                </div>
                <div id="builderSummary" class="mb-3"></div>
                <div id="semesterBuilderRows"></div>
            </div>
        </div>
    `;

    document.getElementById('resetBuilderBtn').addEventListener('click', () => {
        if (!confirm('Reset the schedule builder and clear selected courses?')) return;
        initializeBuilder(roadmap);
    });

    renderSemesterBuilder();
}

function renderSemesterBuilder() {
    const container = document.getElementById('semesterBuilderRows');
    container.innerHTML = '';

    builderState.semesters.forEach((semester, semIndex) => {
        const rowsHtml = semester.rows.map((row, rowIndex) => renderBuilderRow(semIndex, rowIndex, row)).join('');

        const semCard = document.createElement('div');
        semCard.className = 'card mb-4 border-0 shadow-sm';
        semCard.innerHTML = `
            <div class="card-header bg-white border-0 d-flex justify-content-between align-items-center py-3">
                <div>
                    <h5 class="mb-0 fw-semibold">${termLabelForIndex(semIndex)}</h5>
                    <p class="small text-muted mb-0">Choose UTD courses for this term.</p>
                </div>
                <button class="btn btn-sm btn-success builder-add-course" data-sem="${semIndex}">Add course</button>
            </div>
            <div class="card-body bg-light">${rowsHtml}</div>
        `;
        container.appendChild(semCard);
    });

    attachBuilderListeners();
    updateBuilderValidation();
}

function renderBuilderRow(semIndex, rowIndex, row) {
    const allowed = (row.options && row.options.length) ? row.options.slice() : Object.keys(catalogData).sort();
    if (row.courseId && !allowed.includes(row.courseId)) allowed.unshift(row.courseId);
    const courseOptions = allowed.map(courseId => {
        const selected = row.courseId === courseId ? 'selected' : '';
        const title = (catalogData[courseId] || {}).title || courseId;
        return `<option value="${courseId}" ${selected}>${courseId} — ${title}</option>`;
    }).join('');

    const gradeOptions = GRADE_OPTIONS.map(grade => {
        const selected = row.grade === grade ? 'selected' : '';
        const label = grade === '' ? 'Select grade / transfer' : grade;
        return `<option value="${grade}" ${selected}>${label}</option>`;
    }).join('');

    const courseData = row.courseId ? (catalogData[row.courseId] || { prereqs: [] }) : { prereqs: [] };
    const prereqs = courseData.prereqs || [];
    const overrideChecked = row.overridePrereqs ? 'checked' : '';
    const overrideHtml = prereqs.length ? `
        <div class="form-check mt-3">
            <input class="form-check-input builder-override-prereq" type="checkbox" value="1" id="override-${semIndex}-${rowIndex}" data-sem="${semIndex}" data-row="${rowIndex}" ${overrideChecked}>
            <label class="form-check-label" for="override-${semIndex}-${rowIndex}">Mark prerequisites satisfied by transfer/test-out</label>
        </div>
    ` : '';

    return `
        <div class="builder-row mb-3 p-3 rounded border bg-white">
            ${row.slotTitle ? '<div class="small text-muted mb-2">' + row.slotTitle + (row.choiceLabel ? ' — ' + row.choiceLabel : '') + '</div>' : ''}
            <div class="row g-3 align-items-end">
                <div class="col-md-6">
                    <label class="form-label fw-semibold">Course</label>
                    <select class="form-select builder-course-select" data-sem="${semIndex}" data-row="${rowIndex}">
                        <option value="">Select a course</option>
                        ${courseOptions}
                    </select>
                </div>
                <div class="col-md-4">
                    <label class="form-label fw-semibold">Grade / Transfer</label>
                    <select class="form-select builder-grade-select" data-sem="${semIndex}" data-row="${rowIndex}">
                        ${gradeOptions}
                    </select>
                </div>
                <div class="col-md-2 text-end">
                    <button type="button" class="btn btn-outline-danger btn-sm builder-remove-course" data-sem="${semIndex}" data-row="${rowIndex}">Remove</button>
                </div>
            </div>
            ${overrideHtml}
            <div id="row-info-${semIndex}-${rowIndex}" class="mt-3 text-muted small"></div>
        </div>
    `;
}

function attachBuilderListeners() {
    document.querySelectorAll('.builder-course-select').forEach(select => {
        select.addEventListener('change', event => {
            const semIndex = Number(event.target.dataset.sem);
            const rowIndex = Number(event.target.dataset.row);
            builderState.semesters[semIndex].rows[rowIndex].courseId = event.target.value;
            renderSemesterBuilder();
        });
    });

    document.querySelectorAll('.builder-grade-select').forEach(select => {
        select.addEventListener('change', event => {
            const semIndex = Number(event.target.dataset.sem);
            const rowIndex = Number(event.target.dataset.row);
            builderState.semesters[semIndex].rows[rowIndex].grade = event.target.value;
            renderSemesterBuilder();
        });
    });

    document.querySelectorAll('.builder-remove-course').forEach(button => {
        button.addEventListener('click', event => {
            const semIndex = Number(event.target.dataset.sem);
            const rowIndex = Number(event.target.dataset.row);
            builderState.semesters[semIndex].rows.splice(rowIndex, 1);
            if (builderState.semesters[semIndex].rows.length === 0) {
                builderState.semesters[semIndex].rows.push({ courseId: '', grade: '', overridePrereqs: false });
            }
            renderSemesterBuilder();
        });
    });

    document.querySelectorAll('.builder-add-course').forEach(button => {
        button.addEventListener('click', event => {
            const semIndex = Number(event.target.dataset.sem);
            builderState.semesters[semIndex].rows.push({ courseId: '', grade: '', overridePrereqs: false });
            renderSemesterBuilder();
        });
    });

    document.querySelectorAll('.builder-override-prereq').forEach(input => {
        input.addEventListener('change', event => {
            const semIndex = Number(event.target.dataset.sem);
            const rowIndex = Number(event.target.dataset.row);
            builderState.semesters[semIndex].rows[rowIndex].overridePrereqs = event.target.checked;
            renderSemesterBuilder();
        });
    });
}

function updateBuilderValidation() {
    const summary = document.getElementById('builderSummary');
    const warnings = [];

    // Collect all courses that are in the active roadmap map to ignore out-of-plan prerequisites
    const mapCourses = new Set(planCourseIds);
    const mapData = window.courseMaps && window.courseMaps[currentMap];
    if (mapData && mapData.terms) {
        mapData.terms.forEach(term => {
            term.forEach(course => {
                mapCourses.add(course.id);
            });
        });
    }

    function buildPassedSet(semesterIndex) {
        const passed = new Set([...completedSet, ...transferSet]);
        for (let i = 0; i < semesterIndex; i += 1) {
            builderState.semesters[i].rows.forEach(row => {
                if (row.courseId && PASSING_GRADES.has(row.grade)) {
                    passed.add(row.courseId);
                }
            });
        }
        return passed;
    }

    builderState.semesters.forEach((semester, semIndex) => {
        semester.rows.forEach((row, rowIndex) => {
            const info = document.getElementById(`row-info-${semIndex}-${rowIndex}`);
            if (!info) return;

            if (!row.courseId) {
                info.innerHTML = '<span class="text-muted">Pick a course to inspect prerequisites and validation.</span>';
                return;
            }

            const courseData = catalogData[row.courseId] || { prereqs: [] };
            const prereqs = courseData.prereqs || [];
            const passedBefore = buildPassedSet(semIndex);
            const missingClauses = [];
            prereqs.forEach(clause => {
                const cList = Array.isArray(clause) ? clause : [clause];
                // 1. Is the clause already satisfied?
                if (cList.some(pr => passedBefore.has(pr))) {
                    return;
                }
                // 2. If not, only enforce if at least one option is in the degree plan map
                const activePrereqs = cList.filter(pr => mapCourses.has(pr));
                if (activePrereqs.length > 0) {
                    missingClauses.push(activePrereqs);
                }
            });
            const overrideActive = row.overridePrereqs === true;

            let infoHtml = `<div><strong>Prereqs:</strong> ${formatPrereqs(prereqs)}</div>`;
            if (missingClauses.length && !overrideActive) {
                const missingText = missingClauses.map(c => c.length === 1 ? c[0] : c.join(' or ')).join(', and ');
                warnings.push(`${termLabelForIndex(semIndex)}, ${row.courseId}: missing ${missingText} before this term.`);
                infoHtml += `<div class="text-danger">Missing prerequisite(s): ${missingText}</div>`;
            } else if (missingClauses.length && overrideActive) {
                infoHtml += `<div class="text-warning">Missing prerequisite(s) are overridden by the user.</div>`;
            } else {
                infoHtml += `<div class="text-success">Prerequisites satisfied with prior courses.</div>`;
            }

            if (completedSet.has(row.courseId)) {
                infoHtml += `<div class="text-info">Already marked complete in completed courses.</div>`;
            }

            if (row.grade && ['C-','D+','D','D-','F','NC'].includes(row.grade)) {
                warnings.push(`${termLabelForIndex(semIndex)}, ${row.courseId}: grade ${row.grade} is below C.`);
                infoHtml += `<div class="text-warning">UTD requires C or better for this course.</div>`;
            } else if (row.grade === 'I') {
                infoHtml += `<div class="text-warning">Incomplete: excluded from GPA; converts to F if not completed in time.</div>`;
            }

            info.innerHTML = infoHtml;
        });
    });

    if (!summary) return;

    const gpa = calculateGPA();
    const semesterGpaHtml = gpa.semesterGPAs.map((value, idx) => {
        const label = value === null ? 'N/A' : value;
        return `<div class="me-3"><strong>${termLabelForIndex(idx)}:</strong> ${label}</div>`;
    }).join('');

    let gpaSummary = `
        <div class="alert alert-info mb-3 py-3">
            <div class="d-flex flex-wrap align-items-center gap-3">
                <div><strong>Semester GPA</strong></div>
                ${semesterGpaHtml}
                <div><strong>Total GPA:</strong> ${gpa.totalGPA === null ? 'N/A' : gpa.totalGPA}</div>
                <div><strong>Major GPA:</strong> ${gpa.majorGPA === null ? 'N/A' : gpa.majorGPA}</div>
                <div><strong>Graded Credits:</strong> ${gpa.totalCredits}</div>
                ${gpa.unknownCredits.length ? `<div class="text-warning"><strong>Credits unknown (excluded from GPA):</strong> ${[...new Set(gpa.unknownCredits)].join(', ')}</div>` : ''}
            </div>
        </div>
    `;

    if (progressData && progressData.length) {
        gpaSummary += '<div class="alert alert-light border mb-3 py-2 small"><strong>Requirement groups:</strong> ' +
            progressData.map(g => g.name + ' ' + (g.completedCredits + g.plannedCredits) + '/' + g.creditsRequired + ' SCH').join(' · ') + '</div>';
    }
    if (warnings.length === 0) {
        summary.innerHTML = `${gpaSummary}<div class="alert alert-success mb-0">No prerequisite or grade warnings detected. Your schedule plan looks valid.</div>`;
    } else {
        summary.innerHTML = `${gpaSummary}<div class="alert alert-warning mb-0"><strong>Validation warnings:</strong><ul class="mb-0 mt-2">${warnings.slice(0, 6).map(w => `<li>${w}</li>`).join('')}</ul></div>`;
    }
}

// ------------------ CometHelp Chat Integration ------------------
function appendCometMessage(who, text) {
    if (!cometChat) return;
    const el = document.createElement('div');
    el.className = who === 'user' ? 'text-end mb-2' : 'text-start mb-2';
    el.innerHTML = `<div style="display:inline-block; max-width:85%; padding:8px 10px; border-radius:10px; ${who==='user' ? 'background:#dbeafe;' : 'background:#f1f5f9;'}">${text}</div>`;
    cometChat.appendChild(el);
    cometChat.scrollTop = cometChat.scrollHeight;
}

function getScheduleSummary() {
    if (!builderState || !builderState.semesters) return 'No schedule loaded.';
    const lines = [];
    builderState.semesters.forEach((sem, i) => {
        const courses = sem.rows.map(r => r.courseId || '(empty)').join(', ');
        lines.push(`Semester ${i+1}: ${courses}`);
    });
    return lines.join('\n');
}

async function sendToCometHelp(message, includeSchedule=true) {
    appendCometMessage('user', message || '[Analyze schedule]');
    appendCometMessage('assistant', 'CometHelp is thinking...');
    try {
        const semLimits = Array.from(semCreditLimits).map(input => Number(input.value) || 15);
        
        // Dynamically get completed and transfer inputs
        const rawInput = completedInput ? completedInput.value : '';
        const rawTransfer = transferInput ? transferInput.value : '';
        const completed = rawInput.split(',').map(item => item.trim().toUpperCase()).filter(item => item.length > 0);
        const transfer = rawTransfer.split(',').map(item => item.trim().toUpperCase()).filter(item => item.length > 0);
        
        const payload = { 
            message: message || 'Please analyze my schedule and suggest improvements.', 
            schedule: includeSchedule ? builderState : null,
            semester_limits: semLimits,
            completed,
            transfer,
            selected_map: currentMap
        };
        const resp = await fetch('/api/comethelp', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) });
        const data = await resp.json();
        // remove the 'thinking' placeholder
        if (cometChat && cometChat.lastChild) cometChat.removeChild(cometChat.lastChild);
        appendCometMessage('assistant', data.reply || 'Sorry, CometHelp could not respond.');
    } catch (err) {
        if (cometChat && cometChat.lastChild) cometChat.removeChild(cometChat.lastChild);
        appendCometMessage('assistant', `Error: ${err.message || err}`);
    }
}

function showPane(name) {
    if (name === 'comet') {
        if (planPane) planPane.classList.add('d-none');
        if (cometPane) cometPane.classList.remove('d-none');
        if (planTabBtn) planTabBtn.classList.remove('active');
        if (cometTabBtn) cometTabBtn.classList.add('active');
    } else {
        if (cometPane) cometPane.classList.add('d-none');
        if (planPane) planPane.classList.remove('d-none');
        if (cometTabBtn) cometTabBtn.classList.remove('active');
        if (planTabBtn) planTabBtn.classList.add('active');
    }
}

if (cometToggleBtn) {
    cometToggleBtn.addEventListener('click', () => {
        showPane('comet');
        appendCometMessage('assistant', 'Hello — I am CometHelp. Ask me to analyze your schedule or type a question.');
    });
}

if (planTabBtn) planTabBtn.addEventListener('click', () => showPane('plan'));
if (cometTabBtn) cometTabBtn.addEventListener('click', () => showPane('comet'));

if (cometSend) {
    cometSend.addEventListener('click', () => {
        const txt = cometInput.value.trim();
        if (!txt) return;
        cometInput.value = '';
        sendToCometHelp(txt, true);
    });
}

if (cometInput) {
    cometInput.addEventListener('keydown', (e) => {
        if (e.key === 'Enter') {
            const txt = cometInput.value.trim();
            if (!txt) return;
            cometInput.value = '';
            sendToCometHelp(txt, true);
        }
    });
}

if (cometAnalyze) {
    cometAnalyze.addEventListener('click', () => {
        sendToCometHelp('Analyze schedule and suggest improvements.', true);
    });
}


// ------------------ Start term, catalog year, major ------------------
const startTermSelect = document.getElementById('startTermSelect');
const majorSelect = document.getElementById('majorSelect');
const summerSwitch = document.getElementById('summerSwitch');
const catalogNote = document.getElementById('catalogNote');
const saveStatus = document.getElementById('saveStatus');
const savePlanBtn = document.getElementById('savePlanBtn');

function currentStartTerm() {
    // Query DOM directly: roadmap preview renders before the consts below init.
    const el = document.getElementById('startTermSelect');
    return el ? el.value : '2026FA';
}
function includeSummers() {
    const el = document.getElementById('summerSwitch');
    return !!(el && el.checked);
}
function termLabelForIndex(index) {
    try {
        const seq = window.UTDTerms.termSequence(currentStartTerm(), index + 1, includeSummers());
        return seq[index].label;
    } catch (e) {
        return 'Semester ' + (index + 1);
    }
}
function expectedGraduationLabel(termCount) {
    if (!termCount) return '';
    return termLabelForIndex(termCount - 1);
}
function selectedMajorId() {
    const el = document.getElementById('majorSelect');
    return el && el.value ? el.value : 'bs-computer-science';
}
function selectedMajorLabel() {
    const el = document.getElementById('majorSelect');
    const opt = el && el.options[el.selectedIndex];
    return opt ? opt.textContent.trim() : 'Computer Science (BS)';
}
function refreshCatalogNote() {
    if (!catalogNote || !window.UTDTerms) return;
    const info = window.UTDTerms.catalogForStartTerm(currentStartTerm());
    const verifiedMap = window.requirementsVerified || {};
    const majorId = selectedMajorId();
    const byYear = verifiedMap[majorId] || {};
    const hasData = Object.prototype.hasOwnProperty.call(byYear, String(info.catalogYear));
    const isVerified = !info.provisional && byYear[String(info.catalogYear)] === true;
    // Disable majors with no requirements data for this catalog year
    // (e.g. programs introduced in the 2026 catalog for 2025 starters).
    if (majorSelect) {
        Array.from(majorSelect.options).forEach(opt => {
            if (!opt.value) return;
            const years = verifiedMap[opt.value] || {};
            opt.disabled = !Object.prototype.hasOwnProperty.call(years, String(info.catalogYear));
        });
    }
    catalogNote.textContent = 'Catalog: ' + info.label + '. ' +
        (!hasData
            ? selectedMajorLabel() + ' is not in the ' + info.catalogYear + ' catalog data — pick a later start term or another major. '
            : isVerified
            ? selectedMajorLabel() + ' requirements verified against the official ' + info.catalogYear + ' catalog. '
            : selectedMajorLabel() + ' requirements are unverified/provisional for this start term. ') +
        'Confirm with your advisor. Course term availability is assumed, not guaranteed.';
    const majorHelp = document.getElementById('majorHelp');
    if (majorHelp) {
        majorHelp.textContent = isVerified
            ? selectedMajorLabel() + ' requirements verified for the ' + info.catalogYear + ' catalog. Other schools coming school by school. Confirm with your advisor.'
            : 'Verified ECS majors are available for their catalog years; other schools coming school by school. Confirm with your advisor.';
    }
    if (mapSelect && mapSelect.value !== info.mapKey) {
        mapSelect.value = info.mapKey;
        currentMap = info.mapKey;
        if (previewContainer) renderMapPreview(currentMap);
    }
}
if (startTermSelect) startTermSelect.addEventListener('change', () => { refreshCatalogNote(); scheduleAutosave(); });
if (summerSwitch) summerSwitch.addEventListener('change', () => { scheduleAutosave(); });
if (majorSelect) majorSelect.addEventListener('change', () => { refreshCatalogNote(); scheduleAutosave(); });
refreshCatalogNote();

// ------------------ Firebase plan save / load ------------------
// Stores inputs only (users/{uid}/plans/default); GPA/progress recomputed.
// Bypass mode is local-only and never writes to Firestore.
let autosaveTimer = null;
let planLoadedForUid = null;

function setSaveStatus(text) {
    if (saveStatus) saveStatus.textContent = text;
}
function collectPlanState() {
    const info = window.UTDTerms.catalogForStartTerm(currentStartTerm());
    return {
        name: 'default',
        majorId: majorSelect ? majorSelect.value : 'bs-computer-science',
        catalogYear: info.catalogYear,
        governingCatalogYear: info.governingCatalogYear,
        catalogProvisional: info.provisional,
        startTerm: currentStartTerm(),
        selectedMap: currentMap,
        completed: completedInput ? completedInput.value : '',
        transfer: transferInput ? transferInput.value : '',
        creditLimit: creditInput ? Number(creditInput.value) || 15 : 15,
        semesterLimits: Array.from(semCreditLimits).map(i => Number(i.value) || 15),
        toggles: {
            finishEarly: !!(finishEarlySwitch && finishEarlySwitch.checked),
            summers: includeSummers()
        },
        terms: builderState.semesters.map((sem, idx) => ({
            termId: window.UTDTerms.termSequence(currentStartTerm(), idx + 1, includeSummers())[idx].id,
            rows: sem.rows.map(r => ({
                courseId: r.courseId || '',
                grade: r.grade || '',
                source: r.grade === 'T' ? 'transfer' : 'utd',
                overridePrereqs: r.overridePrereqs === true,
                groupId: r.groupId || '',
                slotId: r.slotId || '',
                options: r.options || [],
                choiceLabel: r.choiceLabel || '',
                slotTitle: r.slotTitle || '',
                credits: r.credits || null
            }))
        }))
    };
}
function applyPlanState(plan) {
    if (!plan) return;
    if (majorSelect && plan.majorId) majorSelect.value = plan.majorId;
    if (startTermSelect && plan.startTerm) startTermSelect.value = plan.startTerm;
    if (summerSwitch && plan.toggles) summerSwitch.checked = plan.toggles.summers === true;
    if (finishEarlySwitch && plan.toggles) finishEarlySwitch.checked = plan.toggles.finishEarly === true;
    if (completedInput && typeof plan.completed === 'string') completedInput.value = plan.completed;
    if (transferInput && typeof plan.transfer === 'string') transferInput.value = plan.transfer;
    if (creditInput && plan.creditLimit) creditInput.value = plan.creditLimit;
    if (Array.isArray(plan.semesterLimits)) {
        semCreditLimits.forEach((input, i) => {
            if (plan.semesterLimits[i] != null) input.value = plan.semesterLimits[i];
        });
    }
    if (mapSelect && plan.selectedMap) { mapSelect.value = plan.selectedMap; currentMap = plan.selectedMap; }
    refreshCatalogNote();
    if (Array.isArray(plan.terms) && plan.terms.length) {
        builderState.semesters = plan.terms.map(term => ({
            rows: (term.rows && term.rows.length ? term.rows : [{ courseId: '', grade: '' }]).map(r => {
                const legacy = { FREE_ELECTIVES: 'free-electives', LPC: 'core', CREATIVE_ARTS: 'core', AM_HISTORY: 'core', SOC_BEHAV: 'core', LIFE_PHYS: 'core', COMP_AREA: 'core',
                    CS_TECH_ELECTIVE_1: 'major-technical-electives', CS_TECH_ELECTIVE_2: 'major-technical-electives', CS_TECH_ELECTIVE_3: 'major-technical-electives' };
                const isLegacy = legacy[r.courseId];
                return {
                    courseId: isLegacy ? '' : (r.courseId || ''),
                    grade: r.grade || '',
                    overridePrereqs: r.overridePrereqs === true,
                    groupId: r.groupId || isLegacy || '',
                    slotId: r.slotId || (isLegacy ? 'legacy-' + r.courseId : ''),
                    options: r.options || [],
                    choiceLabel: r.choiceLabel || (isLegacy ? 'Legacy placeholder — pick a real course' : ''),
                    slotTitle: r.slotTitle || (isLegacy ? r.courseId : ''),
                    credits: r.credits || null
                };
            })
        }));
        if (document.getElementById('semesterBuilderRows')) renderSemesterBuilder();
    }
}
async function savePlanNow() {
    if (window.bypassMode || !window.currentUser) {
        setSaveStatus('Local only (bypass mode) — not saved to your account');
        return;
    }
    if (!window.planStore) { setSaveStatus('Save unavailable'); return; }
    setSaveStatus('Saving…');
    try {
        await window.planStore.save(collectPlanState());
        const now = new Date();
        setSaveStatus('Saved ' + now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }));
    } catch (err) {
        console.error('Save failed', err);
        setSaveStatus('Save failed — check Firestore rules, then retry');
    }
}
function scheduleAutosave() {
    if (window.bypassMode || !window.currentUser) {
        setSaveStatus('Local only (bypass mode) — not saved to your account');
        return;
    }
    clearTimeout(autosaveTimer);
    autosaveTimer = setTimeout(savePlanNow, 1500);
}
if (savePlanBtn) savePlanBtn.addEventListener('click', savePlanNow);
window.addEventListener('auth-changed', async (event) => {
    const user = event.detail && event.detail.user;
    if (!user) {
        planLoadedForUid = null;
        if (event.detail && event.detail.bypass) {
            setSaveStatus('Local only (bypass mode) — not saved to your account');
        }
        return;
    }
    if (planLoadedForUid === user.uid) return;
    planLoadedForUid = user.uid;
    try {
        const plan = window.planStore ? await window.planStore.load() : null;
        if (plan) {
            applyPlanState(plan);
            setSaveStatus('Loaded saved plan');
        } else {
            setSaveStatus('No saved plan yet — changes autosave');
        }
    } catch (err) {
        console.error('Load failed', err);
        setSaveStatus('Could not load saved plan — check Firestore rules');
    }
});
// Autosave on builder/parameter edits (delegated, debounced).
document.addEventListener('change', (event) => {
    if (event.target.closest && event.target.closest('#builderContainer, #plannerForm')) {
        scheduleAutosave();
    }
});
