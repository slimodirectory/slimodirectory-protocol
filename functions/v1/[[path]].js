import { notFound } from '../../api/core.js';
import { register } from '../../src/register.js';
export const onRequest = ({ request }) => notFound(request, { register, fetch: (...a) => globalThis.fetch(...a) });
