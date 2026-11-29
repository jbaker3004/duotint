// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Runs all pure-module tests: gjs -m tests/run.js
// Exits non-zero if any test fails.

import System from 'system';
import {runAll} from './lib.js';

import './smoke.test.js';
import './color.test.js';
import './geometry.test.js';
import './shader.test.js';
import './model.test.js';
import './debounce.test.js';
import './store.test.js';
import './engine.test.js';
import './controller.test.js';
import './schedule.test.js';

const failed = runAll();
System.exit(failed > 0 ? 1 : 0);
