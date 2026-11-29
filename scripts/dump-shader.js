// Prints the DuoTint shader source as JSON, for scripts/check-shader.py.
import {DECLARATIONS, CODE} from '../lib/shader.js';
print(JSON.stringify({DECLARATIONS, CODE}));
