import { minorDigits, minorToInput } from "./engine";

/**
 * Format integer minor units for display (₹2,400 · ₹33.34). The amount is
 * turned into an exact decimal string first, so no float rounding is involved.
 */
export function formatMinor(minor: number, currency: string, opts?: { signed?: boolean; alwaysDecimals?: boolean }) {
  const digits = minorDigits(currency);
  const showDecimals = digits > 0 && (opts?.alwaysDecimals || minor % 10 ** digits !== 0);
  const fmt = new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", {
    style: "currency",
    currency,
    minimumFractionDigits: showDecimals ? digits : 0,
    maximumFractionDigits: showDecimals ? digits : 0,
    signDisplay: opts?.signed ? "exceptZero" : "auto",
  });
  // Intl accepts decimal strings exactly (ES2023 "Intl.NumberFormat v3").
  return fmt.format(minorToInput(minor, digits) as unknown as number);
}

export function currencySymbol(currency: string) {
  return (
    new Intl.NumberFormat(currency === "INR" ? "en-IN" : "en-US", { style: "currency", currency })
      .formatToParts(0)
      .find((p) => p.type === "currency")?.value ?? currency
  );
}
