import { queryClient } from "@jobpilot/ui";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { Popup } from "./Popup.tsx";
import "./popup.css";

createRoot(document.getElementById("root")!).render(<QueryClientProvider client={queryClient}><Popup /></QueryClientProvider>);
