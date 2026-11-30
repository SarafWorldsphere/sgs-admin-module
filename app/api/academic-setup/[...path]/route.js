import jwt from 'jsonwebtoken';
import { allowedRequest, plannerTarget, plannerAuth, plannerClaims } from '../../../../lib/academic-setup-proxy.mjs';
import { plannerRequest } from '../../../../lib/planner-request.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
async function proxy(request, context) {
  const { path = [] } = await context.params;
  if (!allowedRequest(path, request.method)) return Response.json({ detail: 'Planner operation not found.' }, { status: 404 });
  let target;
  try { target = plannerTarget(process.env.SYLLABUS_PLANNER_API_URL); }
  catch (error) { return Response.json({ detail: error.message }, { status: 503 }); }
  const authorization = plannerAuth({ env: process.env, target, authorization: request.headers.get('authorization'), cookie: request.cookies.get('admin_token')?.value });
  if (!authorization) return Response.json({ detail: 'Planner authentication required.' }, { status: 401 });

  // Exchange the admin session for a planner one. The two services sign with
  // different keys, and the planner needs a `sub` and a role name it knows —
  // forwarding the admin cookie unchanged is why Academic Setup always showed
  // "planner session is missing, expired or not authorised".
  //
  // Skipped for the dev stand-in, which is not a real token.
  const plannerSecret = process.env.SYLLABUS_PLANNER_JWT_SECRET;
  const forwarded = authorization.slice(7);
  let upstreamAuthorization = authorization;

  if (forwarded !== 'dev-admin') {
    if (!plannerSecret) {
      return Response.json(
        { detail: 'SYLLABUS_PLANNER_JWT_SECRET is not configured for this deployment.' },
        { status: 503 },
      );
    }
    let adminClaims;
    try {
      adminClaims = jwt.verify(forwarded, process.env.AUTH_SECRET || 'your-shared-secret');
    } catch {
      return Response.json({ detail: 'Your admin session has expired. Please sign in again.' }, { status: 401 });
    }
    const claims = plannerClaims(adminClaims);
    if (!claims) {
      return Response.json(
        { detail: 'This account is not allowed to manage the syllabus plan.' },
        { status: 403 },
      );
    }
    // Two minutes: long enough for one upstream call, short enough that a
    // copy of it is worthless.
    upstreamAuthorization = `Bearer ${jwt.sign(claims, plannerSecret, { expiresIn: '2m' })}`;
  }
  const upstream = new URL(`${target.pathname.replace(/\/$/, '')}/${path.join('/')}`, target.origin);
  const incoming = new URL(request.url);
  if (path.join('/') === 'calendars') for (const key of ['academic_year', 'region']) {
    if (incoming.searchParams.has(key)) upstream.searchParams.set(key, incoming.searchParams.get(key));
  }
  // The unmatched queue is per class and subject, so its query has to travel.
  if (path.join('/') === 'syllabus-plan/unmatched') for (const key of ['class_id', 'subject_id']) {
    if (incoming.searchParams.has(key)) upstream.searchParams.set(key, incoming.searchParams.get(key));
  }
  const host = request.headers.get('host') || incoming.host;
  try {
    const response = await plannerRequest(upstream, {
      method: request.method,
      headers: { Authorization: upstreamAuthorization, 'Content-Type': 'application/json', Host: host, 'X-Forwarded-Host': host },
      // PATCH carries a body too — without this the planner saw an empty
      // one and rejected the match.
      ...(['POST', 'PATCH'].includes(request.method) ? { body: await request.text() } : {}),
    });
    if (response.status === 204) return new Response(null, { status: 204 });
    let body;
    try { body = JSON.parse(response.text); }
    catch { body = { detail: 'Planner service returned an unexpected response.' }; }
    if (response.status >= 300 && response.status < 400) return Response.json({ detail: 'Planner service returned an unexpected redirect.' }, { status: 502 });
    if (response.status >= 500) return Response.json({ detail: 'Planner service is unavailable. Please contact the administrator.' }, { status: 502 });
    return Response.json(body, { status: response.status, headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ detail: 'Cannot reach the planner service. Check its URL and whether it is running.' }, { status: 502 });
  }
}
export { proxy as GET, proxy as POST, proxy as PATCH, proxy as DELETE };
