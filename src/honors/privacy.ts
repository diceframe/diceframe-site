/**
 * Privacy display and submission are deliberately separate.
 *
 * `saved` is what the server last reported for the plaque; it is only a display
 * default. `override` exists only after the holder interacts with the checkbox.
 * A submission without an override omits `is_public` entirely, which tells the
 * server to keep the plaque's current value. This is what stops a stale cache
 * on one device from republishing a plaque another device made private.
 */
export function displayedPrivacy(override: boolean | null, saved: boolean | null): boolean {
  return override ?? saved ?? true;
}

export function privacySubmission(override: boolean | null): { is_public?: boolean } {
  return override === null ? {} : { is_public: override };
}