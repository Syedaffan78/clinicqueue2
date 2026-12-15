import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { getToken } from 'next-auth/jwt';

export async function middleware(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const token = await getToken({ req, secret: process.env.AUTH_SECRET });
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
