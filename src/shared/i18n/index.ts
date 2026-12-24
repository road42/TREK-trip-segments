/*
 * The languages and how a text is found in them, for the tab and the server alike.
 *
 * Everything here is told which language to use. The tab reads it from the page
 * (client-src/i18n.ts), the server from a setting (src/server/i18n.ts).
 *
 * A new language needs its file, an entry in LANGUAGES and an option in
 * trek-plugin.json (see README.md).
 */
import { dateParts } from '../format';
import { de } from './de';
import { en } from './en';
import type { MessageKey, Messages } from './en';

/**
 * Every language, under the tag TREK sends for it. That is not always TREK's own
 * short code: Brazilian Portuguese is `pt-BR`, not `br` (see README.md).
 */
export const LANGUAGES: Record<string, Messages> = { en, de };

/**
 * The language to use for a tag, or English when we have no translation for it. An
 * exact match wins, so `zh-TW` can have texts of its own; otherwise `de-AT` reads
 * the German ones.
 */
export function matchLanguage(tag: string): string {
  return [tag, tag.split('-')[0] ?? ''].find((code) => Object.hasOwn(LANGUAGES, code)) ?? 'en';
}

/**
 * The text one language has for a key, or undefined when it has none. With a count,
 * the plural form the language uses for that number comes first (`legs.one`), then
 * the plain key (`legs`).
 *
 * What the plural forms mean and which ones a language has:
 * https://cldr.unicode.org/index/cldr-spec/plural-rules
 */
function lookup(lang: string, key: MessageKey, count: unknown): string | undefined {
  const messages = LANGUAGES[lang];
  const form = typeof count === 'number' ? new Intl.PluralRules(lang).select(count) : 'other';
  return (form === 'other' ? undefined : messages?.[`${key}.${form}`]) ?? messages?.[key];
}

/**
 * A text in the given language, or in English where that language lacks it, with
 * its placeholders filled in. A `count` also picks the plural form.
 */
export function translate(lang: string, key: MessageKey, params: Record<string, string | number> = {}): string {
  const text = lookup(lang, key, params.count) ?? lookup('en', key, params.count) ?? key;
  // One pass, so a leg that is itself named "{to}" is left alone.
  return text.replace(/\{(\w+)\}/g, (placeholder, name: string) => String(params[name] ?? placeholder));
}

/*
 * Dates. Month and weekday names, their order and their punctuation come from
 * `Intl`, so there is nothing to translate: German gets "12. Apr." by itself.
 */

/** Creating a formatter is slow and the calendar needs many dates, so each is kept. */
const formatters = new Map<string, Intl.DateTimeFormat>();

/**
 * The one place that formats dates; the helpers only choose which parts to show.
 * Always UTC in and UTC out, so no time zone can move a date to its neighbour.
 */
export function formatDate(lang: string, y: number, m: number, d: number, opts: Intl.DateTimeFormatOptions): string {
  const key = `${lang}:${JSON.stringify(opts)}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(lang, { ...opts, timeZone: 'UTC' });
    formatters.set(key, formatter);
  }
  return formatter.format(Date.UTC(y, m - 1, d));
}

/** `Apr 12`, for days, bookings and legs. Null when the date is absent or malformed. */
export function shortDate(lang: string, iso: string | null | undefined): string | null {
  const parts = dateParts(iso);
  return parts ? formatDate(lang, parts.y, parts.m, parts.d, { month: 'short', day: 'numeric' }) : null;
}

const EN_DASH = '–';

/** `Apr 12 – Apr 16`, `Apr 12`, or null when the trip has no dates yet. */
export function dateRangeLabel(lang: string, from: string | null, to: string | null): string | null {
  const dates = [...new Set([shortDate(lang, from), shortDate(lang, to)])].filter(Boolean);
  return dates.length > 0 ? dates.join(` ${EN_DASH} `) : null;
}
