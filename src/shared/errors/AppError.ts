// Base class for known / expected application errors.
// Throw subclasses (or AppError directly) when callers should handle the failure.
// Reserve raw Error for unexpected programmer bugs (let them bubble to error.tsx).
export class AppError extends Error {
  override name = "AppError";
  constructor(message: string, options?: { cause?: unknown }) {
    super(message, options);
  }
}
