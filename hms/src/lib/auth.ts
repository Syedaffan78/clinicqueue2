import NextAuth from 'next-auth';
import Credentials from 'next-auth/providers/credentials';
import bcrypt from 'bcryptjs';
import { z } from 'zod';
import type { UserRole } from '@prisma/client';
import { db } from '@/lib/db';

const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(4),
});

export interface SessionUser {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  clinicId: string | null;
  clinicSlug: string | null;
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  trustHost: true,
  session: { strategy: 'jwt' },
  pages: { signIn: '/login' },
  providers: [
    Credentials({
      credentials: {
        email: { label: 'Email', type: 'email' },
        password: { label: 'Password', type: 'password' },
      },
      async authorize(raw) {
        const parsed = loginSchema.safeParse(raw);
        if (!parsed.success) return null;

        const email = parsed.data.email.toLowerCase().trim();
        const user = await db.user.findUnique({
          where: { email },
          include: { clinic: { select: { id: true, slug: true } } },
        });

        if (!user || !user.isActive) return null;
        const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
        if (!ok) return null;

        return {
          id: user.id,
          email: user.email,
          name: user.name,
          role: user.role,
          clinicId: user.clinicId,
          clinicSlug: user.clinic?.slug ?? null,
        };
      },
    }),
  ],
  callbacks: {
    async jwt({ token, user }) {
      if (user) {
        const u = user as unknown as SessionUser;
        token.userId = u.id;
        token.role = u.role;
        token.clinicId = u.clinicId;
        token.clinicSlug = u.clinicSlug;
      }
      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        (session.user as unknown as SessionUser).id = String(token.userId ?? '');
        (session.user as unknown as SessionUser).role = token.role as UserRole;
        (session.user as unknown as SessionUser).clinicId = (token.clinicId as string | null) ?? null;
        (session.user as unknown as SessionUser).clinicSlug = (token.clinicSlug as string | null) ?? null;
      }
      return session;
    },
  },
});
