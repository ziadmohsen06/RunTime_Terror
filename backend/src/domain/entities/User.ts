export interface User {
  id: number;
  name: string;
  email: string;
  passwordHash: string;
}

export type NewUser = Omit<User, 'id'>;
export type UserChanges = Partial<Pick<User, 'email' | 'passwordHash'>>;
// What GET and PATCH /auth/me answer with.
export type Account = Pick<User, 'id' | 'email'>;
export type PublicUser = Omit<User, 'passwordHash'>;