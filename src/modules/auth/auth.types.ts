export interface AdminUser {
  id: string;
  email: string;
  passwordHash: string;
  name: string;
}

export interface AdminProfile {
  id: string;
  email: string;
  name: string;
}

export interface LoginResult {
  token: string;
  admin: AdminProfile;
}
