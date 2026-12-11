import { tokens } from '../../api/core.js';
import { register } from '../../src/register.js';
export const onRequest = ({ request }) => tokens(request, { register, fetch: (...a) => globalThis.fetch(...a) });
