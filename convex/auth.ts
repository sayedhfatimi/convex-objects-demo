import { setupUsernamePassword } from "@convex-dev/auth/methods/username-password/server";
import { setupConvexAuth } from "@convex-dev/auth/server";
import { components, internal } from "./_generated/api";

// #region signup
const auth = setupConvexAuth({
  component: components.auth,
  sessionMaxLifetimeSeconds: 86_400,
});

export const { signOut, refreshSession, isAuthenticated } = auth;

// Sign-in and password change are deliberately not exported: there is no
// password to guess.
export const { signUpWithUsernamePassword } = setupUsernamePassword(auth, {
  component: components.authPassword,
  usernameComponent: components.authUsername,
}).attachUserCallbacks({ createUser: internal.users.create });
// #endregion
