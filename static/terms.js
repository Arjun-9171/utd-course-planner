/*
 * Start-term / catalog-year / calendar term sequence (authored Dec 25, 2026).
 * Catalog mapping (UTD catalog naming: "2026 catalog" = 2026-27):
 *   Fall 2025, Spring 2026, Summer 2026 -> 2025 catalog
 *   Fall 2026, Spring 2027, Summer 2027 -> 2026 catalog
 *   Fall 2027 -> 2027 catalog (not yet published; provisional on 2026)
 */
(function (root, factory) {
    var api = factory();
    if (typeof module !== 'undefined' && module.exports) module.exports = api;
    root.UTDTerms = api;
})(typeof self !== 'undefined' ? self : this, function () {
    'use strict';

    var START_TERMS = [
        { id: '2025FA', label: 'Fall 2025' },
        { id: '2026SP', label: 'Spring 2026' },
        { id: '2026SU', label: 'Summer 2026' },
        { id: '2026FA', label: 'Fall 2026' },
        { id: '2027SP', label: 'Spring 2027' },
        { id: '2027SU', label: 'Summer 2027' },
        { id: '2027FA', label: 'Fall 2027' }
    ];

    function parseTerm(id) {
        var m = /^(\d{4})(FA|SP|SU)$/.exec(String(id || ''));
        if (!m) throw new Error('Unknown term id: ' + id);
        return { year: Number(m[1]), season: m[2] };
    }

    function termLabel(id) {
        var t = parseTerm(id);
        var name = t.season === 'FA' ? 'Fall' : t.season === 'SP' ? 'Spring' : 'Summer';
        return name + ' ' + t.year;
    }

    function catalogForStartTerm(id) {
        var t = parseTerm(id);
        // Academic year starting Fall Y uses catalog Y.
        var catalogYear;
        if (t.season === 'FA') catalogYear = t.year;
        else catalogYear = t.year - 1; // Spring/Summer belong to prior Fall's catalog
        var provisional = catalogYear >= 2027;
        return {
            catalogYear: provisional ? 2026 : catalogYear,
            governingCatalogYear: catalogYear,
            provisional: provisional,
            mapKey: provisional || catalogYear === 2026 ? '26-27' : '25-26',
            label: provisional
                ? catalogYear + ' catalog not yet published — planning provisionally on the 2026 catalog (unverified for your start term)'
                : catalogYear + '–' + String(catalogYear + 1).slice(2) + ' catalog'
        };
    }

    function nextTerm(id, includeSummers) {
        var t = parseTerm(id);
        if (t.season === 'FA') return (t.year + 1) + 'SP';
        if (t.season === 'SP') return includeSummers ? t.year + 'SU' : t.year + 'FA';
        return t.year + 'FA'; // SU -> FA same calendar year
    }

    // Calendar sequence of `count` terms from startTerm.
    function termSequence(startTermId, count, includeSummers) {
        parseTerm(startTermId);
        var out = [];
        var cur = startTermId;
        for (var i = 0; i < count; i++) {
            out.push({ id: cur, label: termLabel(cur), isSummer: parseTerm(cur).season === 'SU' });
            cur = nextTerm(cur, includeSummers);
        }
        return out;
    }

    return {
        START_TERMS: START_TERMS,
        parseTerm: parseTerm,
        termLabel: termLabel,
        catalogForStartTerm: catalogForStartTerm,
        nextTerm: nextTerm,
        termSequence: termSequence
    };
});
