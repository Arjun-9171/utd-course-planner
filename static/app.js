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

        if (data.roadmap && data.roadmap.length > 0 && !data.roadmap[0].error) {
            initializeBuilder(data.roadmap);
            if (previewCard) previewCard.style.display = 'none';
        }
        renderRoadmap(data.roadmap, currentMap);
        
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
                    '<div class="progress" style="height:8px"><div class="progress-bar" style="width:' + pct + '%;background-color:' + (window.UTDDiagram ? window.UTDDiagram.groupColor(g.groupId) : '#198754') + '"></div></div></div>';
            }).join('') + '</div>';
        outputContainer.appendChild(prog);
    }

    const diagramHost = document.createElement('div');
    diagramHost.id = 'pathwayDiagram';
    outputContainer.appendChild(diagramHost);
    renderDiagram();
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
        const rows = term.courses.filter(course => !course.completed).map(course => ({ courseId: course.id || '', grade: '', overridePrereqs: false, groupId: course.groupId || '', slotId: course.slotId || '', options: course.options || [], choiceLabel: course.choiceLabel || '', slotTitle: course.title || '', credits: course.credits, corequisiteOf: course.corequisiteOf || null, groupKind: course.groupKind || '' }));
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
    renderDiagram();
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
                credits: r.credits || null,
                corequisiteOf: r.corequisiteOf || null,
                groupKind: r.groupKind || ''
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
                    credits: r.credits || null,
                    corequisiteOf: r.corequisiteOf || null,
                    groupKind: r.groupKind || ''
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


// ------------------ Phase 5: graduation pathway diagram ------------------
// Renders from builderState so grade entry, choice picks, and term moves
// reflect immediately. Pure math lives in static/diagram.js (UTDDiagram).
let diagramShowEdges = true;
let diagramShowCritical = false;
let diagramSelectedKey = null;
let diagramRendering = false;

