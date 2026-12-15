
import jwt from 'jsonwebtoken';
import {
  allowedRequest,
  plannerTarget,
  plannerAuth,
  plannerClaims,
} from '../../../../lib/academic-setup-proxy.mjs';
import { plannerRequest } from '../../../../lib/planner-request.mjs';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

async function proxy(request, context) {
  const { path = [] } = await context.params;

  if (!allowedRequest(path, request.method)) {
    return Response.json(
      { detail: 'Planner operation not found.' },
      { status: 404 }
    );
  }

  let target;

  try {
    target = plannerTarget(process.env.SYLLABUS_PLANNER_API_URL);
  } catch (error) {
    return Response.json(
      { detail: error.message },
      { status: 503 }
    );
  }

  const authorization = plannerAuth({
    env: process.env,
    target,
    authorization: request.headers.get('authorization'),
    cookie: request.cookies.get('admin_token')?.value,
  });

  if (!authorization) {
    return Response.json(
      { detail: 'Planner authentication required.' },
      { status: 401 }
    );
  }

  // Exchange the admin session for a planner session.
  const plannerSecret = process.env.SYLLABUS_PLANNER_JWT_SECRET;
  const forwarded = authorization.slice(7);
  let upstreamAuthorization = authorization;

  // Skip JWT exchange only for the development stand-in.
  if (forwarded !== 'dev-admin') {
    if (!plannerSecret) {
      return Response.json(
        {
          detail:
            'SYLLABUS_PLANNER_JWT_SECRET is not configured for this deployment.',
        },
        { status: 503 }
      );
    }

    let adminClaims;

    try {
      const adminSecret = process.env.AUTH_SECRET;
      const adminAlgorithm = process.env.JWT_ALGORITHM;

      if (!adminSecret || adminAlgorithm !== 'HS256') {
        return Response.json(
          { detail: 'Admin JWT configuration is missing or invalid.' },
          { status: 503 }
        );
      }

      adminClaims = jwt.verify(forwarded, adminSecret, {
        algorithms: ['HS256'],
      });
    } catch {
      return Response.json(
        {
          detail:
            'Your admin session has expired. Please sign in again.',
        },
        { status: 401 }
      );
    }

    const claims = plannerClaims(adminClaims);

    if (!claims) {
      return Response.json(
        {
          detail:
            'This account is not allowed to manage the syllabus plan.',
        },
        { status: 403 }
      );
    }

    // Short-lived planner token.
    upstreamAuthorization = `Bearer ${jwt.sign(
      claims,
      plannerSecret,
      { expiresIn: '2m' }
    )}`;
  }

  const upstream = new URL(
    `${target.pathname.replace(/\/$/, '')}/${path.join('/')}`,
    target.origin
  );

  const incoming = new URL(request.url);

  if (path.join('/') === 'calendars') {
    for (const key of ['academic_year', 'region']) {
      if (incoming.searchParams.has(key)) {
        upstream.searchParams.set(
          key,
          incoming.searchParams.get(key)
        );
      }
    }
  }

  if (path.join('/') === 'syllabus-plan/unmatched') {
    for (const key of ['class_id', 'subject_id']) {
      if (incoming.searchParams.has(key)) {
        upstream.searchParams.set(
          key,
          incoming.searchParams.get(key)
        );
      }
    }
  }

  const host = request.headers.get('host') || incoming.host;

  try {
    const response = await plannerRequest(upstream, {
      method: request.method,
      headers: {
        Authorization: upstreamAuthorization,
        'Content-Type': 'application/json',
        Host: host,
        'X-Forwarded-Host': host,
      },
      ...(['POST', 'PATCH'].includes(request.method)
        ? { body: await request.text() }
        : {}),
    });

    if (response.status === 204) {
      return new Response(null, { status: 204 });
    }

    let body;

    try {
      body = JSON.parse(response.text);
    } catch {
      body = {
        detail: 'Planner service returned an unexpected response.',
      };
    }

    if (response.status >= 300 && response.status < 400) {
      return Response.json(
        {
          detail:
            'Planner service returned an unexpected redirect.',
        },
        { status: 502 }
      );
    }

    if (response.status >= 500) {
      return Response.json(
        {
          detail:
            'Planner service is unavailable. Please contact the administrator.',
        },
        { status: 502 }
      );
    }

    return Response.json(body, {
      status: response.status,
      headers: { 'Cache-Control': 'no-store' },
    });
  } catch {
    return Response.json(
      {
        detail:
          'Cannot reach the planner service. Check its URL and whether it is running.',
      },
      { status: 502 }
    );
  }
}

export {
  proxy as GET,
  proxy as POST,
  proxy as PATCH,
  proxy as DELETE,
};
