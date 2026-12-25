/*
 * UTD GPA calculation (authored Dec 25, 2026).
 * Rules: UT Dallas Undergraduate Catalog, Academic Policies.
 * https://catalog.utdallas.edu/2026/undergraduate/policies/academic
 * Grade points are stored in thousandths and all arithmetic is integer
 * arithmetic, so rounding from the fourth to the third decimal is exact
 * (half-up; the catalog does not specify tie-breaking).
 */
(function (root, factory) {
    var api = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.UTDGPA = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    // Points per semester credit hour, in thousandths.
    var GRADE_POINTS_MILLI = {
        'A+': 4000, 'A': 4000, 'A-': 3670,
        'B+': 3330, 'B': 3000, 'B-': 2670,
        'C+': 2330, 'C': 2000, 'C-': 1670,
        'D+': 1330, 'D': 1000, 'D-': 670,
        'F': 0,
        'NF': 0 // counts like F if it ever appears (older catalogs)
    };

    // Grades excluded from GPA numerator AND denominator.
    var GPA_EXCLUDED = { 'CR': true, 'NC': true, 'I': true, 'W': true, 'AU': true, 'T': true, '': true };

    var GRADE_OPTIONS = ['', 'A+', 'A', 'A-', 'B+', 'B', 'B-', 'C+', 'C', 'C-',
        'D+', 'D', 'D-', 'F', 'CR', 'NC', 'I', 'W', 'AU', 'T'];

    // C-or-better: satisfies major requirements / prerequisites.
    // CR means C work or better; T is transfer/AP credit.
    var PASSING_GRADES = { 'A+': true, 'A': true, 'A-': true, 'B+': true, 'B': true,
        'B-': true, 'C+': true, 'C': true, 'CR': true, 'T': true };

    function normalizeGrade(grade) {
        return String(grade == null ? '' : grade).trim().toUpperCase();
    }

    function isKnownGrade(grade) {
        var g = normalizeGrade(grade);
        return Object.prototype.hasOwnProperty.call(GRADE_POINTS_MILLI, g) ||
            Object.prototype.hasOwnProperty.call(GPA_EXCLUDED, g);
    }

    function isPassingGrade(grade) {
        return PASSING_GRADES[normalizeGrade(grade)] === true;
    }

    function isGpaBearing(grade, source) {
        var g = normalizeGrade(grade);
        if (source && String(source).toLowerCase() !== 'utd') return false;
        return Object.prototype.hasOwnProperty.call(GRADE_POINTS_MILLI, g);
    }

    // Round (qualityMilli / credits) to thousandths, half-up, exactly.
    // qualityMilli = sum(pointsMilli * credits); GPA = qualityMilli / (1000 * credits).
    // Rounded GPA in thousandths = floor((2*qualityMilli + credits) / (2*credits))... 
    // simpler: floor((qualityMilli / credits) + 0.5) using integer math.
    function roundedMilli(qualityMilli, credits) {
        if (!credits) return null;
        // value in thousandths = qualityMilli / credits; round half-up:
        return Math.floor((2 * qualityMilli + credits) / (2 * credits));
    }

    function formatGPA(milli) {
        if (milli === null || milli === undefined) return null;
        var whole = Math.floor(milli / 1000);
        var frac = String(milli % 1000);
        while (frac.length < 3) frac = '0' + frac;
        return whole + '.' + frac;
    }

    function validateAttempt(a) {
        var g = normalizeGrade(a && a.grade);
        if (g && !isKnownGrade(g)) {
            throw new Error('Unknown grade: ' + a.grade);
        }
        return g;
    }

    // attempts: [{courseId, canonicalId?, credits, grade, termIndex, source?, repeatable?, major?}]
    // Returns {milli, display, credits} or null-valued fields when no GPA-bearing hours.
    function gpaFromAttempts(attempts) {
        var qualityMilli = 0;
        var credits = 0;
        (attempts || []).forEach(function (a) {
            var g = validateAttempt(a);
            if (!isGpaBearing(g, a.source)) return;
            var cr = Number(a.credits);
            if (!cr || cr <= 0) return;
            qualityMilli += GRADE_POINTS_MILLI[g] * cr;
            credits += cr;
        });
        var milli = roundedMilli(qualityMilli, credits);
        return { milli: milli, display: formatGPA(milli), credits: credits };
    }

    // Apply UTD repeat rules for cumulative/major GPA:
    // first repeat substitutes for the original; a second repeat means
    // both repeats count (original still excluded). Repeatable-for-credit
    // courses count every attempt. Only GPA-bearing UTD attempts participate;
    // excluded-grade attempts (CR/NC/I/W/AU/T/transfer) are left untouched
    // (they never enter GPA anyway).
    function applyRepeatRules(attempts) {
        var groups = {};
        var order = [];
        (attempts || []).forEach(function (a, idx) {
            var g = validateAttempt(a);
            var key = a.canonicalId || a.courseId || ('row-' + idx);
            if (!groups[key]) { groups[key] = []; order.push(key); }
            groups[key].push({ attempt: a, grade: g, idx: idx });
        });
        var kept = [];
        order.forEach(function (key) {
            var entries = groups[key];
            var bearing = entries.filter(function (e) {
                return isGpaBearing(e.grade, e.attempt.source) && !e.attempt.repeatable;
            });
            if (bearing.length <= 1) {
                entries.forEach(function (e) { kept.push(e); });
                return;
            }
            // Sort bearing attempts by termIndex (stable by input order).
            var sorted = bearing.slice().sort(function (x, y) {
                var tx = x.attempt.termIndex == null ? x.idx : x.attempt.termIndex;
                var ty = y.attempt.termIndex == null ? y.idx : y.attempt.termIndex;
                return tx - ty || x.idx - y.idx;
            });
            var dropIdx = sorted[0].idx; // original excluded once a repeat exists
            entries.forEach(function (e) {
                if (e.idx !== dropIdx) kept.push(e);
            });
        });
        kept.sort(function (x, y) { return x.idx - y.idx; });
        return kept.map(function (e) { return e.attempt; });
    }

    function termGPA(attempts, termIndex) {
        // Term GPA as taken that term (no repeat substitution restatement).
        return gpaFromAttempts((attempts || []).filter(function (a) {
            return a.termIndex === termIndex;
        }));
    }

    function cumulativeGPA(attempts) {
        return gpaFromAttempts(applyRepeatRules(attempts));
    }

    function majorGPA(attempts) {
        return gpaFromAttempts(applyRepeatRules((attempts || []).filter(function (a) {
            return a.major === true;
        })));
    }

    return {
        GRADE_POINTS_MILLI: GRADE_POINTS_MILLI,
        GRADE_OPTIONS: GRADE_OPTIONS,
        normalizeGrade: normalizeGrade,
        isKnownGrade: isKnownGrade,
        isPassingGrade: isPassingGrade,
        isGpaBearing: isGpaBearing,
        roundedMilli: roundedMilli,
        formatGPA: formatGPA,
        gpaFromAttempts: gpaFromAttempts,
        applyRepeatRules: applyRepeatRules,
        termGPA: termGPA,
        cumulativeGPA: cumulativeGPA,
        majorGPA: majorGPA
    };
});