function diagramEsc(value) {
    return String(value == null ? '' : value)
        .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

function diagramPriorCredits() {
    const prior = [];
    completedSet.forEach(cid => prior.push({ courseId: cid, source: 'utd' }));
    transferSet.forEach(cid => {
        if (!completedSet.has(cid)) prior.push({ courseId: cid, source: 'transfer' });
    });
    return prior;
}

function diagramTermCaps(termCount) {
    const caps = [];
    const fallback = Number(creditInput && creditInput.value) || 15;
    for (let i = 0; i < termCount; i++) {
        const input = semCreditLimits && semCreditLimits[i];
        caps.push(input ? (Number(input.value) || fallback) : Math.max(fallback, 18));
    }
    return caps;
}

function diagramSummerTerms(termCount) {
    const summers = {};
    try {
        const seq = window.UTDTerms.termSequence(currentStartTerm(), termCount, includeSummers());
        seq.forEach((t, i) => { if (t.isSummer) summers[i] = true; });
    } catch (e) { /* labels fall back; caps stay non-summer */ }
    return summers;
}

function renderDiagram() {
    const host = document.getElementById('pathwayDiagram');
    if (!host || !window.UTDDiagram || diagramRendering) return;
    if (!builderState.semesters.length) return;
    diagramRendering = true;
    try {
        const D = window.UTDDiagram;
        const nodes = D.buildNodes(builderState.semesters, diagramPriorCredits(), catalogData);
        const edges = D.buildEdges(nodes, catalogData);
        const warnings = D.detectWarnings(nodes, edges, catalogData, {
            termCaps: diagramTermCaps(builderState.semesters.length),
            summerTerms: diagramSummerTerms(builderState.semesters.length),
            planCourseIds: planCourseIds
        });
        const warnByNode = {};
        warnings.forEach(w => {
            if (w.nodeKey && w.severity === 'warning') {
                (warnByNode[w.nodeKey] = warnByNode[w.nodeKey] || []).push(w);
            }
        });
        const summary = D.summarize(nodes);
        const critical = D.criticalPath(nodes, edges);
        const criticalKeys = {};
        critical.keys.forEach(k => { criticalKeys[k] = true; });
        const gradLabel = summary.lastTermIndex !== null
            ? termLabelForIndex(summary.lastTermIndex) : '—';
        const earliestIdx = (summary.currentTermIndex !== null && critical.length)
            ? summary.currentTermIndex + critical.length - 1 : null;
        const earliestLabel = earliestIdx !== null ? termLabelForIndex(earliestIdx) : '—';
        const warningCount = warnings.filter(w => w.severity === 'warning').length;

        const legendGroups = [];
        const seenGroups = {};
        (progressData || []).forEach(g => {
            if (!seenGroups[g.groupId]) {
                seenGroups[g.groupId] = true;
                legendGroups.push({ id: g.groupId, name: g.name });
            }
        });
        const legendHtml =
            '<span><span class="swatch" style="background:#e6f4ea"></span>Completed</span>' +
            '<span><span class="swatch" style="background:#fff4e0"></span>Current term</span>' +
            '<span><span class="swatch" style="background:#ffffff"></span>Planned</span>' +
            '<span><span class="swatch" style="background:#f3e8f7"></span>Choice unpicked</span>' +
            '<span><span class="swatch" style="background:#fdecea"></span>Warning</span>' +
            legendGroups.map(g =>
                '<span><span class="swatch" style="background:' + D.groupColor(g.id) +
                '"></span>' + diagramEsc(g.name) + '</span>').join('');

        const priorNodes = nodes.filter(n => n.prior);
        const columns = [];
        if (priorNodes.length) {
            columns.push({ termIndex: -1, label: 'Prior credit', nodes: priorNodes });
        }
        builderState.semesters.forEach((sem, i) => {
            columns.push({
                termIndex: i, label: termLabelForIndex(i),
                nodes: nodes.filter(n => n.termIndex === i && !n.empty)
            });
        });

        const columnsHtml = columns.map(col => {
            const credits = col.nodes.reduce((sum, n) =>
                sum + (n.credits === null ? 0 : n.credits), 0);
            const termWarnings = warnings.filter(w =>
                w.termIndex === col.termIndex && w.severity === 'warning');
            const nodesHtml = col.nodes.length ? col.nodes.map(node => {
                const hasWarning = !!warnByNode[node.key];
                const state = D.courseState(node, summary.currentTermIndex, hasWarning);
                const groupName = ((progressData || []).find(g => g.groupId === node.groupId) || {}).name || node.groupId;
                const badges = [];
                if (node.prior) badges.push('<span class="diagram-badge">' +
                    (node.priorSource === 'transfer' ? 'Transfer/AP' : 'UTD completed') + '</span>');
                if (node.grade && !node.prior) badges.push('<span class="diagram-badge">Grade ' + diagramEsc(node.grade) + '</span>');
                if (node.choiceUnpicked) badges.push('<span class="diagram-badge">Pick a course</span>');
                if (hasWarning) badges.push('<span class="diagram-badge badge-warning">⚠ ' +
                    warnByNode[node.key].length + ' warning' + (warnByNode[node.key].length > 1 ? 's' : '') + '</span>');
                if (diagramShowCritical && criticalKeys[node.key]) {
                    badges.push('<span class="diagram-badge badge-critical">Critical path</span>');
                }
                const draggable = node.prior ? '' : ' draggable="true"';
                return '<div class="diagram-node state-' + state +
                    (diagramShowCritical && criticalKeys[node.key] ? ' node-critical' : '') +
                    ' rounded shadow-sm p-2 mb-2" tabindex="0" role="button"' + draggable +
                    ' data-node-key="' + node.key + '" data-term-index="' + node.termIndex +
                    '" data-row-index="' + node.rowIndex + '"' +
                    ' style="border-left-color:' + D.groupColor(node.groupId) + '"' +
                    ' aria-label="' + diagramEsc((node.courseId || node.title) + ', ' + state) + '">' +
                    '<div class="d-flex justify-content-between align-items-start">' +
                    '<span class="badge course-badge p-1">' + diagramEsc(node.courseId || 'CHOICE') + '</span>' +
                    '<span class="text-muted small fw-bold">' +
                    (node.credits === null ? '? cr' : node.credits + ' cr') + '</span></div>' +
                    '<div class="fw-semibold small mt-1">' + diagramEsc(node.title) + '</div>' +
                    (groupName ? '<div class="small text-secondary">' + diagramEsc(groupName) + '</div>' : '') +
                    (badges.length ? '<div class="d-flex flex-wrap gap-1 mt-1">' + badges.join('') + '</div>' : '') +
                    '</div>';
            }).join('') : '<div class="text-center py-3 bg-white border rounded small text-muted">No courses</div>';
            return '<div class="diagram-term" data-term-index="' + col.termIndex + '">' +
                '<div class="diagram-term-card rounded-3 shadow-sm p-2 bg-light">' +
                '<div class="diagram-term-header bg-light pb-2">' +
                '<div class="d-flex justify-content-between align-items-center">' +
                '<h6 class="mb-0 fw-bold text-success">' + diagramEsc(col.label) + '</h6>' +
                (col.termIndex >= 0 ? '<span class="badge bg-primary rounded-pill">Term ' + (col.termIndex + 1) + '</span>' : '') +
                '</div><div class="small text-muted">' + credits + ' SCH' +
                (termWarnings.length ? ' · <span class="text-danger fw-semibold">' +
                    termWarnings.length + ' warning' + (termWarnings.length > 1 ? 's' : '') + '</span>' : '') +
                '</div></div>' + nodesHtml + '</div></div>';
        }).join('');

        const warningsHtml = warnings.length
            ? '<div class="alert ' + (warningCount ? 'alert-warning' : 'alert-info') +
              ' py-2 small mb-3"><strong>Diagram checks:</strong><ul class="mb-0 mt-1">' +
              warnings.slice(0, 12).map(w => '<li>' +
                  (w.termIndex >= 0 ? diagramEsc(termLabelForIndex(w.termIndex)) + ' — ' : '') +
                  diagramEsc(w.message) + '</li>').join('') +
              (warnings.length > 12 ? '<li>…and ' + (warnings.length - 12) + ' more.</li>' : '') +
              '</ul><div class="mt-1">Warnings never reorder your plan — move courses yourself below or in the builder.</div></div>'
            : '<div class="alert alert-success py-2 small mb-3">No diagram warnings: prerequisites, corequisites, duplicates, and term loads check out.</div>';

        host.innerHTML =
            '<div class="diagram-toolbar mb-2">' +
            '<div class="form-check form-switch mb-0">' +
            '<input class="form-check-input" type="checkbox" id="diagramEdgesToggle"' +
            (diagramShowEdges ? ' checked' : '') + '>' +
            '<label class="form-check-label small fw-semibold" for="diagramEdgesToggle">Prerequisite lines</label></div>' +
            '<div class="form-check form-switch mb-0">' +
            '<input class="form-check-input" type="checkbox" id="diagramCriticalToggle"' +
            (diagramShowCritical ? ' checked' : '') + '>' +
            '<label class="form-check-label small fw-semibold" for="diagramCriticalToggle">Critical path</label></div>' +
            '<button type="button" class="btn btn-sm btn-outline-secondary" id="diagramCopyBtn">Copy summary</button>' +
            '<button type="button" class="btn btn-sm btn-outline-secondary" id="diagramPrintBtn">Print pathway</button>' +
            '<span class="small text-muted ms-auto">Est. graduation <strong>' + diagramEsc(gradLabel) +
            '</strong> · ' + summary.remainingCredits + ' SCH remaining' +
            (summary.unknownCreditCourses ? ' (+' + summary.unknownCreditCourses + ' unknown-credit)' : '') +
            '</span></div>' +
            '<div class="small mb-2">Critical path (' + critical.length + ' course' +
            (critical.length === 1 ? '' : 's') + '): <strong>' +
            diagramEsc(critical.courseIds.join(' → ') || 'none remaining') + '</strong>' +
            (critical.length ? ' · earliest finish by chain: <strong>' + diagramEsc(earliestLabel) + '</strong>' : '') +
            '</div>' +
            '<div class="diagram-legend mb-2">' + legendHtml + '</div>' +
            warningsHtml +
            '<div id="diagramDetail"></div>' +
            '<div class="diagram-scroll"><div class="diagram-canvas" id="diagramCanvas">' +
            '<svg class="diagram-edges" id="diagramEdges" aria-hidden="true">' +
            '<defs><marker id="diagramArrow" viewBox="0 0 10 10" refX="9" refY="5" ' +
            'markerWidth="7" markerHeight="7" orient="auto-start-reverse">' +
            '<path d="M0,0 L10,5 L0,10 z" fill="#6c757d"></path></marker></defs></svg>' +
            columnsHtml + '</div></div>' +
            '<div class="small text-muted mt-1">Hover or focus a course to trace its prerequisite chain. ' +
            'Click for details, grade entry, and move controls. Drag a course to another term, or use the move buttons.</div>';

        host._diagram = { nodes, edges, warnings, critical };
        attachDiagramListeners(host);
        if (diagramSelectedKey) renderDiagramDetail(host, diagramSelectedKey, false);
        requestAnimationFrame(() => drawDiagramEdges(host));
    } finally {
        diagramRendering = false;
    }
}

function drawDiagramEdges(host) {
    const canvas = host.querySelector('#diagramCanvas');
    const svg = host.querySelector('#diagramEdges');
    if (!canvas || !svg || !host._diagram) return;
    svg.querySelectorAll('path[data-edge]').forEach(p => p.remove());
    if (!diagramShowEdges) return;
    const canvasRect = canvas.getBoundingClientRect();
    svg.setAttribute('width', canvas.scrollWidth);
    svg.setAttribute('height', canvas.scrollHeight);
    const nodeEls = {};
    host.querySelectorAll('.diagram-node').forEach(el => {
        nodeEls[el.dataset.nodeKey] = el;
    });
    host._diagram.edges.forEach(edge => {
        const fromEl = nodeEls[edge.fromKey];
        const toEl = nodeEls[edge.toKey];
        if (!fromEl || !toEl) return;
        const a = fromEl.getBoundingClientRect();
        const b = toEl.getBoundingClientRect();
        const x1 = a.right - canvasRect.left + canvas.scrollLeft;
        const y1 = a.top + a.height / 2 - canvasRect.top + canvas.scrollTop;
        const x2 = b.left - canvasRect.left + canvas.scrollLeft;
        const y2 = b.top + b.height / 2 - canvasRect.top + canvas.scrollTop;
        const bend = Math.max(24, Math.abs(x2 - x1) / 2);
        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', 'M' + x1 + ',' + y1 + ' C' + (x1 + bend) + ',' + y1 +
            ' ' + (x2 - bend) + ',' + y2 + ' ' + x2 + ',' + y2);
        path.setAttribute('data-edge', '1');
        path.dataset.fromKey = edge.fromKey;
        path.dataset.toKey = edge.toKey;
        path.setAttribute('class',
            (edge.kind === 'coreq' ? 'edge-coreq ' : '') +
            (edge.orderOk ? '' : 'edge-bad'));
        path.setAttribute('marker-end', 'url(#diagramArrow)');
        svg.appendChild(path);
    });
}

