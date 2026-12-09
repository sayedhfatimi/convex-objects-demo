import { ConvexAuthProvider } from "@convex-dev/auth/react";
import { ConvexReactClient } from "convex/react";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { api } from "../convex/_generated/api";
import { App } from "./App";
import "./styles.css";

const url = import.meta.env.VITE_CONVEX_URL;
if (!url) {
  throw new Error("VITE_CONVEX_URL is not set");
}
// One client and one Convex Auth session for the page: one visitor.
const convex = new ConvexReactClient(url);

const root = document.getElementById("root");
if (!root) {
  throw new Error("#root is missing");
}
createRoot(root).render(
  <StrictMode>
    <ConvexAuthProvider
      client={convex}
      storageNamespace="convex-objects-demo"
      ambientSignIns={[]}
      api={{
        refreshSession: api.auth.refreshSession,
        signOut: api.auth.signOut,
        isAuthenticated: api.auth.isAuthenticated,
      }}
    >
      <App />
    </ConvexAuthProvider>
  </StrictMode>,
);
