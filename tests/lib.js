// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Tiny test helpers for pure modules. No external libraries.
// Test files call test(); tests/run.js runs everything that was registered.

const registered = [];

export function test(name, fn) {
    registered.push({name, fn});
}

export function assert(condition, message = 'assertion failed') {
    if (!condition)
        throw new Error(message);
}

export function assertEqual(actual, expected, message = '') {
    if (actual !== expected)
        throw new Error(`${message ? `${message}: ` : ''}expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
}

export function assertClose(actual, expected, tolerance, message = '') {
    if (typeof actual !== 'number' || Number.isNaN(actual) || Math.abs(actual - expected) > tolerance)
        throw new Error(`${message ? `${message}: ` : ''}expected ${expected} ± ${tolerance}, got ${actual}`);
}

export function runAll() {
    let failed = 0;
    for (const {name, fn} of registered) {
        try {
            fn();
            print(`  ok    ${name}`);
        } catch (e) {
            failed++;
            print(`  FAIL  ${name}\n        ${e.message}`);
        }
    }
    print(`\n${registered.length - failed} passed, ${failed} failed, ${registered.length} total`);
    return failed;
}