function highlightDiagramChain(host, key) {
    if (!host._diagram) return;
    if (!key) {
        host.querySelectorAll('.diagram-node').forEach(el =>
            el.classList.remove('node-dim', 'node-highlight'));
        host.querySelectorAll('#diagramEdges path[data-edge]').forEach(p =>
            p.classList.remove('edge-dim', 'edge-highlight'));
        return;
    }
    const chain = window.UTDDiagram.chainFor(key, host._diagram.edges);
    host.querySelectorAll('.diagram-node').forEach(el => {
        const inChain = !!chain.all[el.dataset.nodeKey];
        el.classList.toggle('node-dim', !inChain);
        el.classList.toggle('node-highlight', inChain);
    });
    host.querySelectorAll('#diagramEdges path[data-edge]').forEach(p => {
        const inChain = !!chain.all[p.dataset.fromKey] && !!chain.all[p.dataset.toKey];
        p.classList.toggle('edge-dim', !inChain);
        p.classList.toggle('edge-highlight', inChain);
    });
}

function renderDiagramDetail(host, key, focusPanel) {
    const panel = host.querySelector('#diagramDetail');
    if (!panel || !host._diagram) return;
    const node = host._diagram.nodes.find(n => n.key === key);
    if (!node) { panel.innerHTML = ''; diagramSelectedKey = null; return; }
    diagramSelectedKey = key;
    const data = catalogData[node.courseId] || {};
    const groupName = ((progressData || []).find(g => g.groupId === node.groupId) || {}).name || node.groupId || '—';
    const nodeWarnings = host._diagram.warnings.filter(w => w.nodeKey === key);
    const gradeOptions = GRADE_OPTIONS.map(g =>
        '<option value="' + g + '"' + (node.grade === g ? ' selected' : '') + '>' +
        (g === '' ? 'Select grade / transfer' : g) + '</option>').join('');
    const canMove = !node.prior;
    panel.innerHTML =
        '<div class="diagram-detail card mb-3"><div class="card-body p-3">' +
        '<div class="d-flex justify-content-between align-items-start">' +
        '<div><strong>' + diagramEsc(node.courseId || 'Choice slot') + '</strong> — ' +
        diagramEsc(node.title) + '<div class="small text-muted">' +
        (node.termIndex >= 0 ? diagramEsc(termLabelForIndex(node.termIndex)) : 'Prior credit') +
        ' · ' + (node.credits === null ? 'credits unknown' : node.credits + ' SCH') +
        ' · Group: ' + diagramEsc(groupName) + '</div></div>' +
        '<button type="button" class="btn btn-sm btn-outline-secondary" id="diagramDetailClose">Close (Esc)</button></div>' +
        '<div class="small mt-2"><strong>Prerequisites:</strong> ' +
        diagramEsc(formatPrereqs(data.prereqs || [])) +
        (node.corequisiteOf ? '<br><strong>Corequisite:</strong> ' + diagramEsc(node.corequisiteOf) : '') +
        '<br><strong>Minimum grade:</strong> C or better (C- does not satisfy prerequisites)' +
        (node.choiceLabel ? '<br><strong>Choice:</strong> ' + diagramEsc(node.choiceLabel) +
            (node.options.length ? ' (' + node.options.length + ' preapproved options — pick in the builder below)' : '') : '') +
        '</div>' +
        (nodeWarnings.length ? '<ul class="small text-danger mb-2 mt-2">' +
            nodeWarnings.map(w => '<li>' + diagramEsc(w.message) + '</li>').join('') + '</ul>' : '') +
        (canMove
            ? '<div class="d-flex flex-wrap gap-2 align-items-end mt-2">' +
              '<div><label class="form-label small fw-semibold mb-1" for="diagramGradeSelect">Grade</label>' +
              '<select class="form-select form-select-sm" id="diagramGradeSelect">' + gradeOptions + '</select></div>' +
              '<button type="button" class="btn btn-sm btn-outline-primary" id="diagramMovePrev"' +
              (node.termIndex <= 0 ? ' disabled' : '') + '>← Move term earlier</button>' +
              '<button type="button" class="btn btn-sm btn-outline-primary" id="diagramMoveNext"' +
              (node.termIndex >= builderState.semesters.length - 1 ? ' disabled' : '') + '>Move term later →</button>' +
              '</div>'
            : '<div class="small text-muted mt-2">Prior credit — edit it in the Completed / Transfer inputs.</div>') +
        '</div></div>';

    const closeBtn = panel.querySelector('#diagramDetailClose');
    if (closeBtn) closeBtn.addEventListener('click', () => {
        diagramSelectedKey = null;
        panel.innerHTML = '';
        const el = host.querySelector('[data-node-key="' + key + '"]');
        if (el) el.focus();
    });
    const gradeSelect = panel.querySelector('#diagramGradeSelect');
    if (gradeSelect) gradeSelect.addEventListener('change', () => {
        const row = builderState.semesters[node.termIndex].rows[node.rowIndex];
        if (row) row.grade = gradeSelect.value;
        renderSemesterBuilder();
        scheduleAutosave();
    });
    const move = delta => {
        builderState.semesters = window.UTDDiagram.moveRow(
            builderState.semesters, node.termIndex, node.rowIndex, node.termIndex + delta);
        diagramSelectedKey = null;
        renderSemesterBuilder();
        scheduleAutosave();
    };
    const prev = panel.querySelector('#diagramMovePrev');
    const next = panel.querySelector('#diagramMoveNext');
    if (prev) prev.addEventListener('click', () => move(-1));
    if (next) next.addEventListener('click', () => move(1));
    if (focusPanel && closeBtn) closeBtn.focus();
}

