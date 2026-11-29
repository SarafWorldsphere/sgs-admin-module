export function allowedRequest(parts, method) {
  const path = parts.join('/');
  return (method === 'GET' && ['boards', 'calendars', 'academic-year', 'holidays',
                               'syllabus-plan/unmatched'].includes(path)) ||
    (method === 'POST' && ['academic-year', 'holidays', 'syllabus-plan/generate'].includes(path)) ||
    // Matching a generated topic to a chapter. The planner has had
    // GET /syllabus-plan/unmatched and PATCH /syllabus-plan/{id} all along;
    // they were simply missing from this list, so the admin's matching screen
    // got "Planner operation not found" from here and never reached the
    // planner at all.
    (method === 'PATCH' && /^syllabus-plan\/[1-9]\d*$/.test(path)) ||
    (method === 'DELETE' && /^holidays\/[1-9]\d*$/.test(path));
}
/**
 * The role name the planner knows, from the role this school stores.
 *
 * The planner accepts "School Admin", "Headmaster" and "Faculty", with an
 * alias table mapping "Admin" and "Teacher" onto the first and last. That
 * table matches exactly, and users_masters stores the role lower case
 * ('admin'), so nothing matched and a real admin was refused as an unknown
 * role. Compared case-insensitively here instead.
 */
export function plannerRole(role) {
  switch ((role || '').trim().toLowerCase()) {
    case 'admin':
    case 'school admin':
      return 'School Admin';
    case 'headmaster':
    case 'head master':
    case 'principal':
      return 'Headmaster';
    case 'teacher':
    case 'faculty':
      return 'Faculty';
    default:
      return null;
  }
}

/**
 * Claims for a planner token, read out of a verified admin token.
 *
 * The admin signs its own sessions with AUTH_SECRET; the planner verifies
 * with its own SECRET_KEY, and the two are different values. So an admin
 * cookie forwarded as-is can never verify at the planner — which is the
 * "Your planner session is missing, expired or not authorised" banner on
 * the Academic Setup screen, regardless of who is signed in.
 *
 * The planner also wants `sub`, and the admin token has `userId`/`email`
 * and no `sub` at all.
 *
 * Rather than re-sign every admin session with a shared key — which would
 * change how the admin validates its own cookie — the proxy exchanges one
 * for the other at the boundary: verify what we trust, then mint a narrow,
 * short-lived token for the upstream that only says who this is, what they
 * may do, and which school they are in.
 */
export function plannerClaims(adminClaims) {
  const role = plannerRole(adminClaims?.role);
  if (!role) return null;

  const subject = adminClaims?.sub ?? adminClaims?.userId ?? adminClaims?.email;
  if (subject === undefined || subject === null || String(subject).trim() === '') return null;

  const tenantId = adminClaims?.tenant_id;
  if (!tenantId) return null;

  return { sub: String(subject), role, tenant_id: tenantId };
}

export function plannerTarget(raw) {
  if (!raw) throw Error('SYLLABUS_PLANNER_API_URL is not configured.');
  const url = new URL(raw);
  if (!['http:', 'https:'].includes(url.protocol) || url.username || url.password || url.search || url.hash) throw Error('Planner API URL is invalid.');
  return url;
}
export function plannerAuth({ env, target, authorization, cookie }) {
  if (env.NODE_ENV === 'development' && env.SYLLABUS_PLANNER_DEV_AUTH === 'true' && ['localhost', '127.0.0.1', '[::1]'].includes(target.hostname)) return 'Bearer dev-admin';
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : cookie;
  if (!token || token.startsWith('dev-')) return null;
  return `Bearer ${token}`;
}
