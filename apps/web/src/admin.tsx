import { queryClient } from "@jobpilot/ui";
import { QueryClientProvider } from "@tanstack/react-query";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AdminApp } from "./features/admin/AdminApp.tsx";
import "@jobpilot/ui/theme.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <QueryClientProvider client={queryClient}><AdminApp /></QueryClientProvider>
  </StrictMode>,
);
