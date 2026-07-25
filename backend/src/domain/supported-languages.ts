/**
 * The 100 Supported languages: every language code Whisper recognises, with no
 * transcription-quality cut applied (ADR-0010).
 *
 * Vendored as a frozen list because it is the enum for a Show's target
 * language. A quality threshold was considered and rejected — the published
 * benchmarks disagree by up to 71 points on the same language, and ~40 codes
 * have no score at all, so any cut would encode benchmark artifacts as product
 * policy. Weak languages self-limit through the language confirmation cascade
 * (ADR-0005) instead, yielding thin coverage rather than wrong data.
 */
export const SUPPORTED_LANGUAGES = [
  "en", "zh", "de", "es", "ru", "ko", "fr", "ja", "pt", "tr",
  "pl", "ca", "nl", "ar", "sv", "it", "id", "hi", "fi", "vi",
  "he", "uk", "el", "ms", "cs", "ro", "da", "hu", "ta", "no",
  "th", "ur", "hr", "bg", "lt", "la", "mi", "ml", "cy", "sk",
  "te", "fa", "lv", "bn", "sr", "az", "sl", "kn", "et", "mk",
  "br", "eu", "is", "hy", "ne", "mn", "bs", "kk", "sq", "sw",
  "gl", "mr", "pa", "si", "km", "sn", "yo", "so", "af", "oc",
  "ka", "be", "tg", "sd", "gu", "am", "yi", "lo", "uz", "fo",
  "ht", "ps", "tk", "nn", "mt", "sa", "lb", "my", "bo", "tl",
  "mg", "as", "tt", "haw", "ln", "ha", "ba", "jw", "su", "yue",
] as const;

export type SupportedLanguage = (typeof SUPPORTED_LANGUAGES)[number];

const SUPPORTED = new Set<string>(SUPPORTED_LANGUAGES);

export function isSupportedLanguage(value: string): value is SupportedLanguage {
  return SUPPORTED.has(value);
}