function attachDiagramListeners(host) {
    const edgesToggle = host.querySelector('#diagramEdgesToggle');
    if (edgesToggle) edgesToggle.addEventListener('change', () => {
        diagramShowEdges = edgesToggle.checked;
        drawDiagramEdges(host);
    });
    const criticalToggle = host.querySelector('#diagramCriticalToggle');
    if (criticalToggle) criticalToggle.addEventListener('change', () => {
        diagramShowCritical = criticalToggle.checked;
        renderDiagram();
    });
    const printBtn = host.querySelector('#diagramPrintBtn');
    if (printBtn) printBtn.addEventListener('click', () => window.print());
    const copyBtn = host.querySelector('#diagramCopyBtn');
    if (copyBtn) copyBtn.addEventListener('click', async () => {
        const labels = builderState.semesters.map((_, i) => termLabelForIndex(i));
        const text = window.UTDDiagram.summaryText(builderState.semesters, labels, catalogData);
        try {
            await navigator.clipboard.writeText(text);
            copyBtn.textContent = 'Copied!';
        } catch (e) {
            copyBtn.textContent = 'Copy failed';
        }
        setTimeout(() => { copyBtn.textContent = 'Copy summary'; }, 2000);
    });

    host.querySelectorAll('.diagram-node').forEach(el => {
        const key = el.dataset.nodeKey;
        el.addEventListener('mouseenter', () => highlightDiagramChain(host, key));
        el.addEventListener('mouseleave', () => highlightDiagramChain(host, null));
        el.addEventListener('focus', () => highlightDiagramChain(host, key));
        el.addEventListener('blur', () => highlightDiagramChain(host, null));
        el.addEventListener('click', () => renderDiagramDetail(host, key, false));
        el.addEventListener('keydown', event => {
            if (event.key === 'Enter' || event.key === ' ') {
                event.preventDefault();
                renderDiagramDetail(host, key, true);
            }
        });
        el.addEventListener('dragstart', event => {
            event.dataTransfer.setData('text/plain', JSON.stringify({
                termIndex: Number(el.dataset.termIndex),
                rowIndex: Number(el.dataset.rowIndex)
            }));
            event.dataTransfer.effectAllowed = 'move';
        });
    });
    host.querySelectorAll('.diagram-term').forEach(col => {
        const target = Number(col.dataset.termIndex);
        if (target < 0) return;
        col.addEventListener('dragover', event => {
            event.preventDefault();
            col.classList.add('drop-target');
        });
        col.addEventListener('dragleave', () => col.classList.remove('drop-target'));
        col.addEventListener('drop', event => {
            event.preventDefault();
            col.classList.remove('drop-target');
            try {
                const src = JSON.parse(event.dataTransfer.getData('text/plain'));
                if (src.termIndex === target) return;
                builderState.semesters = window.UTDDiagram.moveRow(
                    builderState.semesters, src.termIndex, src.rowIndex, target);
                diagramSelectedKey = null;
                renderSemesterBuilder();
                scheduleAutosave();
            } catch (e) { /* not a diagram drag */ }
        });
    });
    host.onkeydown = event => {
        if (event.key === 'Escape' && diagramSelectedKey) {
            const key = diagramSelectedKey;
            diagramSelectedKey = null;
            const panel = host.querySelector('#diagramDetail');
            if (panel) panel.innerHTML = '';
            const el = host.querySelector('[data-node-key="' + key + '"]');
            if (el) el.focus();
        }
    };
}

let diagramResizeTimer = null;
window.addEventListener('resize', () => {
    clearTimeout(diagramResizeTimer);
    diagramResizeTimer = setTimeout(() => {
        const host = document.getElementById('pathwayDiagram');
        if (host) drawDiagramEdges(host);
    }, 150);
});
