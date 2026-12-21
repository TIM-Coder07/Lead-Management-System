import { api } from "../../shared/apiClient";

export type User = { email: string; role: "admin" };

export const authApi = {
  login: (body: { email: string; password: string }) => api<{ user: User }>("/auth/login", { method: "POST", body }),
  logout: () => api<void>("/auth/logout", { method: "POST" }),
  me: () => api<{ user: User }>("/auth/me"),
};
