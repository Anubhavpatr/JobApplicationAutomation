import { fileURLToPath } from "node:url";
import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

const page = (name: string) => fileURLToPath(new URL(name, import.meta.url));

/** The admin area is a page of its own, so users never load its code. */
export default defineConfig({ plugins: [react(), tailwindcss()], build: { rolldownOptions: { input: [page("index.html"), page("admin.html")] } } });
