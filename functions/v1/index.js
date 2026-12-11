import { index } from '../../api/core.js';
import { register } from '../../src/register.js';
export const onRequest = ({ request }) => index(request, { register, fetch: (...a) => globalThis.fetch(...a) });
