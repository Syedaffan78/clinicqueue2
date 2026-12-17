import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';

// Auth.js v5 sets a secure-prefixed cookie over HTTPS. Resolve the name from the
// request so the session is read correctly on both http and https.
const SESSION_COOKIE_NAMES = ['__Secure-authjs.session-token', 'authjs.session-token'];

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const cookieName =
    SESSION_COOKIE_NAMES.find((name) => req.cookies.has(name)) ?? SESSION_COOKIE_NAMES[0];
  const token = await getToken({
    req,
    secret: process.env.AUTH_SECRET,
    cookieName,
    secureCookie: cookieName.startsWith('__Secure-'),
  });
  const role = token?.role as string | undefined;

  if (!token) {
    const loginUrl = new URL('/login', req.url);
    loginUrl.searchParams.set('callbackUrl', pathname);
    return NextResponse.redirect(loginUrl);
  }

  if (pathname.startsWith('/superadmin') && role !== 'SUPER_ADMIN') {
    return NextResponse.redirect(new URL('/app/dashboard', req.url));
  }

  if (pathname.startsWith('/app') && role === 'SUPER_ADMIN') {
    return NextResponse.redirect(new URL('/superadmin', req.url));
  }

  return NextResponse.next();
}

export const config = {
  matcher: ['/app/:path*', '/superadmin/:path*'],
};
