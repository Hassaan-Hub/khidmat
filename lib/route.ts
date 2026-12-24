import { jsonError } from "./http";
import { ensureIndexes } from "./db";
import { currentUser, optionalUser, type AuthContext } from "./auth";

type RouteContext<P> = { params?: Promise<P> };

function logError(scope: string, error: unknown) {
  console.error(
    `[khidmat] ${scope} error:`,
    error instanceof Error ? error.message : "unknown",
  );
}

/** Wrap an authenticated route handler with error handling and index bootstrap. */
export function route<P = Record<string, never>>(
  handler: (request: Request, auth: AuthContext, params: P) => Promise<Response>,
) {
  return async (request: Request, context?: RouteContext<P>) => {
    try {
      await ensureIndexes();
      const auth = await currentUser(request);
      if (auth instanceof Response) return auth;
      const params = context?.params ? await context.params : ({} as P);
      return await handler(request, auth, params);
    } catch (error) {
      logError("route", error);
      return jsonError("Something went wrong. Please try again.", 500);
    }
  };
}

/** Wrap a public route handler (no authentication required). */
export function publicRoute<P = Record<string, never>>(
  handler: (request: Request, params: P) => Promise<Response>,
) {
  return async (request: Request, context?: RouteContext<P>) => {
    try {
      await ensureIndexes();
      const params = context?.params ? await context.params : ({} as P);
      return await handler(request, params);
    } catch (error) {
      logError("public route", error);
      return jsonError("Something went wrong. Please try again.", 500);
    }
  };
}

/** Public route that optionally resolves a signed-in user when available. */
export function optionalAuthRoute<P = Record<string, never>>(
  handler: (request: Request, auth: AuthContext | null, params: P) => Promise<Response>,
) {
  return async (request: Request, context?: RouteContext<P>) => {
    try {
      await ensureIndexes();
      const params = context?.params ? await context.params : ({} as P);
      const auth = await optionalUser(request);
      return await handler(request, auth, params);
    } catch (error) {
      logError("route", error);
      return jsonError("Something went wrong. Please try again.", 500);
    }
  };
}
