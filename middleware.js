import { NextResponse } from 'next/server';

// The endpoint the portal calls to obtain a token in the first place. It
// cannot require one: guarding it meant the portal asked for a token, was
// redirected to the login page, parsed that as a failure and sent the admin
// on with no token — the loop this whole fix is about. It is not unguarded,
// it authenticates differently: it checks the shared X-SSO-Secret itself.
//
// Compared against nextUrl.pathname, which has the '/admin' basePath removed.
const PUBLIC_PATHS = new Set(['/api/auth/sso-token']);

export function middleware(request) {
  const { pathname, searchParams } = request.nextUrl;

  if (PUBLIC_PATHS.has(pathname)) {
    return NextResponse.next();
  }

  // Where to send someone who is not signed in.
  //
  // One deployment serves every school, and which school you are is decided
  // by the host you arrived on. A hardcoded default therefore sends every
  // school's admin to one particular school's portal: an admin signing in at
  // sss-test was redirected onto sgs-test, crossing a tenant boundary on a
  // fallback value.
  //
  // So: relative to the request, which returns the admin to the host they
  // came from. The environment variable is still honoured for a deployment
  // that genuinely serves the portal from somewhere else, but it is no
  // longer required to prevent the wrong school being used.
  const configuredPortal = process.env.NEXT_PUBLIC_LOGIN_PORTAL_URL;
  const loginPortalUrl = configuredPortal
    ? new URL(configuredPortal)
    : new URL('/', request.url);

  // 1. If portal redirects with ?token=..., save it and clean URL.
  //
  //    The clean URL is built from request.url, not from nextUrl.pathname.
  //    This app runs under basePath '/admin', and nextUrl.pathname has that
  //    prefix stripped — so redirecting to it sent an admin arriving at
  //    /admin/student/dashboard on to /student/dashboard, which nginx routes
  //    to the student module on another port. The admin never reached their
  //    own dashboard and was bounced back to the portal.
  //
  //    Taking request.url keeps the basePath and any other query parameters,
  //    and only the token is removed.
  const urlToken = searchParams.get('token');
  if (urlToken) {
    const cleanUrl = new URL(request.url);
    cleanUrl.searchParams.delete('token');
    const response = NextResponse.redirect(cleanUrl);
    response.cookies.set('admin_token', urlToken, {
      httpOnly: true,
      secure: process.env.NODE_ENV === 'production',
      path: '/',
      maxAge: 60 * 60 * 24,
    });
    return response;
  }

  // 2. Check for existing token in cookie or header
  const cookieToken = request.cookies.get('admin_token')?.value;
  const authHeader = request.headers.get('authorization');
  const bearerToken = authHeader?.startsWith('Bearer ') ? authHeader.slice(7) : null;
  const token = cookieToken || bearerToken;

  // 3. Redirect to portal if no token
  if (!token) {
    return NextResponse.redirect(loginPortalUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: [
    // Protect everything under /admin and /api, except the static assets the
    // page itself needs before anyone is signed in.
    //
    // The school logo sits in public/assets and was being caught by this
    // matcher: a request for it answered 307 to the login portal instead of
    // an image, so the sidebar showed an empty circle even when the file was
    // there. next/image fetches the source server-side without the admin
    // cookie, so it could never have loaded it.
    //
    // These are public files — a school crest, an icon. Nothing behind the
    // login is served from here.
    '/((?!_next/static|_next/image|favicon.ico|assets/|.*\\.(?:jpeg|jpg|png|svg|ico|webp|gif)$).*)',
  ],
};