// Shared state for the page. One test condition applies to both scenes, so
// the toolbars in sections 01 and 02 stay in sync. Every change dispatches
// 'safechange'; each scene then restarts its own timeline.
(function () {
    // Breaker: C curve, rated current 16 A. RCD: rated residual current 30 mA.
    var SCEN = {
        normal: {
            i: '10 A', ratio: '0.63', mcb: 'none: the current is below the rating',
            ia: '10.000 A', 'in': '10.000 A', id: '0 mA', rcd: 'none: the currents balance'
        },
        overload: {
            i: '40 A', ratio: '2.5', mcb: 'thermal trip in 1 to 60 s',
            ia: '40.000 A', 'in': '40.000 A', id: '0 mA', rcd: 'none: the currents balance'
        },
        short: {
            i: '1000 A', ratio: '63', mcb: 'magnetic trip in under 10 ms',
            ia: '1000 A', 'in': '1000 A', id: '0 mA', rcd: 'none: the currents balance'
        },
        leak: {
            i: '10.1 A', ratio: '0.63', mcb: 'none: the current is below the rating',
            ia: '10.100 A', 'in': '10.000 A', id: '100 mA', rcd: 'trip within 150 ms'
        }
    };

    var S = window.SAFE = {
        p: { mode: 'normal' },
        // Writes {key: text} into every [data-out="key"] element.
        out: function (o) {
            Object.keys(o).forEach(function (k) {
                document.querySelectorAll('[data-out="' + k + '"]').forEach(function (el) { el.textContent = o[k]; });
            });
        }
    };

    function set(mode) {
        S.p.mode = mode;
        document.querySelectorAll('button[data-param="mode"]').forEach(function (el) {
            el.classList.toggle('active', el.dataset.value === mode);
        });
        S.out(SCEN[mode]);
        window.dispatchEvent(new CustomEvent('safechange'));
    }

    function init() {
        document.querySelectorAll('button[data-param="mode"]').forEach(function (el) {
            el.addEventListener('click', function () { set(el.dataset.value); });
        });
        // Replay: close the contacts and run the current condition again.
        document.querySelectorAll('button[data-action="replay"]').forEach(function (el) {
            el.addEventListener('click', function () { set(S.p.mode); });
        });
        set(S.p.mode);
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
    else init();
})();
