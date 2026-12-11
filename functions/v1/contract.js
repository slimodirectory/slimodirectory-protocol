import { contract } from '../../api/core.js';
import { register } from '../../src/register.js';
export const onRequest = ({ request }) => contract(request, { register, fetch: (...a) => globalThis.fetch(...a) });
