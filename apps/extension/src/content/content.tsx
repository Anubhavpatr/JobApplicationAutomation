import { queryClient } from "@jobpilot/ui";
import { QueryClientProvider } from "@tanstack/react-query";
import { createRoot } from "react-dom/client";
import { Panel } from "./Panel.tsx";
import css from "./panel.css?inline";

// Closed off from the page: its styles do not apply here, and its scripts cannot reach the buttons.
const host = document.createElement("div");
const root = host.attachShadow({ mode: "closed" });
const styles = new CSSStyleSheet();
styles.replaceSync(css);
root.adoptedStyleSheets = [styles];
document.documentElement.append(host);
createRoot(root).render(<QueryClientProvider client={queryClient}><Panel /></QueryClientProvider>);
