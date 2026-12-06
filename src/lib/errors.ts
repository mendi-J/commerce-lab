export type FieldErrors = Record<string, string>;

export class AppError extends Error {
  constructor(
    public status: number,
    public code: string,
    message: string,
    public details?: { fields?: FieldErrors; [k: string]: unknown },
  ) {
    super(message);
    this.name = "AppError";
  }
}

export const badRequest = (message = "Bad request", details?: AppError["details"]) =>
  new AppError(400, "BAD_REQUEST", message, details);
export const validationError = (fields: FieldErrors, message = "Please correct the highlighted fields") =>
  new AppError(400, "VALIDATION_ERROR", message, { fields });
export const unauthorized = (message = "Authentication required") =>
  new AppError(401, "UNAUTHORIZED", message);
export const forbidden = (message = "You do not have permission to perform this action") =>
  new AppError(403, "FORBIDDEN", message);
export const notFound = (what = "Resource") => new AppError(404, "NOT_FOUND", `${what} not found`);
export const conflict = (message: string, code = "CONFLICT", details?: AppError["details"]) =>
  new AppError(409, code, message, details);
export const unprocessable = (message: string, code = "BUSINESS_RULE", details?: AppError["details"]) =>
  new AppError(422, code, message, details);
export const tooManyRequests = (retryAfterSec: number) =>
  new AppError(429, "RATE_LIMITED", "Too many requests. Please try again shortly.", { retryAfterSec });
