export interface User {
  id: number;
  name: string;
  email: string;
  passwordHash: string;
  avatarUrl: string | null; // profile picture link (http or https), or none
}

export type NewUser = Omit<User, 'id' | 'avatarUrl'> & { avatarUrl?: string | null };
// A field that is left out is not changed. avatarUrl null removes the picture.
export type UserChanges = Partial<Pick<User, 'name' | 'email' | 'passwordHash' | 'avatarUrl'>>;
// What GET and PATCH /auth/me answer with.
export type Account = Pick<User, 'id' | 'email' | 'name' | 'avatarUrl'>;
export type PublicUser = Pick<User, 'id' | 'name' | 'email'>; // register and login