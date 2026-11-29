import { twoFactorClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";

// No baseURL: requests go to /api/auth on the current clinic subdomain.
// The login form handles the two-factor step itself, so no redirect callback.
export const authClient = createAuthClient({ plugins: [twoFactorClient()] });
