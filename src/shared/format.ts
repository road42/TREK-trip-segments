import type { DayRange } from './types';

/**
 * Weekday index with MONDAY as 0.
 *
 * Built through Date.UTC deliberately: `new Date('2026-04-12')` is parsed as UTC
 * midnight and then read back in local time, which lands on the previous day for
 * anyone west of Greenwich and would shift the whole grid by a column.
 */
export function mondayIndex(year: number, month1: number, day: number): number {
  return (new Date(Date.UTC(year, month1 - 1, day)).getUTCDay() + 6) % 7;
}

/** Days in a month, without tripping over leap years. */
export function daysInMonth(year: number, month1: number): number {
  return new Date(Date.UTC(year, month1, 0)).getUTCDate();
}

/** Split `2026-04-12` into parts, or null when absent/malformed. */
export function dateParts(iso: string | null | undefined): { y: number; m: number; d: number } | null {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}

const EN_DASH = '–';

/** `12–14, 60, 71–90` — run-length text for a set of day ranges. */
export function rangesToText(ranges: readonly DayRange[]): string {
  return ranges.map(([lo, hi]) => (lo === hi ? String(lo) : `${lo}${EN_DASH}${hi}`)).join(', ');
}

export function totalDays(ranges: readonly DayRange[]): number {
  return ranges.reduce((sum, [lo, hi]) => sum + (hi - lo + 1), 0);
}

/** A stay covering positions 1..5 is four nights. */
export function nightsBetween(lo: number, hi: number): number {
  return Math.max(0, hi - lo);
}

/**
 * Every host-rendered string is emoji-stripped, and an item whose label becomes
 * empty is DROPPED entirely (day-schedule.controller.ts:57). A leg named only
 * with a flag emoji would therefore vanish from the day plan with no warning, so
 * hooks route names through here first. `fallback` is the name such a leg gets.
 */
export function safeLabel(name: string, fallback: string): string {
  const stripped = stripEmojiLike(name).trim().slice(0, 60);
  return stripped.length > 0 ? stripped : fallback;
}

/**
 * Cut text to at most `max` UTF-16 units — the length the host checks — ending in
 * an ellipsis when cut, and never splitting a surrogate pair. For labels that join
 * two leg names, which can each be 60 characters on their own.
 */
export function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  let out = '';
  for (const ch of text) {
    if (out.length + ch.length > max - 1) break;
    out += ch;
  }
  return `${out.trimEnd()}…`;
}

/**
 * Variation selectors, ZWJ and the keycap combiner. Listed by code point so no
 * invisible characters end up in this source file.
 */
const INVISIBLE_CODE_POINTS = new Set([0xfe0e, 0xfe0f, 0x200d, 0x20e3, 0x200b]);

/** Mirrors the host's stripEmoji closely enough to predict an empty result. */
export function stripEmojiLike(text: string): string {
  let out = '';
  for (const ch of text) {
    if (!INVISIBLE_CODE_POINTS.has(ch.codePointAt(0) ?? 0)) out += ch;
  }
  return out
    .replace(/[\p{Emoji_Presentation}\p{Emoji_Modifier}\p{Extended_Pictographic}\p{Regional_Indicator}]/gu, '')
    .replace(/[ \t]+/g, ' ');
}
