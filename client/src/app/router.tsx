import { createBrowserRouter, Navigate } from "react-router";
import { LoginPage } from "../features/auth/LoginPage";
import { LeadCreatePage } from "../features/leads/pages/LeadCreatePage";
import { LeadDetailPage } from "../features/leads/pages/LeadDetailPage";
import { LeadListPage } from "../features/leads/pages/LeadListPage";
import { ContactPage } from "../features/public/ContactPage";
import { AppLayout } from "./AppLayout";

export const router = createBrowserRouter([
  { path: "/login", element: <LoginPage /> },
  { path: "/contact", element: <ContactPage /> },
  {
    element: <AppLayout />,
    children: [
      { path: "/", element: <Navigate to="/leads" replace /> },
      { path: "/leads", element: <LeadListPage /> },
      { path: "/leads/new", element: <LeadCreatePage /> },
      { path: "/leads/:id", element: <LeadDetailPage /> },
    ],
  },
  { path: "*", element: <Navigate to="/leads" replace /> },
]);
