import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { useLogout, useMe } from "../features/auth/hooks";
import { Button } from "../shared/ui/Button";
import { cn } from "../shared/utils";

/** Layout for signed in pages. Redirects to /login when there is no session. */
export function AppLayout() {
  const { data: user, isLoading } = useMe();
  const logout = useLogout();
  const navigate = useNavigate();
  const location = useLocation();

  if (isLoading) return <p className="p-8 text-sm text-slate-500">Loading...</p>;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname + location.search }} />;

  const link = ({ isActive }: { isActive: boolean }) =>
    cn("rounded-md px-3 py-2 text-sm font-medium", isActive ? "bg-indigo-50 text-indigo-700" : "text-slate-600 hover:bg-slate-100");

  return (
    <div className="min-h-screen">
      <header className="border-b border-slate-200 bg-white">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3">
          <div className="flex items-center gap-6">
            <span className="font-semibold text-slate-900">LeadFlow AI</span>
            <nav className="flex gap-1">
              <NavLink to="/leads" end className={link}>
                Leads
              </NavLink>
              <NavLink to="/leads/new" className={link}>
                Add lead
              </NavLink>
              <a href="/contact" target="_blank" rel="noreferrer" className={link({ isActive: false })}>
                Public form ↗
              </a>
            </nav>
          </div>
          <div className="flex items-center gap-3">
            <span className="hidden text-sm text-slate-500 sm:inline">{user.email}</span>
            <Button variant="ghost" onClick={() => logout.mutate(undefined, { onSettled: () => navigate("/login") })}>
              Sign out
            </Button>
          </div>
        </div>
      </header>
      <main className="mx-auto max-w-6xl px-4 py-8">
        <Outlet />
      </main>
    </div>
  );
}
