// SPDX-License-Identifier: GPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 jbaker3004

// Prints the DuoTint shader source as JSON, for scripts/check-shader.py.
import {DECLARATIONS, CODE} from '../lib/shader.js';
print(JSON.stringify({DECLARATIONS, CODE}));
