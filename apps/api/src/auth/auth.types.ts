import type { AccountType, Role } from '../generated/prisma/client.js';

/** The signed-in user as every route sees it. Never includes the password hash. */
export type AuthUser = {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  role: Role;
  accountType: AccountType;
};

declare module '@nestjs/authentication' {
  interface AuthenticationTypes {
    user: AuthUser;
  }
}
