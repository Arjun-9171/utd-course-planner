/*
 * Graduation pathway diagram logic (authored Dec 25, 2026, Phase 5).
 * Pure functions over builder-state terms + catalog prereq clauses so the
 * chain / warning / critical-path math is unit-testable without the DOM.
 * Prereq clauses are AND-of-ORs: [[A, B], [C]] means (A or B) and C.
 * A prerequisite is satisfied only by a course in a strictly earlier term
 * (or prior credit); C- or below does not satisfy a C-or-better rule.
 */
(function (root, factory) {
    var api = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.UTDDiagram = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // Okabe-Ito colorblind-safe palette, keyed by requirement group kind/id.
    var GROUP_COLORS = {
        'core': '#0072B2',
        'preparatory': '#E69F00',
        'major-preparatory': '#E69F00',
        'major-core': '#009E73',
        'major': '#009E73',
        'technical-electives': '#CC79A7',
        'major-technical-electives': '#CC79A7',
        'guided-electives': '#CC79A7',
        'free-electives': '#7F7F7F',
        'electives': '#56B4E9'
    };
    var FALLBACK_COLORS = ['#0072B2', '#E69F00', '#009E73', '#CC79A7',
        '#56B4E9', '#D55E00', '#7F7F7F'];

    function groupColor(groupId) {
        if (!groupId) return '#7F7F7F';
        if (GROUP_COLORS[groupId]) return GROUP_COLORS[groupId];
        var id = String(groupId).toLowerCase();
        if (id.indexOf('core') !== -1 && id.indexOf('major') === -1) return GROUP_COLORS.core;
        if (id.indexOf('prepar') !== -1) return GROUP_COLORS.preparatory;
        if (id.indexOf('free') !== -1) return GROUP_COLORS['free-electives'];
        if (id.indexOf('elective') !== -1) return GROUP_COLORS['technical-electives'];
        if (id.indexOf('major') !== -1) return GROUP_COLORS['major-core'];
        var h = 0;
        for (var i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
        return FALLBACK_COLORS[h % FALLBACK_COLORS.length];
    }

    var C_OR_BETTER = { 'A+': 1, 'A': 1, 'A-': 1, 'B+': 1, 'B': 1, 'B-': 1,
        'C+': 1, 'C': 1, 'CR': 1, 'T': 1 };
    var BELOW_C = { 'C-': 1, 'D+': 1, 'D': 1, 'D-': 1, 'F': 1, 'NF': 1, 'NC': 1 };

    function isCompletedPassing(node) {
        return node.prior === true || !!C_OR_BETTER[node.grade || ''];
    }

    // terms: builder semesters [{rows:[...]}]; prior: [{courseId, source}]
    function buildNodes(terms, prior, catalog) {
        catalog = catalog || {};
        var nodes = [];
        (prior || []).forEach(function (p, i) {
            if (!p.courseId) return;
            nodes.push({
                key: 'prior-' + i, termIndex: -1, rowIndex: i,
                courseId: p.courseId, grade: p.source === 'transfer' ? 'T' : '',
                groupId: '', slotId: '', options: [], choiceLabel: '',
                slotTitle: '', corequisiteOf: null, overridePrereqs: false,
                prior: true, priorSource: p.source || 'utd',
                credits: creditsOf(p.courseId, null, catalog),
                title: (catalog[p.courseId] || {}).title || p.courseId
            });
        });
        (terms || []).forEach(function (term, termIndex) {
            (term.rows || []).forEach(function (row, rowIndex) {
                var courseId = row.courseId || '';
                nodes.push({
                    key: 't' + termIndex + '-r' + rowIndex,
                    termIndex: termIndex, rowIndex: rowIndex,
                    courseId: courseId, grade: row.grade || '',
                    groupId: row.groupId || '', slotId: row.slotId || '',
                    options: row.options || [],
                    choiceLabel: row.choiceLabel || '',
                    slotTitle: row.slotTitle || '',
                    corequisiteOf: row.corequisiteOf || null,
                    overridePrereqs: row.overridePrereqs === true,
                    prior: false,
                    choiceUnpicked: !courseId && !!(row.slotId || row.slotTitle ||
                        (row.options && row.options.length)),
                    empty: !courseId && !row.slotId && !row.slotTitle,
                    credits: creditsOf(courseId, row.credits, catalog),
                    title: courseId
                        ? ((catalog[courseId] || {}).title || row.slotTitle || courseId)
                        : (row.slotTitle || 'Choice slot')
                });
            });
        });
        return nodes;
    }

    function creditsOf(courseId, rowCredits, catalog) {
        if (typeof rowCredits === 'number' && rowCredits > 0) return rowCredits;
        var c = courseId && catalog ? catalog[courseId] : null;
        if (c && typeof c.credits === 'number' && c.credits > 0) return c.credits;
        return null; // unknown: never guess
    }

    function nodesByCourse(nodes) {
        var map = {};
        nodes.forEach(function (n) {
            if (!n.courseId) return;
            (map[n.courseId] = map[n.courseId] || []).push(n);
        });
        return map;
    }

    // Pick which planned node represents an OR-clause for a dependent:
    // a satisfying (strictly earlier) node if one exists, else the
    // earliest planned option so the bad ordering is visible.
    function pickClauseNode(candidates, dependent) {
        var usable = candidates.filter(function (n) { return n.key !== dependent.key; });
        if (!usable.length) return null;
        var satisfying = usable.filter(function (n) {
            return n.termIndex < dependent.termIndex && isCompletedPassing(n) !== false &&
                !(n.grade && BELOW_C[n.grade]);
        });
        if (satisfying.length) {
            return satisfying.sort(function (a, b) { return b.termIndex - a.termIndex; })[0];
        }
        return usable.sort(function (a, b) { return a.termIndex - b.termIndex; })[0];
    }

    function buildEdges(nodes, catalog) {
        catalog = catalog || {};
        var byCourse = nodesByCourse(nodes);
        var edges = [];
        nodes.forEach(function (node) {
            if (!node.courseId || node.prior) return;
            var clauses = (catalog[node.courseId] || {}).prereqs || [];
            clauses.forEach(function (clause, clauseIndex) {
                var options = Array.isArray(clause) ? clause : [clause];
                var candidates = [];
                options.forEach(function (opt) {
                    (byCourse[opt] || []).forEach(function (n) { candidates.push(n); });
                });
                var from = pickClauseNode(candidates, node);
                if (!from) return; // external/missing prereq: no dangling line
                edges.push({
                    fromKey: from.key, toKey: node.key,
                    fromCourse: from.courseId, toCourse: node.courseId,
                    kind: 'prereq', clauseIndex: clauseIndex,
                    options: options.slice(),
                    orderOk: from.termIndex < node.termIndex &&
                        !(from.grade && BELOW_C[from.grade])
                });
            });
            if (node.corequisiteOf && byCourse[node.corequisiteOf]) {
                var lecture = pickClauseNode(byCourse[node.corequisiteOf], node);
                if (lecture && !edges.some(function (e) {
                    return e.fromKey === lecture.key && e.toKey === node.key;
                })) {
                    edges.push({
                        fromKey: lecture.key, toKey: node.key,
                        fromCourse: lecture.courseId, toCourse: node.courseId,
                        kind: 'coreq', clauseIndex: -1, options: [node.corequisiteOf],
                        orderOk: lecture.termIndex === node.termIndex ||
                            lecture.termIndex < node.termIndex
                    });
                }
            }
        });
        return edges;
    }

    function chainFor(key, edges) {
        var ancestors = {}, dependents = {};
        var changed = true;
        var frontier = [key];
        while (changed) {
            changed = false;
            edges.forEach(function (e) {
                if (frontier.indexOf(e.toKey) !== -1 && !ancestors[e.fromKey] &&
                        e.fromKey !== key) {
                    ancestors[e.fromKey] = true; frontier.push(e.fromKey); changed = true;
                }
            });
        }
        frontier = [key]; changed = true;
        while (changed) {
            changed = false;
            edges.forEach(function (e) {
                if (frontier.indexOf(e.fromKey) !== -1 && !dependents[e.toKey] &&
                        e.toKey !== key) {
                    dependents[e.toKey] = true; frontier.push(e.toKey); changed = true;
                }
            });
        }
        var all = {};
        Object.keys(ancestors).forEach(function (k) { all[k] = true; });
        Object.keys(dependents).forEach(function (k) { all[k] = true; });
        all[key] = true;
        return { ancestors: ancestors, dependents: dependents, all: all };
    }

    function currentTermIndex(nodes) {
        var idx = null;
        nodes.forEach(function (n) {
            if (n.prior || n.empty) return;
            if (!isCompletedPassing(n) && (idx === null || n.termIndex < idx)) {
                idx = n.termIndex;
            }
        });
        return idx;
    }

    function courseState(node, currentIdx, hasWarning) {
        if (hasWarning) return 'warning';
        if (node.prior || isCompletedPassing(node)) return 'completed';
        if (node.choiceUnpicked) return 'choice-unpicked';
        if (currentIdx !== null && node.termIndex === currentIdx) return 'in-progress';
        return 'planned';
    }

    // opts: {termCaps:[n], summerTerms:{idx:true}, planCourseIds:Set|object}
    function detectWarnings(nodes, edges, catalog, opts) {
        catalog = catalog || {}; opts = opts || {};
        var warnings = [];
        var byCourse = nodesByCourse(nodes);
        var planIds = opts.planCourseIds || null;
        function inPlan(id) {
            if (!planIds) return !!byCourse[id];
            return typeof planIds.has === 'function' ? planIds.has(id) : !!planIds[id];
        }

        nodes.forEach(function (node) {
            if (node.prior || node.empty) return;
            if (node.choiceUnpicked) {
                warnings.push({ type: 'choice-unpicked', severity: 'info',
                    nodeKey: node.key, termIndex: node.termIndex, courseId: '',
                    message: (node.slotTitle || 'Choice slot') + ' is not picked yet.' });
                return;
            }
            if (node.grade && BELOW_C[node.grade]) {
                warnings.push({ type: 'below-c', severity: 'warning',
                    nodeKey: node.key, termIndex: node.termIndex,
                    courseId: node.courseId,
                    message: node.courseId + ' grade ' + node.grade +
                        ' is below C and does not satisfy prerequisites or degree rules.' });
            }
            if (node.corequisiteOf) {
                var lectures = byCourse[node.corequisiteOf] || [];
                var ok = lectures.some(function (l) {
                    return l.key !== node.key && l.termIndex <= node.termIndex;
                });
                if (!ok && inPlan(node.corequisiteOf)) {
                    warnings.push({ type: 'coreq-split', severity: 'warning',
                        nodeKey: node.key, termIndex: node.termIndex,
                        courseId: node.courseId,
                        message: node.courseId + ' should be taken with or after ' +
                            node.corequisiteOf + ', which is scheduled later or missing.' });
                }
            }
            if (node.overridePrereqs) return;
            var clauses = (catalog[node.courseId] || {}).prereqs || [];
            clauses.forEach(function (clause) {
                var options = Array.isArray(clause) ? clause : [clause];
                var planned = [];
                options.forEach(function (opt) {
                    (byCourse[opt] || []).forEach(function (n) {
                        if (n.key !== node.key) planned.push(n);
                    });
                });
                var satisfied = planned.some(function (n) {
                    return n.termIndex < node.termIndex && !(n.grade && BELOW_C[n.grade]);
                });
                if (satisfied) return;
                var label = options.join(' or ');
                if (planned.length) {
                    warnings.push({ type: 'prereq-order', severity: 'warning',
                        nodeKey: node.key, termIndex: node.termIndex,
                        courseId: node.courseId,
                        message: node.courseId + ' needs ' + label +
                            ' in an earlier term (currently same or later term, or below C).' });
                } else if (options.some(inPlan)) {
                    warnings.push({ type: 'prereq-missing', severity: 'warning',
                        nodeKey: node.key, termIndex: node.termIndex,
                        courseId: node.courseId,
                        message: node.courseId + ' needs ' + label +
                            ' before this term; it is in the degree plan but not scheduled earlier.' });
                }
                // Clauses with no in-plan option are external: not warned here
                // (builder validation covers them), no dangling diagram line.
            });
        });

        // Duplicates (a retake after below-C is legitimate: still surface it).
        Object.keys(byCourse).forEach(function (courseId) {
            var list = byCourse[courseId];
            if (list.length < 2) return;
            var retake = list.some(function (n) { return n.grade && BELOW_C[n.grade]; });
            list.forEach(function (n) {
                if (n.prior && list.length === 2 && !retake) return;
                warnings.push({ type: 'duplicate', severity: retake ? 'info' : 'warning',
                    nodeKey: n.key, termIndex: n.termIndex, courseId: courseId,
                    message: courseId + ' appears ' + list.length + ' times in the plan' +
                        (retake ? ' (retake after a below-C grade).' : '.') });
            });
        });

        // Term overload against the student's cap (summer hard cap 12 SCH).
        var termCredits = {};
        nodes.forEach(function (n) {
            if (n.prior || n.empty || n.credits === null) return;
            termCredits[n.termIndex] = (termCredits[n.termIndex] || 0) + n.credits;
        });
        Object.keys(termCredits).forEach(function (idx) {
            var i = Number(idx);
            var cap = (opts.termCaps && opts.termCaps[i]) || 18;
            if (opts.summerTerms && opts.summerTerms[i]) cap = Math.min(cap, 12);
            if (termCredits[idx] > cap) {
                warnings.push({ type: 'overload', severity: 'warning',
                    nodeKey: null, termIndex: i, courseId: '',
                    message: 'Term ' + (i + 1) + ' is ' + termCredits[idx] +
                        ' SCH, above the ' + cap + ' SCH cap' +
                        ((opts.summerTerms && opts.summerTerms[i]) ? ' for summer.' : '.') });
            }
        });
        return warnings;
    }

    // Longest remaining prerequisite chain (in courses / terms needed).
    function criticalPath(nodes, edges) {
        var byKey = {};
        nodes.forEach(function (n) { byKey[n.key] = n; });
        var remaining = {};
        nodes.forEach(function (n) {
            if (!n.prior && !n.empty && n.courseId && !isCompletedPassing(n)) {
                remaining[n.key] = n;
            }
        });
        var incoming = {};
        edges.forEach(function (e) {
            if (e.kind !== 'prereq') return;
            if (remaining[e.toKey] && remaining[e.fromKey]) {
                (incoming[e.toKey] = incoming[e.toKey] || []).push(e.fromKey);
            }
        });
        var memo = {}, visiting = {};
        function best(key) {
            if (memo[key]) return memo[key];
            if (visiting[key]) return { length: 0, path: [] }; // cycle guard
            visiting[key] = true;
            var bestPrev = { length: 0, path: [] };
            (incoming[key] || []).forEach(function (prev) {
                var cand = best(prev);
                if (cand.length > bestPrev.length) bestPrev = cand;
            });
            visiting[key] = false;
            memo[key] = { length: bestPrev.length + 1,
                path: bestPrev.path.concat([key]) };
            return memo[key];
        }
        var winner = { length: 0, path: [] };
        Object.keys(remaining).forEach(function (key) {
            var cand = best(key);
            if (cand.length > winner.length) winner = cand;
        });
        return {
            length: winner.length,
            keys: winner.path,
            courseIds: winner.path.map(function (k) { return byKey[k].courseId; })
        };
    }

    function summarize(nodes) {
        var remainingCredits = 0, unknownCredits = 0, lastTermIndex = null;
        nodes.forEach(function (n) {
            if (n.prior || n.empty) return;
            if (lastTermIndex === null || n.termIndex > lastTermIndex) {
                lastTermIndex = n.termIndex;
            }
            if (!isCompletedPassing(n)) {
                if (n.credits === null) unknownCredits++;
                else remainingCredits += n.credits;
            }
        });
        return { remainingCredits: remainingCredits,
            unknownCreditCourses: unknownCredits,
            lastTermIndex: lastTermIndex,
            currentTermIndex: currentTermIndex(nodes) };
    }

    // Move one builder row to another term; returns new terms array.
    function moveRow(terms, fromTerm, fromRow, toTerm) {
        var copy = (terms || []).map(function (t) {
            return { rows: (t.rows || []).slice() };
        });
        if (!copy[fromTerm] || !copy[toTerm] || fromTerm === toTerm) return copy;
        var row = copy[fromTerm].rows[fromRow];
        if (!row) return copy;
        copy[fromTerm].rows.splice(fromRow, 1);
        if (!copy[fromTerm].rows.length) {
            copy[fromTerm].rows.push({ courseId: '', grade: '', overridePrereqs: false });
        }
        // Drop a lone empty placeholder in the target term.
        if (copy[toTerm].rows.length === 1 && !copy[toTerm].rows[0].courseId &&
                !copy[toTerm].rows[0].slotId) {
            copy[toTerm].rows = [];
        }
        copy[toTerm].rows.push(row);
        return copy;
    }

    function summaryText(terms, labels, catalog) {
        catalog = catalog || {};
        return (terms || []).map(function (term, i) {
            var lines = (term.rows || []).filter(function (r) {
                return r.courseId || r.slotTitle;
            }).map(function (r) {
                var id = r.courseId || '(choice: ' + (r.slotTitle || 'unpicked') + ')';
                var title = r.courseId
                    ? ((catalog[r.courseId] || {}).title || '') : '';
                var grade = r.grade ? ' [' + r.grade + ']' : '';
                return '  - ' + id + (title ? ' ' + title : '') + grade;
            });
            return (labels && labels[i] ? labels[i] : 'Term ' + (i + 1)) +
                '\n' + (lines.length ? lines.join('\n') : '  (no courses)');
        }).join('\n\n');
    }

    return {
        GROUP_COLORS: GROUP_COLORS,
        groupColor: groupColor,
        C_OR_BETTER: C_OR_BETTER,
        BELOW_C: BELOW_C,
        isCompletedPassing: isCompletedPassing,
        buildNodes: buildNodes,
        buildEdges: buildEdges,
        chainFor: chainFor,
        currentTermIndex: currentTermIndex,
        courseState: courseState,
        detectWarnings: detectWarnings,
        criticalPath: criticalPath,
        summarize: summarize,
        moveRow: moveRow,
        summaryText: summaryText
    };
});
