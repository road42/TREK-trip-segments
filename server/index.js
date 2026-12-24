"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/server/index.ts
var index_exports = {};
__export(index_exports, {
  default: () => index_default
});
module.exports = __toCommonJS(index_exports);

// src/server/schema.ts
var MIGRATION_ID = "001-segments";
var COLOR_MIGRATION_ID = "002-segment-color";
var SQL_PROBE_COLOR = "SELECT color FROM segments LIMIT 0";
var MIGRATION_SQL = `
CREATE TABLE IF NOT EXISTS segments (
  id         INTEGER PRIMARY KEY AUTOINCREMENT,
  trip_id    INTEGER NOT NULL,
  name       TEXT NOT NULL,
  color      TEXT NOT NULL DEFAULT '#4F46E5',
  tone       TEXT NOT NULL DEFAULT 'default',
  start_day  INTEGER NOT NULL,
  end_day    INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK (start_day >= 1),
  CHECK (end_day >= start_day),
  CHECK (tone IN ('default','success','warn','danger'))
);
CREATE INDEX IF NOT EXISTS idx_segments_trip ON segments(trip_id, start_day);
`;
var COLOR_MIGRATION_SQL = `
ALTER TABLE segments ADD COLUMN color TEXT;
UPDATE segments
SET color = CASE tone
  WHEN 'success' THEN '#10B981'
  WHEN 'warn' THEN '#F59E0B'
  WHEN 'danger' THEN '#EF4444'
  ELSE '#4F46E5'
END
WHERE color IS NULL;
`;
var pending = null;
function ensureSchema(ctx) {
  if (!pending) {
    pending = (async () => {
      await ctx.db.migrate(MIGRATION_ID, MIGRATION_SQL);
      try {
        await ctx.db.query(SQL_PROBE_COLOR);
      } catch {
        await ctx.db.migrate(COLOR_MIGRATION_ID, COLOR_MIGRATION_SQL);
      }
    })().catch((err) => {
      pending = null;
      throw err;
    });
  }
  return pending;
}

// src/shared/drift.ts
function buildDayIndex(days) {
  const posByDayId = /* @__PURE__ */ new Map();
  const dayIdByPos = [];
  const dateByPos = [];
  days.forEach((day, i) => {
    posByDayId.set(day.id, i + 1);
    dayIdByPos.push(day.id);
    dateByPos.push(day.date ?? null);
  });
  return { count: days.length, posByDayId, dayIdByPos, dateByPos };
}
function resolveSegment(row, dayCount, index, dateByPos) {
  const start = Math.max(1, row.start_day);
  if (dayCount === 0 || start > dayCount) {
    return {
      ...row,
      index,
      status: "out_of_range",
      effStart: null,
      effEnd: null,
      effLength: 0,
      startDate: null,
      endDate: null
    };
  }
  const effEnd = Math.min(row.end_day, dayCount);
  return {
    ...row,
    index,
    status: row.end_day > dayCount ? "clipped" : "ok",
    effStart: start,
    effEnd,
    effLength: effEnd - start + 1,
    startDate: dateByPos?.[start - 1] ?? null,
    endDate: dateByPos?.[effEnd - 1] ?? null
  };
}
function resolveAll(rows2, idx) {
  return [...rows2].sort((a, b) => a.start_day - b.start_day || a.end_day - b.end_day || a.id - b.id).map((row, i) => resolveSegment(row, idx.count, i, idx.dateByPos));
}
function handovers(views) {
  const out = /* @__PURE__ */ new Map();
  for (const view of views) out.set(view.id, { from: null, to: null });
  for (let i = 0; i + 1 < views.length; i++) {
    const a = views[i];
    const b = views[i + 1];
    if (a.effStart === null || a.effEnd === null || b.effStart === null || b.effEnd === null) continue;
    if (a.effEnd === b.effStart && a.effStart < b.effEnd) {
      out.get(a.id).to = b;
      out.get(b.id).from = a;
    }
  }
  return out;
}
function legNights(view, handover) {
  if (view.effStart === null || view.effEnd === null) return null;
  const last = handover?.to ? view.effEnd - 1 : view.effEnd;
  return last >= view.effStart ? [view.effStart, last] : null;
}
function spanTouches(lo, hi, view) {
  return view.effStart !== null && view.effEnd !== null && lo <= view.effEnd && hi >= view.effStart;
}
function uncoveredRanges(views, dayCount) {
  const covered = [];
  for (const v of views) {
    if (v.effStart !== null && v.effEnd !== null) covered.push([v.effStart, v.effEnd]);
  }
  covered.sort((a, b) => a[0] - b[0]);
  const out = [];
  let cursor = 1;
  for (const [lo, hi] of covered) {
    if (lo > cursor) out.push([cursor, lo - 1]);
    cursor = Math.max(cursor, hi + 1);
  }
  if (cursor <= dayCount) out.push([cursor, dayCount]);
  return out;
}
function coveredDayCount(views, dayCount) {
  return dayCount - uncoveredRanges(views, dayCount).reduce((sum, [lo, hi]) => sum + (hi - lo + 1), 0);
}

// src/shared/limits.ts
var MAX_SEGMENTS_PER_TRIP = 40;
var NAME_MAX = 60;
var MAX_TRIP_DAYS = 3650;
var DAY_SCHEDULE_MAX_ITEMS = 60;
var MAP_POLYLINE_VERTEX_BUDGET = 7800;
var MAP_FEATURE_VERTEX_MAX = 2e3;
var MAP_CIRCLE_RADIUS_M = 2e3;
var MAP_POLYLINE_WIDTH = 4;
var MAP_POLYLINE_OPACITY = 0.85;
var PDF_MAX_ROWS = 50;
var TRIP_CARD_MAX_TRIPS = 60;
var TRIP_CARD_NAME_PREVIEW = 3;
var DAY_TINT_MAX = 2e3;

// src/shared/palette.ts
var HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;
var HEX_BY_TONE = {
  default: "#4F46E5",
  success: "#10B981",
  warn: "#F59E0B",
  danger: "#EF4444"
};
function isTone(value) {
  return value === "default" || value === "success" || value === "warn" || value === "danger";
}
function isHexColor(value) {
  return typeof value === "string" && HEX_PATTERN.test(value);
}
function normalizeHexColor(value) {
  return isHexColor(value) ? value.toUpperCase() : null;
}
function hexForTone(tone) {
  return HEX_BY_TONE[tone] ?? HEX_BY_TONE.default;
}
function rgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [n >> 16 & 255, n >> 8 & 255, n & 255];
}
function toneForColor(color) {
  const normalized = normalizeHexColor(color) ?? HEX_BY_TONE.default;
  const [r, g, b] = rgb(normalized);
  let best = "default";
  let bestDistance = Number.POSITIVE_INFINITY;
  for (const tone of ["default", "success", "warn", "danger"]) {
    const [tr, tg, tb] = rgb(HEX_BY_TONE[tone]);
    const distance = (r - tr) ** 2 + (g - tg) ** 2 + (b - tb) ** 2;
    if (distance < bestDistance) {
      best = tone;
      bestDistance = distance;
    }
  }
  return best;
}

// src/shared/validate.ts
function isControl(codePoint) {
  return codePoint < 32 || codePoint === 127;
}
function normalizeName(raw) {
  let out = "";
  for (const ch of String(raw ?? "")) {
    out += isControl(ch.codePointAt(0) ?? 0) ? " " : ch;
  }
  return out.replace(/\s+/g, " ").trim();
}
function rangesOverlap(aLo, aHi, bLo, bHi) {
  return aLo <= bHi && aHi >= bLo;
}
function sharesTravelDay(aLo, aHi, bLo, bHi) {
  return aHi === bLo && aLo < bHi || bHi === aLo && bLo < aHi;
}
var MAX_LEGS_PER_DAY = 2;
function findOverlap(input, existing, editingId) {
  const others = editingId === void 0 ? existing : existing.filter((row) => row.id !== editingId);
  for (const row of others) {
    if (!rangesOverlap(input.start_day, input.end_day, row.start_day, row.end_day)) continue;
    if (!sharesTravelDay(input.start_day, input.end_day, row.start_day, row.end_day)) return row;
    const day = Math.max(input.start_day, row.start_day);
    const holders = others.filter((r) => r.start_day <= day && r.end_day >= day).length;
    if (holders >= MAX_LEGS_PER_DAY) return row;
  }
  return null;
}
function validateSegmentInput(input, opts) {
  const issues = [];
  const name = normalizeName(input.name);
  if (name.length === 0) issues.push("name_required");
  else if (name.length > NAME_MAX) issues.push("name_too_long");
  if (!isHexColor(input.color)) issues.push("color_invalid");
  const start = input.start_day;
  const end = input.end_day;
  const rangeWellFormed = Number.isInteger(start) && Number.isInteger(end) && start >= 1 && end >= start && end <= MAX_TRIP_DAYS;
  if (!rangeWellFormed) {
    issues.push("range_invalid");
  } else if (end > opts.dayCount) {
    issues.push("range_out_of_bounds");
  } else if (findOverlap({ start_day: start, end_day: end }, opts.existing, opts.editingId)) {
    issues.push("overlap");
  }
  if (opts.editingId === void 0 && opts.existing.length >= MAX_SEGMENTS_PER_TRIP) {
    issues.push("limit_reached");
  }
  return issues;
}

// src/shared/filter.ts
function dedupeAccommodations(rows2) {
  const byId = /* @__PURE__ */ new Map();
  for (const row of rows2) {
    const existing = byId.get(row.id);
    if (existing) {
      if (row.reservation_title && !existing.bookingTitles.includes(row.reservation_title)) {
        existing.bookingTitles.push(row.reservation_title);
      }
      continue;
    }
    byId.set(row.id, {
      ...row,
      bookingTitles: row.reservation_title ? [row.reservation_title] : []
    });
  }
  return [...byId.values()];
}
function isStayPartnerBooking(reservation) {
  return reservation.accommodation_id != null;
}
function reservationSpan(reservation, idx) {
  if (reservation.day_id == null) return null;
  const start = idx.posByDayId.get(reservation.day_id);
  if (start === void 0) return null;
  const rawEnd = reservation.end_day_id == null ? start : idx.posByDayId.get(reservation.end_day_id);
  const end = rawEnd ?? start;
  return { lo: Math.min(start, end), hi: Math.max(start, end) };
}
function accommodationSpan(stay, idx) {
  const start = idx.posByDayId.get(stay.start_day_id);
  const end = idx.posByDayId.get(stay.end_day_id);
  const lo = start ?? end;
  const hi = end ?? start;
  if (lo === void 0 || hi === void 0) return null;
  return { lo: Math.min(lo, hi), hi: Math.max(lo, hi) };
}
function stayNightSpan(stay, idx) {
  const span = accommodationSpan(stay, idx);
  return span && { lo: span.lo, hi: Math.max(span.lo, span.hi - 1) };
}
function stayInNights(stay, idx, nights) {
  const span = stayNightSpan(stay, idx);
  return span !== null && nights !== null && span.lo <= nights[1] && span.hi >= nights[0];
}
function usableBookings(reservations) {
  return reservations.filter((r) => !isStayPartnerBooking(r));
}
function countsForSegment(view, days, reservations, accommodations, idx, handover) {
  if (view.effStart === null || view.effEnd === null) return { places: 0, bookings: 0, stays: 0 };
  let places = 0;
  for (let pos = view.effStart; pos <= view.effEnd; pos++) {
    places += days[pos - 1]?.assignments?.length ?? 0;
  }
  const bookings = usableBookings(reservations).filter((r) => {
    const span = reservationSpan(r, idx);
    return span !== null && spanTouches(span.lo, span.hi, view);
  }).length;
  const nights = legNights(view, handover);
  const stays = dedupeAccommodations(accommodations).filter((a) => stayInNights(a, idx, nights)).length;
  return { places, bookings, stays };
}

// src/shared/format.ts
function dateParts(iso) {
  if (!iso) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  if (!match) return null;
  return { y: Number(match[1]), m: Number(match[2]), d: Number(match[3]) };
}
var EN_DASH = "\u2013";
function rangesToText(ranges) {
  return ranges.map(([lo, hi]) => lo === hi ? String(lo) : `${lo}${EN_DASH}${hi}`).join(", ");
}
function nightsBetween(lo, hi) {
  return Math.max(0, hi - lo);
}
function safeLabel(name, fallback) {
  const stripped = stripEmojiLike(name).trim().slice(0, 60);
  return stripped.length > 0 ? stripped : fallback;
}
function clip(text, max) {
  if (text.length <= max) return text;
  let out = "";
  for (const ch of text) {
    if (out.length + ch.length > max - 1) break;
    out += ch;
  }
  return `${out.trimEnd()}\u2026`;
}
var INVISIBLE_CODE_POINTS = /* @__PURE__ */ new Set([65038, 65039, 8205, 8419, 8203]);
function stripEmojiLike(text) {
  let out = "";
  for (const ch of text) {
    if (!INVISIBLE_CODE_POINTS.has(ch.codePointAt(0) ?? 0)) out += ch;
  }
  return out.replace(/[\p{Emoji_Presentation}\p{Emoji_Modifier}\p{Extended_Pictographic}\p{Regional_Indicator}]/gu, "").replace(/[ \t]+/g, " ");
}

// src/server/repo.ts
var COLUMNS = "id, trip_id, name, color, tone, start_day, end_day, created_at, updated_at";
var SQL_LIST = `SELECT ${COLUMNS} FROM segments WHERE trip_id = ? ORDER BY start_day ASC, end_day ASC, id ASC`;
var SQL_GET = `SELECT ${COLUMNS} FROM segments WHERE trip_id = ? AND id = ?`;
var SQL_COUNT = "SELECT COUNT(*) AS n FROM segments WHERE trip_id = ?";
var SQL_DELETE = "DELETE FROM segments WHERE trip_id = ? AND id = ?";
function freeGuard(self) {
  const scope = self ? "trip_id = ? AND id <> ?" : "trip_id = ?";
  return `NOT EXISTS (SELECT 1 FROM segments WHERE ${scope} AND start_day <= ? AND end_day >= ?
      AND NOT ((end_day = ? AND start_day < ?) OR (start_day = ? AND ? < end_day)))
  AND (SELECT COUNT(*) FROM segments WHERE ${scope} AND start_day <= ? AND end_day >= ?) < ?
  AND (SELECT COUNT(*) FROM segments WHERE ${scope} AND start_day <= ? AND end_day >= ?) < ?`;
}
function guardParams(tripId, input, selfId) {
  const scope = selfId === void 0 ? [tripId] : [tripId, selfId];
  const s = input.start_day;
  const e = input.end_day;
  return [
    ...scope,
    e,
    s,
    s,
    e,
    e,
    s,
    ...scope,
    s,
    s,
    MAX_LEGS_PER_DAY,
    ...scope,
    e,
    e,
    MAX_LEGS_PER_DAY
  ];
}
var SQL_INSERT_IF_FREE = `INSERT INTO segments (trip_id, name, color, tone, start_day, end_day)
SELECT ?, ?, ?, ?, ?, ?
WHERE (SELECT COUNT(*) FROM segments WHERE trip_id = ?) < ?
  AND ${freeGuard(false)}
RETURNING ${COLUMNS}`;
var SQL_UPDATE_IF_FREE = `UPDATE segments
SET name = ?, color = ?, tone = ?, start_day = ?, end_day = ?, updated_at = datetime('now')
WHERE id = ? AND trip_id = ?
  AND ${freeGuard(true)}
RETURNING ${COLUMNS}`;
function sqlListForTrips(count) {
  const placeholders = new Array(count).fill("?").join(", ");
  return `SELECT trip_id, name, color, tone, start_day, end_day FROM segments WHERE trip_id IN (${placeholders}) ORDER BY trip_id ASC, start_day ASC, id ASC`;
}
function toSegmentRow(raw) {
  if (!raw || typeof raw !== "object") return null;
  const r = raw;
  const id = Number(r["id"]);
  const tripId = Number(r["trip_id"]);
  const startDay = Number(r["start_day"]);
  const endDay = Number(r["end_day"]);
  if (!Number.isInteger(id) || !Number.isInteger(tripId)) return null;
  if (!Number.isInteger(startDay) || !Number.isInteger(endDay)) return null;
  const tone = isTone(r["tone"]) ? r["tone"] : "default";
  return {
    id,
    trip_id: tripId,
    name: String(r["name"] ?? ""),
    color: normalizeHexColor(r["color"]) ?? hexForTone(tone),
    tone,
    start_day: startDay,
    end_day: endDay,
    created_at: String(r["created_at"] ?? ""),
    updated_at: String(r["updated_at"] ?? "")
  };
}
function rows(raw) {
  const out = [];
  for (const r of raw) {
    const row = toSegmentRow(r);
    if (row) out.push(row);
  }
  return out;
}
async function listSegments(ctx, tripId) {
  return rows(await ctx.db.query(SQL_LIST, tripId));
}
async function getSegment(ctx, tripId, id) {
  const found = rows(await ctx.db.query(SQL_GET, tripId, id));
  return found[0] ?? null;
}
async function countSegments(ctx, tripId) {
  const result = await ctx.db.query(SQL_COUNT, tripId);
  return Number(result[0]?.n ?? 0);
}
async function insertSegmentIfFree(ctx, tripId, input) {
  const created = await ctx.db.query(
    SQL_INSERT_IF_FREE,
    tripId,
    input.name,
    input.color,
    toneForColor(input.color),
    input.start_day,
    input.end_day,
    tripId,
    MAX_SEGMENTS_PER_TRIP,
    ...guardParams(tripId, input)
  );
  return rows(created)[0] ?? null;
}
async function updateSegmentIfFree(ctx, tripId, id, input) {
  const updated = await ctx.db.query(
    SQL_UPDATE_IF_FREE,
    input.name,
    input.color,
    toneForColor(input.color),
    input.start_day,
    input.end_day,
    id,
    tripId,
    ...guardParams(tripId, input, id)
  );
  return rows(updated)[0] ?? null;
}
async function deleteSegment(ctx, tripId, id) {
  const { changes } = await ctx.db.exec(SQL_DELETE, tripId, id);
  return changes > 0;
}
async function listSegmentsForTrips(ctx, tripIds) {
  if (tripIds.length === 0) return [];
  const raw = await ctx.db.query(sqlListForTrips(tripIds.length), ...tripIds);
  const out = [];
  for (const item of raw) {
    if (!item || typeof item !== "object") continue;
    const r = item;
    const tripId = Number(r["trip_id"]);
    if (!Number.isInteger(tripId)) continue;
    out.push({ trip_id: tripId, name: String(r["name"] ?? "") });
  }
  return out;
}

// src/server/read-model.ts
async function withTrip(ctx, tripId, fn) {
  let trip;
  try {
    trip = await ctx.trips.getById(tripId);
  } catch {
    return null;
  }
  if (!trip) return null;
  return fn(trip);
}
async function buildOverview(ctx, tripId, trip) {
  const [days, reservations, accommodations, segmentRows] = await Promise.all([
    ctx.trips.getDays(tripId),
    ctx.trips.getReservations(tripId),
    ctx.trips.getAccommodations(tripId),
    listSegments(ctx, tripId)
  ]);
  const idx = buildDayIndex(days);
  const views = resolveAll(segmentRows, idx);
  const handover = handovers(views);
  const segments = views.map((view) => ({
    ...view,
    counts: countsForSegment(view, days, reservations, accommodations, idx, handover.get(view.id))
  }));
  const overviewDays = days.map((day, i) => ({
    id: day.id,
    pos: i + 1,
    date: day.date ?? null,
    title: day.title ?? null,
    assignmentCount: day.assignments?.length ?? 0
  }));
  const orphanBookings = usableBookings(reservations).filter((r) => reservationSpan(r, idx) === null).length;
  const orphanStays = dedupeAccommodations(accommodations).filter((a) => accommodationSpan(a, idx) === null).length;
  return {
    trip: {
      id: trip.id,
      title: trip.title ?? null,
      start_date: trip.start_date ?? null,
      end_date: trip.end_date ?? null
    },
    dayCount: idx.count,
    days: overviewDays,
    segments,
    uncovered: uncoveredRanges(segments, idx.count),
    unassigned: { bookings: orphanBookings, stays: orphanStays }
  };
}
function travelDay(segment, pos, handover) {
  if (handover?.from && pos === segment.effStart) return { from: handover.from.name, to: segment.name };
  if (handover?.to && pos === segment.effEnd) return { from: segment.name, to: handover.to.name };
  return null;
}
async function buildDetail(ctx, tripId, segmentId) {
  const [days, reservations, accommodations, segmentRows] = await Promise.all([
    ctx.trips.getDays(tripId),
    ctx.trips.getReservations(tripId),
    ctx.trips.getAccommodations(tripId),
    listSegments(ctx, tripId)
  ]);
  const idx = buildDayIndex(days);
  const views = resolveAll(segmentRows, idx);
  const segment = views.find((v) => v.id === segmentId);
  if (!segment) return null;
  const handover = handovers(views).get(segment.id);
  const detailDays = segment.effStart === null || segment.effEnd === null ? [] : days.slice(segment.effStart - 1, segment.effEnd).map((day, offset) => ({
    id: day.id,
    pos: segment.effStart + offset,
    date: day.date ?? null,
    title: day.title ?? null,
    places: (day.assignments ?? []).map((a) => ({
      name: a.place?.name ?? null,
      time: a.assignment_time ?? a.place?.place_time ?? null,
      categoryName: a.place?.category?.name ?? null,
      categoryColor: a.place?.category?.color ?? null
    })),
    notes: (day.notes_items ?? []).map((n) => ({ text: n.text, time: n.time ?? null })),
    travel: travelDay(segment, segment.effStart + offset, handover)
  }));
  const bookings = [];
  for (const reservation of usableBookings(reservations)) {
    const span = reservationSpan(reservation, idx);
    if (!span || !spanTouches(span.lo, span.hi, segment)) continue;
    bookings.push({
      id: reservation.id,
      title: reservation.title,
      type: reservation.type ?? null,
      status: reservation.status ?? null,
      time: reservation.reservation_time ?? null,
      confirmation: reservation.confirmation_number ?? null,
      fromPos: span.lo,
      toPos: span.hi,
      // A booking crossing a boundary really does belong to both legs; saying so
      // is better than letting the same row look like a duplicate.
      spansLegs: views.some((v) => v.id !== segment.id && spanTouches(span.lo, span.hi, v))
    });
  }
  const stays = [];
  for (const stay of dedupeAccommodations(accommodations)) {
    const span = accommodationSpan(stay, idx);
    if (!span || !stayInNights(stay, idx, legNights(segment, handover))) continue;
    stays.push({
      id: stay.id,
      placeName: stay.place_name ?? null,
      address: stay.place_address ?? null,
      checkIn: stay.check_in ?? null,
      checkOut: stay.check_out ?? null,
      confirmation: stay.confirmation ?? null,
      fromPos: span.lo,
      toPos: span.hi,
      nights: nightsBetween(span.lo, span.hi),
      bookingTitles: stay.bookingTitles
    });
  }
  return { segment, dayCount: idx.count, days: detailDays, bookings, stays };
}

// src/server/respond.ts
function json(status, body) {
  return { status, headers: { "content-type": "application/json" }, body: JSON.stringify(body) };
}
var badRequest = (detail) => json(400, { error: "bad_request", detail });
var notFound = () => json(404, { error: "not_found" });
var conflict = (detail) => json(409, { error: "conflict", detail });
var unprocessable = (issues) => json(422, { error: "invalid", issues });
function guard(handler) {
  return async (req, ctx) => {
    try {
      return await handler(req, ctx);
    } catch (err) {
      ctx.log.error("route failed", {
        path: req.path,
        method: req.method,
        message: err instanceof Error ? err.message : String(err)
      });
      return json(500, { error: "internal" });
    }
  };
}
function firstValue(raw) {
  if (typeof raw === "string") return raw;
  if (Array.isArray(raw) && typeof raw[0] === "string") return raw[0];
  return null;
}
function queryInt(query, key) {
  const raw = firstValue(query[key]);
  if (raw === null || raw.trim() === "") return null;
  const n = Number(raw);
  return Number.isInteger(n) && n > 0 ? n : null;
}
function bodyObject(body) {
  if (body && typeof body === "object" && !Array.isArray(body)) return body;
  if (typeof body === "string" && body.trim() !== "") {
    try {
      const parsed = JSON.parse(body);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) return parsed;
    } catch {
      return null;
    }
  }
  return null;
}
function bodyInt(body, key) {
  const raw = body[key];
  const n = typeof raw === "string" ? Number(raw) : raw;
  return typeof n === "number" && Number.isInteger(n) && n > 0 ? n : null;
}
async function announceChange(ctx, tripId) {
  try {
    await ctx.ws.broadcastToTrip(tripId, "changed", {});
  } catch (err) {
    ctx.log.warn("broadcast failed", { tripId, message: err instanceof Error ? err.message : String(err) });
  }
}

// src/server/routes.ts
function parseSegmentInput(body) {
  const missing = [];
  const rawName = body["name"];
  if (typeof rawName !== "string") missing.push("name");
  const rawColor = body["color"];
  const rawTone = body["tone"];
  const color = rawColor === void 0 ? isTone(rawTone) ? hexForTone(rawTone) : null : normalizeHexColor(rawColor);
  if (!color) missing.push("color");
  const startDay = bodyInt(body, "start_day");
  if (startDay === null) missing.push("start_day");
  const endDay = bodyInt(body, "end_day");
  if (endDay === null) missing.push("end_day");
  return {
    input: {
      name: normalizeName(rawName),
      color: color ?? hexForTone("default"),
      start_day: startDay ?? 0,
      end_day: endDay ?? 0
    },
    missing
  };
}
function fieldIssues(input, dayCount) {
  return validateSegmentInput(input, { dayCount, existing: [] });
}
async function loadDayIndex(ctx, tripId) {
  return buildDayIndex(await ctx.trips.getDays(tripId));
}
var routes = [
  {
    method: "GET",
    path: "/overview",
    auth: true,
    handler: guard(async (req, ctx) => {
      const tripId = queryInt(req.query, "tripId");
      if (tripId === null) return badRequest("tripId is required");
      await ensureSchema(ctx);
      const payload = await withTrip(ctx, tripId, (trip) => buildOverview(ctx, tripId, trip));
      return payload ? json(200, payload) : notFound();
    })
  },
  {
    method: "GET",
    path: "/segment-detail",
    auth: true,
    handler: guard(async (req, ctx) => {
      const tripId = queryInt(req.query, "tripId");
      if (tripId === null) return badRequest("tripId is required");
      const id = queryInt(req.query, "id");
      if (id === null) return badRequest("id is required");
      await ensureSchema(ctx);
      const result = await withTrip(ctx, tripId, () => buildDetail(ctx, tripId, id));
      return result ? json(200, result) : notFound();
    })
  },
  {
    method: "POST",
    path: "/segments",
    auth: true,
    handler: guard(async (req, ctx) => {
      const body = bodyObject(req.body);
      if (!body) return badRequest("a JSON object body is required");
      const tripId = bodyInt(body, "tripId");
      if (tripId === null) return badRequest("tripId is required");
      const { input, missing } = parseSegmentInput(body);
      if (missing.length > 0) return badRequest(`missing or invalid: ${missing.join(", ")}`);
      await ensureSchema(ctx);
      const result = await withTrip(ctx, tripId, async () => {
        const idx = await loadDayIndex(ctx, tripId);
        const issues = fieldIssues(input, idx.count);
        if (issues.length > 0) return unprocessable(issues);
        const created = await insertSegmentIfFree(ctx, tripId, input);
        if (!created) {
          const total = await countSegments(ctx, tripId);
          ctx.log.info("segment insert refused", { tripId, total });
          return conflict(
            total >= MAX_SEGMENTS_PER_TRIP ? "segment limit reached" : "overlaps an existing segment"
          );
        }
        await announceChange(ctx, tripId);
        return json(200, { segment: resolveSegment(created, idx.count, 0, idx.dateByPos) });
      });
      return result ?? notFound();
    })
  },
  {
    method: "PUT",
    path: "/segments",
    auth: true,
    handler: guard(async (req, ctx) => {
      const body = bodyObject(req.body);
      if (!body) return badRequest("a JSON object body is required");
      const tripId = bodyInt(body, "tripId");
      if (tripId === null) return badRequest("tripId is required");
      const id = bodyInt(body, "id");
      if (id === null) return badRequest("id is required");
      const { input, missing } = parseSegmentInput(body);
      if (missing.length > 0) return badRequest(`missing or invalid: ${missing.join(", ")}`);
      await ensureSchema(ctx);
      const result = await withTrip(ctx, tripId, async () => {
        const idx = await loadDayIndex(ctx, tripId);
        const issues = fieldIssues(input, idx.count);
        if (issues.length > 0) return unprocessable(issues);
        const updated = await updateSegmentIfFree(ctx, tripId, id, input);
        if (!updated) {
          const existing = await getSegment(ctx, tripId, id);
          return existing ? conflict("overlaps an existing segment") : notFound();
        }
        await announceChange(ctx, tripId);
        return json(200, { segment: resolveSegment(updated, idx.count, 0, idx.dateByPos) });
      });
      return result ?? notFound();
    })
  },
  {
    method: "DELETE",
    path: "/segments",
    auth: true,
    handler: guard(async (req, ctx) => {
      const tripId = queryInt(req.query, "tripId");
      if (tripId === null) return badRequest("tripId is required");
      const id = queryInt(req.query, "id");
      if (id === null) return badRequest("id is required");
      await ensureSchema(ctx);
      const result = await withTrip(ctx, tripId, async () => {
        const removed = await deleteSegment(ctx, tripId, id);
        if (!removed) return notFound();
        await announceChange(ctx, tripId);
        return json(200, { deleted: true });
      });
      return result ?? notFound();
    })
  }
];

// src/server/mcp-tools.ts
var TRIP_ID = {
  type: "integer",
  minimum: 1,
  description: "The TREK trip id. The calling user must be a member of the trip."
};
var SEGMENT_ID = {
  type: "integer",
  minimum: 1,
  description: "The segment id returned by list_trip_segments."
};
var SEGMENT_PROPERTIES = {
  name: {
    type: "string",
    minLength: 1,
    maxLength: NAME_MAX,
    description: "A short destination or leg name, such as Tokyo or Patagonia."
  },
  color: {
    type: "string",
    pattern: "^#[0-9a-fA-F]{6}$",
    description: "The segment colour as #rrggbb. Presets include #4F46E5, #10B981, #F59E0B and #EF4444."
  },
  start_day: {
    type: "integer",
    minimum: 1,
    maximum: MAX_TRIP_DAYS,
    description: "The inclusive 1-based position of the first trip day in the segment."
  },
  end_day: {
    type: "integer",
    minimum: 1,
    maximum: MAX_TRIP_DAYS,
    description: "The inclusive 1-based position of the last trip day in the segment."
  }
};
var READ_ANNOTATIONS = {
  readOnlyHint: true,
  destructiveHint: false,
  idempotentHint: true,
  openWorldHint: false
};
var WRITE_ANNOTATIONS = {
  readOnlyHint: false,
  destructiveHint: false,
  idempotentHint: false,
  openWorldHint: false
};
function route(method, path) {
  const found = routes.find((candidate) => candidate.method === method && candidate.path === path);
  if (!found) throw new Error(`missing internal route ${method} ${path}`);
  return found;
}
function responseBody(response) {
  let body = response.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return { data: body };
    }
  }
  return body && typeof body === "object" && !Array.isArray(body) ? body : { data: body ?? null };
}
async function invoke(method, path, input, ctx) {
  const query = {};
  if (method === "GET" || method === "DELETE") {
    for (const [key, value] of Object.entries(input)) query[key] = String(value);
  }
  const request = {
    method,
    path,
    query,
    body: method === "GET" || method === "DELETE" ? null : input,
    headers: {},
    // Authentication has already happened at the MCP boundary. The acting
    // user is carried by ctx, which is what ctx.trips uses for membership.
    user: null
  };
  const response = await route(method, path).handler(request, ctx);
  const payload = responseBody(response);
  const ok = response.status >= 200 && response.status < 300;
  return ok ? { ok: true, ...payload } : { ok: false, status: response.status, ...payload };
}
var mcpTools = [
  {
    name: "list_trip_segments",
    description: "List a trip\u2019s segments and its ordered days. Use before creating or changing a segment to choose valid day positions: segments may not overlap, except that a segment may start on the last day of the one before it, sharing that travel day.",
    inputSchema: {
      type: "object",
      properties: { tripId: TRIP_ID },
      required: ["tripId"],
      additionalProperties: false
    },
    annotations: READ_ANNOTATIONS,
    handler: (input, ctx) => invoke("GET", "/overview", input, ctx)
  },
  {
    name: "get_trip_segment",
    description: "Get one trip segment with the days, bookings and accommodation stays that fall within it.",
    inputSchema: {
      type: "object",
      properties: { tripId: TRIP_ID, id: SEGMENT_ID },
      required: ["tripId", "id"],
      additionalProperties: false
    },
    annotations: READ_ANNOTATIONS,
    handler: (input, ctx) => invoke("GET", "/segment-detail", input, ctx)
  },
  {
    name: "create_trip_segment",
    description: "Create a segment over an inclusive range of trip-day positions. It may share its first or last day with a neighbouring segment as a travel day, but may not otherwise overlap one. Call list_trip_segments first.",
    inputSchema: {
      type: "object",
      properties: { tripId: TRIP_ID, ...SEGMENT_PROPERTIES },
      required: ["tripId", "name", "color", "start_day", "end_day"],
      additionalProperties: false
    },
    annotations: WRITE_ANNOTATIONS,
    handler: (input, ctx) => invoke("POST", "/segments", input, ctx)
  },
  {
    name: "update_trip_segment",
    description: "Replace the name, colour and inclusive day range of an existing trip segment. All editable fields are required.",
    inputSchema: {
      type: "object",
      properties: { tripId: TRIP_ID, id: SEGMENT_ID, ...SEGMENT_PROPERTIES },
      required: ["tripId", "id", "name", "color", "start_day", "end_day"],
      additionalProperties: false
    },
    annotations: { ...WRITE_ANNOTATIONS, idempotentHint: true },
    handler: (input, ctx) => invoke("PUT", "/segments", input, ctx)
  },
  {
    name: "delete_trip_segment",
    description: "Permanently delete one segment. This only removes the segment; it does not delete trip days, bookings or stays.",
    inputSchema: {
      type: "object",
      properties: { tripId: TRIP_ID, id: SEGMENT_ID },
      required: ["tripId", "id"],
      additionalProperties: false
    },
    annotations: {
      readOnlyHint: false,
      destructiveHint: true,
      idempotentHint: true,
      openWorldHint: false
    },
    handler: (input, ctx) => invoke("DELETE", "/segments", input, ctx)
  }
];
var mcpToolDeclarations = mcpTools.map(({ handler: _handler, ...declaration }) => declaration);
function isPlainObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function errorResult(payload) {
  return { content: [{ type: "text", text: JSON.stringify(payload) }], isError: true };
}
var mcpToolProvider = {
  tools: mcpTools.map((tool) => tool.name),
  async callTool({ name, args }, ctx) {
    const tool = mcpTools.find((candidate) => candidate.name === name);
    if (!tool) return errorResult({ ok: false, error: "unknown_tool", detail: name });
    if (!isPlainObject(args)) return errorResult({ ok: false, error: "bad_request", detail: "arguments must be an object" });
    const result = await tool.handler(args, ctx);
    return result.ok === false ? errorResult(result) : result;
  }
};

// src/shared/i18n/de.ts
var de = {
  // Counts
  "legs.one": "{count} Etappe",
  "legs": "{count} Etappen",
  "days.one": "{count} Tag",
  "days": "{count} Tage",
  "places.one": "{count} Ort",
  "places": "{count} Orte",
  "notes.one": "{count} Notiz",
  "notes": "{count} Notizen",
  "bookings.one": "{count} Buchung",
  "bookings": "{count} Buchungen",
  "stays.one": "{count} Unterkunft",
  "stays": "{count} Unterk\xFCnfte",
  "nights.one": "{count} Nacht",
  "nights": "{count} N\xE4chte",
  // Days. The two short ones sit in calendar cells and the legend.
  "day": "Tag {day}",
  "dayRange": "Tag {from}\u2013{to}",
  "dayShort": "T{day}",
  "lengthShort": "{count} T.",
  // Tab frame
  "loadingLegs": "Etappen werden geladen \u2026",
  "noTripData": "Keine Reisedaten verf\xFCgbar.",
  "thisTrip": "Diese Reise",
  "calendar": "Kalender",
  "list": "Liste",
  "addLeg": "Etappe hinzuf\xFCgen",
  "daysNotInLeg": "{count} ohne Etappe",
  // Calendar
  "travelDayTitle": "Reisetag: {from} \u2192 {to}",
  "notInAnyLeg": "Keiner Etappe zugeordnet",
  "openLeg": "{name} \xF6ffnen",
  "noDates": "Diese Reise hat noch keine Daten, daher sind die Tage nummeriert.",
  "noDays": "Diese Reise hat noch keine Tage.",
  // List of legs
  "shortened": "gek\xFCrzt",
  "outsideTrip": "au\xDFerhalb der Reise",
  "daysGone": "Tag {from}\u2013{to}, nicht mehr Teil dieser Reise",
  "hide": "Ausblenden",
  "details": "Details",
  "edit": "Bearbeiten",
  "delete": "L\xF6schen",
  "uncovered.one": "{count} Tag geh\xF6rt zu keiner Etappe: {ranges}.",
  "uncovered": "{count} Tage geh\xF6ren zu keiner Etappe: {ranges}.",
  // {items} is "2 bookings", "1 stay" or "2 bookings and 1 stay".
  "unassigned.one": "{items} ist keinem Tag zugeordnet und kann daher zu keiner Etappe geh\xF6ren.",
  "unassigned": "{items} sind keinem Tag zugeordnet und k\xF6nnen daher zu keiner Etappe geh\xF6ren.",
  "noLegs": "Noch keine Etappen",
  "noLegsNoDays": "F\xFCge der Reise zuerst Tage hinzu und teile sie dann in Etappen auf.",
  "noLegsHint": "Teile diese Reise in Etappen auf, um Ablauf, Buchungen und Unterk\xFCnfte Ziel f\xFCr Ziel zu sehen.",
  "addFirstLeg": "Erste Etappe hinzuf\xFCgen",
  // Leg panel
  "legOutsideTrip": "Diese Etappe liegt au\xDFerhalb der Reise.",
  "close": "Schlie\xDFen",
  "collapseLeg": "Diese Etappe einklappen",
  "loadingLeg": "Etappe wird geladen \u2026",
  "scheduleHeading": "Ablauf",
  "scheduleEmpty": "Diese Etappe hat keine Tage.",
  "bookingsHeading": "Buchungen",
  "bookingsEmpty": "Keine Buchungen an diesen Tagen.",
  "staysHeading": "Unterk\xFCnfte",
  "staysEmpty": "Keine Unterk\xFCnfte an diesen Tagen.",
  "travelDayChip": "Reisetag \xB7 {from} \u2192 {to}",
  "nothingPlanned": "nichts geplant",
  "nothingPlannedForDay": "F\xFCr diesen Tag ist nichts geplant.",
  "unnamedPlace": "Unbenannter Ort",
  "revealCode": "Buchungscode anzeigen",
  "revealCodeLabel": "Buchungscode {code} anzeigen",
  "confirmed": "best\xE4tigt",
  "pending": "ausstehend",
  "inAnotherLeg": "auch in einer anderen Etappe",
  "checkIn": "Check-in {time}",
  "checkOut": "Check-out {time}",
  "unnamedStay": "Unterkunft",
  // Booking types: TREK's fixed list (RESERVATION_TYPES in its source)
  "bookingType.flight": "Flug",
  "bookingType.train": "Zug",
  "bookingType.bus": "Bus",
  "bookingType.car": "Auto",
  "bookingType.taxi": "Taxi",
  "bookingType.bicycle": "Fahrrad",
  "bookingType.cruise": "Kreuzfahrt",
  "bookingType.ferry": "F\xE4hre",
  "bookingType.cable_car": "Seilbahn",
  "bookingType.transit": "\xD6PNV",
  "bookingType.transport_other": "Sonstiges",
  "bookingType.hotel": "Unterkunft",
  "bookingType.restaurant": "Restaurant",
  "bookingType.event": "Veranstaltung",
  "bookingType.tour": "Gef\xFChrte Tour",
  "bookingType.activity": "Aktivit\xE4t",
  "bookingType.parking": "Parkplatz",
  "bookingType.other": "Sonstiges",
  // Editor
  "newLeg": "Neue Etappe",
  "editLeg": "Etappe bearbeiten",
  "name": "Name",
  "namePlaceholder": "Tokio",
  "color": "Farbe",
  "customColor": "Eigene Farbe",
  "chooseCustomColor": "Eigene Farbe ausw\xE4hlen",
  "custom": "Eigene",
  "firstDay": "Erster Tag",
  "lastDay": "Letzter Tag",
  "save": "Speichern",
  "cancel": "Abbrechen",
  "color.Indigo": "Indigo",
  "color.Emerald": "Smaragdgr\xFCn",
  "color.Amber": "Bernstein",
  "color.Red": "Rot",
  "color.Sky": "Himmelblau",
  "color.Violet": "Violett",
  "color.Teal": "Petrol",
  "color.Pink": "Pink",
  "issue.name_required": "Gib der Etappe einen Namen.",
  "issue.name_too_long": "Der Name darf h\xF6chstens {max} Zeichen lang sein.",
  "issue.color_invalid": "W\xE4hle eine g\xFCltige Farbe.",
  "issue.range_invalid": "Der letzte Tag darf nicht vor dem ersten liegen.",
  "issue.range_out_of_bounds": "Das liegt hinter dem letzten Tag der Reise.",
  "issue.overlap": "Diese Tage geh\xF6ren schon zu einer anderen Etappe. Etappen k\xF6nnen sich nur einen Reisetag teilen: den letzten Tag der einen und den ersten der n\xE4chsten.",
  "issue.limit_reached": "Eine Reise kann h\xF6chstens {max} Etappen haben.",
  // Dialogs and toasts
  "deleteTitle": "Diese Etappe l\xF6schen?",
  "deleteMessage": "\u201E{name}\u201C wird entfernt. Die Tage, Buchungen und Unterk\xFCnfte darin bleiben erhalten.",
  "legDeleted": "Etappe gel\xF6scht.",
  "legUpdated": "Etappe aktualisiert.",
  "legAdded": "Etappe hinzugef\xFCgt.",
  // Built on the server: day plan banners, trip map and PDF export. {days} and {legs}
  // are "3 days" and "2 legs".
  "legNumber": "Etappe {number}",
  "bannerStart": "{name} beginnt - Etappe {number} von {total}, {days}",
  "bannerStartTravel": "{name} beginnt - Etappe {number} von {total}, {days}, Reisetag ab {from}",
  "bannerEnd": "{name} endet",
  "tripSegments": "Reiseetappen",
  "pdfCoverage.one": "Diese Reise ist in {legs} aufgeteilt. Abgedeckt sind {covered} von {count} Tag.",
  "pdfCoverage": "Diese Reise ist in {legs} aufgeteilt. Abgedeckt sind {covered} von {count} Tagen.",
  "pdfGaps": "Tage ohne Etappe: {ranges}.",
  "pdfShortened.one": "{count} Etappe passt nicht mehr zur aktuellen Reisel\xE4nge und ist gek\xFCrzt oder ohne Tage aufgef\xFChrt.",
  "pdfShortened": "{count} Etappen passen nicht mehr zur aktuellen Reisel\xE4nge und sind gek\xFCrzt oder ohne Tage aufgef\xFChrt.",
  "pdfNotInTrip": "nicht in dieser Reise",
  "column.leg": "Etappe",
  "column.days": "Tage",
  "column.dates": "Datum",
  "column.places": "Orte",
  "column.stays": "Unterk\xFCnfte",
  "column.bookings": "Buchungen",
  // Request failures
  "errorInvalid": "Diese Etappe ist ung\xFCltig. Pr\xFCfe Tage und Namen.",
  "errorSession": "Deine Sitzung ist abgelaufen. Lade TREK neu und versuche es noch einmal.",
  "errorTripGone": "Diese Reise ist nicht mehr verf\xFCgbar.",
  "errorConflict": "Die Etappen wurden an anderer Stelle ge\xE4ndert. Sie werden neu geladen.",
  "errorUnknown": "Trip Segments antwortet nicht. Versuche es noch einmal."
};

// src/shared/i18n/en.ts
var en = {
  // Counts
  "legs.one": "{count} leg",
  "legs": "{count} legs",
  "days.one": "{count} day",
  "days": "{count} days",
  "places.one": "{count} place",
  "places": "{count} places",
  "notes.one": "{count} note",
  "notes": "{count} notes",
  "bookings.one": "{count} booking",
  "bookings": "{count} bookings",
  "stays.one": "{count} stay",
  "stays": "{count} stays",
  "nights.one": "{count} night",
  "nights": "{count} nights",
  // Days. The two short ones sit in calendar cells and the legend.
  "day": "Day {day}",
  "dayRange": "Day {from}\u2013{to}",
  "dayShort": "D{day}",
  "lengthShort": "{count}d",
  // Tab frame
  "loadingLegs": "Loading legs...",
  "noTripData": "No trip data available.",
  "thisTrip": "This trip",
  "calendar": "Calendar",
  "list": "List",
  "addLeg": "Add leg",
  "daysNotInLeg": "{count} not in a leg",
  // Calendar
  "travelDayTitle": "Travel day: {from} \u2192 {to}",
  "notInAnyLeg": "Not in any leg",
  "openLeg": "Open {name}",
  "noDates": "This trip has no dates yet, so days are shown by number.",
  "noDays": "This trip has no days yet.",
  // List of legs
  "shortened": "shortened",
  "outsideTrip": "outside the trip",
  "daysGone": "Days {from}-{to}, no longer in this trip",
  "hide": "Hide",
  "details": "Details",
  "edit": "Edit",
  "delete": "Delete",
  "uncovered.one": "{count} day is not in any leg: {ranges}.",
  "uncovered": "{count} days are not in any leg: {ranges}.",
  // {items} is "2 bookings", "1 stay" or "2 bookings and 1 stay".
  "unassigned.one": "{items} is not attached to a day, so it cannot belong to any leg.",
  "unassigned": "{items} are not attached to a day, so they cannot belong to any leg.",
  "noLegs": "No legs yet",
  "noLegsNoDays": "Add some days to the trip first, then split them into legs.",
  "noLegsHint": "Split this trip into legs to see its schedule, bookings and stays one destination at a time.",
  "addFirstLeg": "Add the first leg",
  // Leg panel
  "legOutsideTrip": "This leg is outside the trip.",
  "close": "Close",
  "collapseLeg": "Collapse this leg",
  "loadingLeg": "Loading this leg...",
  "scheduleHeading": "Schedule",
  "scheduleEmpty": "No days in this leg.",
  "bookingsHeading": "Bookings",
  "bookingsEmpty": "No bookings fall inside these days.",
  "staysHeading": "Stays",
  "staysEmpty": "No stays overlap these days.",
  "travelDayChip": "travel day \xB7 {from} \u2192 {to}",
  "nothingPlanned": "nothing planned",
  "nothingPlannedForDay": "Nothing planned for this day.",
  "unnamedPlace": "Unnamed place",
  "revealCode": "Reveal booking code",
  "revealCodeLabel": "Reveal booking code {code}",
  "confirmed": "confirmed",
  "pending": "pending",
  "inAnotherLeg": "also in another leg",
  "checkIn": "in {time}",
  "checkOut": "out {time}",
  "unnamedStay": "Stay",
  // Booking types: TREK's fixed list (RESERVATION_TYPES in its source)
  "bookingType.flight": "flight",
  "bookingType.train": "train",
  "bookingType.bus": "bus",
  "bookingType.car": "car",
  "bookingType.taxi": "taxi",
  "bookingType.bicycle": "bicycle",
  "bookingType.cruise": "cruise",
  "bookingType.ferry": "ferry",
  "bookingType.cable_car": "cable car",
  "bookingType.transit": "transit",
  "bookingType.transport_other": "other transport",
  "bookingType.hotel": "hotel",
  "bookingType.restaurant": "restaurant",
  "bookingType.event": "event",
  "bookingType.tour": "tour",
  "bookingType.activity": "activity",
  "bookingType.parking": "parking",
  "bookingType.other": "other",
  // Editor
  "newLeg": "New leg",
  "editLeg": "Edit leg",
  "name": "Name",
  "namePlaceholder": "Tokyo",
  "color": "Colour",
  "customColor": "Custom colour",
  "chooseCustomColor": "Choose a custom colour",
  "custom": "Custom",
  "firstDay": "First day",
  "lastDay": "Last day",
  "save": "Save",
  "cancel": "Cancel",
  "color.Indigo": "Indigo",
  "color.Emerald": "Emerald",
  "color.Amber": "Amber",
  "color.Red": "Red",
  "color.Sky": "Sky",
  "color.Violet": "Violet",
  "color.Teal": "Teal",
  "color.Pink": "Pink",
  "issue.name_required": "Give this leg a name.",
  "issue.name_too_long": "Keep the name under {max} characters.",
  "issue.color_invalid": "Pick a valid colour.",
  "issue.range_invalid": "The last day has to be on or after the first day.",
  "issue.range_out_of_bounds": "That is past the last day of the trip.",
  "issue.overlap": "Those days already belong to another leg. Legs can share only a travel day: the last day of one and the first of the next.",
  "issue.limit_reached": "A trip can have at most {max} legs.",
  // Dialogs and toasts
  "deleteTitle": "Delete this leg?",
  "deleteMessage": '"{name}" will be removed. The days, bookings and stays inside it are not affected.',
  "legDeleted": "Leg deleted.",
  "legUpdated": "Leg updated.",
  "legAdded": "Leg added.",
  // Built on the server: day plan banners, trip map and PDF export. {days} and {legs}
  // are "3 days" and "2 legs".
  "legNumber": "Leg {number}",
  "bannerStart": "{name} begins - leg {number} of {total}, {days}",
  "bannerStartTravel": "{name} begins - leg {number} of {total}, {days}, travel day from {from}",
  "bannerEnd": "{name} ends",
  "tripSegments": "Trip segments",
  "pdfCoverage.one": "This trip is split into {legs}, covering {covered} of {count} day.",
  "pdfCoverage": "This trip is split into {legs}, covering {covered} of {count} days.",
  "pdfGaps": "Days not in any leg: {ranges}.",
  "pdfShortened.one": "{count} leg no longer fits the trip's current length and is shown shortened or omitted.",
  "pdfShortened": "{count} legs no longer fit the trip's current length and are shown shortened or omitted.",
  "pdfNotInTrip": "not in this trip",
  "column.leg": "Leg",
  "column.days": "Days",
  "column.dates": "Dates",
  "column.places": "Places",
  "column.stays": "Stays",
  "column.bookings": "Bookings",
  // Request failures
  "errorInvalid": "That leg is not valid. Check the days and name.",
  "errorSession": "Your session expired. Reload TREK and try again.",
  "errorTripGone": "This trip is no longer available.",
  "errorConflict": "The legs changed somewhere else. Reloading.",
  "errorUnknown": "Trip Segments did not respond. Try again."
};

// src/shared/i18n/index.ts
var LANGUAGES = { en, de };
function matchLanguage(tag) {
  return [tag, tag.split("-")[0] ?? ""].find((code) => Object.hasOwn(LANGUAGES, code)) ?? "en";
}
function lookup(lang, key, count) {
  const messages = LANGUAGES[lang];
  const form = typeof count === "number" ? new Intl.PluralRules(lang).select(count) : "other";
  return (form === "other" ? void 0 : messages?.[`${key}.${form}`]) ?? messages?.[key];
}
function translate(lang, key, params = {}) {
  const text = lookup(lang, key, params.count) ?? lookup("en", key, params.count) ?? key;
  return text.replace(/\{(\w+)\}/g, (placeholder, name) => String(params[name] ?? placeholder));
}
var formatters = /* @__PURE__ */ new Map();
function formatDate(lang, y, m, d, opts) {
  const key = `${lang}:${JSON.stringify(opts)}`;
  let formatter = formatters.get(key);
  if (!formatter) {
    formatter = new Intl.DateTimeFormat(lang, { ...opts, timeZone: "UTC" });
    formatters.set(key, formatter);
  }
  return formatter.format(Date.UTC(y, m - 1, d));
}
function shortDate(lang, iso) {
  const parts = dateParts(iso);
  return parts ? formatDate(lang, parts.y, parts.m, parts.d, { month: "short", day: "numeric" }) : null;
}
var EN_DASH2 = "\u2013";
function dateRangeLabel(lang, from, to) {
  const dates = [.../* @__PURE__ */ new Set([shortDate(lang, from), shortDate(lang, to)])].filter(Boolean);
  return dates.length > 0 ? dates.join(` ${EN_DASH2} `) : null;
}

// src/server/i18n.ts
async function readLanguage(ctx) {
  try {
    const value = await ctx.settings?.get("language");
    return matchLanguage(typeof value === "string" ? value : "");
  } catch {
    return "en";
  }
}
function legName(lang, name, index) {
  return safeLabel(name, translate(lang, "legNumber", { number: index + 1 }));
}

// src/server/hooks/day-schedule.ts
function liveSegments(views) {
  const out = [];
  for (const view of views) {
    if (view.effStart === null || view.effEnd === null) continue;
    out.push({ view, start: view.effStart, end: view.effEnd });
  }
  return out;
}
function buildItems(views, idx, lang = "en") {
  const live = liveSegments(views);
  const total = live.length;
  const items = [];
  const handover = handovers(views);
  live.forEach(({ view, start }, i) => {
    if (items.length >= DAY_SCHEDULE_MAX_ITEMS) return;
    const dayId = idx.dayIdByPos[start - 1];
    if (dayId === void 0) return;
    const from = handover.get(view.id)?.from;
    const texts = {
      name: legName(lang, view.name, view.index),
      number: i + 1,
      total,
      days: translate(lang, "days", { count: view.effLength })
    };
    const label = from ? translate(lang, "bannerStartTravel", { ...texts, from: legName(lang, from.name, from.index) }) : translate(lang, "bannerStart", texts);
    items.push({
      id: `seg-${view.id}-start`,
      dayId,
      position: "start",
      tone: view.tone,
      label: clip(label, 120)
    });
  });
  live.forEach(({ view, start, end }) => {
    if (items.length >= DAY_SCHEDULE_MAX_ITEMS) return;
    if (end === start || handover.get(view.id)?.to) return;
    const dayId = idx.dayIdByPos[end - 1];
    if (dayId === void 0) return;
    items.push({
      id: `seg-${view.id}-end`,
      dayId,
      position: "end",
      tone: view.tone,
      label: clip(translate(lang, "bannerEnd", { name: legName(lang, view.name, view.index) }), 120)
    });
  });
  return items;
}
async function getSchedule(tripId, ctx) {
  try {
    await ensureSchema(ctx);
    const rows2 = await listSegments(ctx, tripId);
    if (rows2.length === 0) return [];
    const [days, lang] = await Promise.all([ctx.trips.getDays(tripId), readLanguage(ctx)]);
    const idx = buildDayIndex(days);
    return buildItems(resolveAll(rows2, idx), idx, lang);
  } catch (err) {
    ctx.log.warn("dayScheduleProvider failed", {
      tripId,
      message: err instanceof Error ? err.message : String(err)
    });
    return [];
  }
}

// src/shared/types.ts
var DEFAULT_TINT_MODE = "header-badge";
function coerceTintMode(value) {
  return value === "full-day" || value === "header-badge" || value === "badge-only" || value === "off" ? value : DEFAULT_TINT_MODE;
}
var DEFAULT_MAP_LINE_MODE = "with-stays";
function coerceMapLineMode(value) {
  return value === "with-stays" || value === "stops-only" || value === "off" ? value : DEFAULT_MAP_LINE_MODE;
}

// src/server/hooks/day-tint.ts
function buildTints(views, idx, mode = DEFAULT_TINT_MODE, lang = "en") {
  if (mode === "off") return [];
  const out = [];
  const handover = handovers(views);
  const painted = /* @__PURE__ */ new Set();
  for (const view of views) {
    if (view.effStart === null || view.effEnd === null) continue;
    const label = legName(lang, view.name, view.index).slice(0, 60);
    const next = handover.get(view.id)?.to ?? null;
    for (let pos = view.effStart; pos <= view.effEnd; pos++) {
      if (out.length >= DAY_TINT_MAX) return out;
      const dayId = idx.dayIdByPos[pos - 1];
      if (dayId === void 0 || painted.has(dayId)) continue;
      painted.add(dayId);
      if (next && pos === view.effEnd) {
        out.push(travelTint(dayId, view, next, mode, lang));
        continue;
      }
      out.push(
        mode === "full-day" ? { dayId, color: view.color, label } : mode === "badge-only" ? { dayId, badgeColor: view.color, label } : { dayId, headerColor: view.color, badgeColor: view.color, label }
      );
    }
  }
  return out;
}
function travelTint(dayId, from, to, mode, lang) {
  const label = clip(`${legName(lang, from.name, from.index)} \u2192 ${legName(lang, to.name, to.index)}`, 60);
  if (mode === "badge-only") return { dayId, badgeColor: to.color, label };
  if (mode === "full-day") return { dayId, headerColor: from.color, badgeColor: to.color, activityColor: to.color, label };
  return { dayId, headerColor: from.color, badgeColor: to.color, label };
}
async function readTintMode(ctx) {
  try {
    return coerceTintMode(await ctx.settings?.get("tintMode"));
  } catch {
    return DEFAULT_TINT_MODE;
  }
}
async function getDayTints(tripId, ctx) {
  try {
    await ensureSchema(ctx);
    const rows2 = await listSegments(ctx, tripId);
    if (rows2.length === 0) return [];
    const mode = await readTintMode(ctx);
    if (mode === "off") return [];
    const [days, lang] = await Promise.all([ctx.trips.getDays(tripId), readLanguage(ctx)]);
    const idx = buildDayIndex(days);
    return buildTints(resolveAll(rows2, idx), idx, mode, lang);
  } catch (err) {
    ctx.log.warn("dayTintProvider failed", {
      tripId,
      message: err instanceof Error ? err.message : String(err)
    });
    return [];
  }
}

// src/server/geometry.ts
function isFiniteLatLng(lat, lng) {
  return typeof lat === "number" && typeof lng === "number" && Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}
function cleanPath(raw) {
  const out = [];
  for (const [lat, lng] of raw) {
    if (!isFiniteLatLng(lat, lng)) continue;
    const point = [lat, lng];
    const last = out[out.length - 1];
    if (last && last[0] === point[0] && last[1] === point[1]) continue;
    out.push(point);
  }
  return out;
}
function decimate(points, max) {
  if (max <= 0) return [];
  if (points.length <= max) return [...points];
  if (max === 1) return [points[0]];
  const out = [];
  const step = (points.length - 1) / (max - 1);
  for (let i = 0; i < max; i++) out.push(points[Math.round(i * step)]);
  return out;
}
function allocateBudget(counts, total, perFeature) {
  const capped = counts.map((c) => Math.max(0, Math.min(c, perFeature)));
  const sum = capped.reduce((a, b) => a + b, 0);
  if (sum <= total) return capped;
  const out = capped.map((c) => c === 0 ? 0 : Math.max(2, Math.floor(c * total / sum)));
  let used = out.reduce((a, b) => a + b, 0);
  while (used > total) {
    let largest = -1;
    for (let i = 0; i < out.length; i++) {
      if (out[i] > 2 && (largest < 0 || out[i] > out[largest])) largest = i;
    }
    if (largest < 0) break;
    out[largest] -= 1;
    used -= 1;
  }
  for (let i = out.length - 1; i >= 0 && used > total; i--) {
    used -= out[i];
    out[i] = 0;
  }
  return out.map((v, i) => Math.min(v, capped[i]));
}

// src/server/hooks/map-layer.ts
function buildNightStops(accommodations, idx) {
  const stays = dedupeAccommodations(accommodations).map((stay) => ({ stay, span: stayNightSpan(stay, idx) })).filter((s) => s.span !== null && isFiniteLatLng(s.stay.place_lat, s.stay.place_lng)).sort((a, b) => a.span.lo - b.span.lo || a.stay.id - b.stay.id);
  const nights = /* @__PURE__ */ new Map();
  for (const { stay, span } of stays) {
    for (let pos = span.lo; pos <= span.hi; pos++) {
      if (!nights.has(pos)) nights.set(pos, [stay.place_lat, stay.place_lng]);
    }
  }
  return nights;
}
function legPoints(days, start, end, nights, lastNight) {
  const raw = [];
  for (let pos = start; pos <= end; pos++) {
    const day = days[pos - 1];
    if (!day) continue;
    for (const assignment of day.assignments ?? []) {
      raw.push([assignment.place?.lat, assignment.place?.lng]);
    }
    const stay = pos <= lastNight ? nights.get(pos) : void 0;
    if (stay) raw.push(stay);
  }
  return raw;
}
function buildFeatures(views, days, nights = /* @__PURE__ */ new Map(), lang = "en") {
  const handover = handovers(views);
  const live = [];
  for (const view of views) {
    if (view.effStart === null || view.effEnd === null) continue;
    const lastNight = legNights(view, handover.get(view.id))?.[1] ?? 0;
    live.push({ view, path: cleanPath(legPoints(days, view.effStart, view.effEnd, nights, lastNight)) });
  }
  const allowance = allocateBudget(
    live.map((l) => l.path.length),
    MAP_POLYLINE_VERTEX_BUDGET,
    MAP_FEATURE_VERTEX_MAX
  );
  const features = [];
  live.forEach(({ view, path }, i) => {
    const label = legName(lang, view.name, view.index).slice(0, 80);
    const points = decimate(path, allowance[i] ?? 0);
    if (points.length >= 2) {
      features.push({
        type: "polyline",
        points,
        tone: view.tone,
        width: MAP_POLYLINE_WIDTH,
        opacity: MAP_POLYLINE_OPACITY,
        dash: "solid",
        label
      });
      return;
    }
    const only = path[0];
    if (only) {
      features.push({
        type: "circle",
        center: only,
        radiusM: MAP_CIRCLE_RADIUS_M,
        tone: view.tone,
        opacity: MAP_POLYLINE_OPACITY,
        fill: true,
        label
      });
    }
  });
  return features;
}
async function readMapLineMode(ctx) {
  try {
    return coerceMapLineMode(await ctx.settings?.get("mapLines"));
  } catch {
    return DEFAULT_MAP_LINE_MODE;
  }
}
async function getLayers(tripId, ctx) {
  try {
    await ensureSchema(ctx);
    const rows2 = await listSegments(ctx, tripId);
    if (rows2.length === 0) return [];
    const mode = await readMapLineMode(ctx);
    if (mode === "off") return [];
    const [days, accommodations, lang] = await Promise.all([
      ctx.trips.getDays(tripId),
      mode === "with-stays" ? ctx.trips.getAccommodations(tripId) : Promise.resolve([]),
      readLanguage(ctx)
    ]);
    const idx = buildDayIndex(days);
    const features = buildFeatures(resolveAll(rows2, idx), days, buildNightStops(accommodations, idx), lang);
    if (features.length === 0) return [];
    return [{ id: "segments", name: translate(lang, "tripSegments"), features }];
  } catch (err) {
    ctx.log.warn("mapLayerProvider failed", {
      tripId,
      message: err instanceof Error ? err.message : String(err)
    });
    return [];
  }
}

// src/server/hooks/pdf-section.ts
function buildSections(views, dayCount, counts, lang = "en") {
  if (views.length === 0) return [];
  const covered = coveredDayCount(views, dayCount);
  const gaps = uncoveredRanges(views, dayCount);
  const drifted = views.filter((v) => v.status !== "ok");
  const paragraphs = [
    translate(lang, "pdfCoverage", {
      legs: translate(lang, "legs", { count: views.length }),
      covered,
      count: dayCount
    })
  ];
  if (gaps.length > 0) {
    paragraphs.push(translate(lang, "pdfGaps", { ranges: rangesToText(gaps) }));
  }
  if (drifted.length > 0) {
    paragraphs.push(translate(lang, "pdfShortened", { count: drifted.length }));
  }
  const rows2 = views.slice(0, PDF_MAX_ROWS).map((view) => {
    const c = counts.get(view.id) ?? { places: 0, stays: 0, bookings: 0 };
    const days = view.effStart === null || view.effEnd === null ? translate(lang, "pdfNotInTrip") : rangesToText([[view.effStart, view.effEnd]]);
    return [
      legName(lang, view.name, view.index),
      days,
      dateRangeLabel(lang, view.startDate, view.endDate) ?? "-",
      String(c.places),
      String(c.stays),
      String(c.bookings)
    ];
  });
  return [
    {
      title: translate(lang, "tripSegments"),
      paragraphs,
      table: {
        headers: [
          translate(lang, "column.leg"),
          translate(lang, "column.days"),
          translate(lang, "column.dates"),
          translate(lang, "column.places"),
          translate(lang, "column.stays"),
          translate(lang, "column.bookings")
        ],
        rows: rows2
      }
    }
  ];
}
async function getSections(tripId, ctx) {
  try {
    await ensureSchema(ctx);
    const rows2 = await listSegments(ctx, tripId);
    if (rows2.length === 0) return [];
    const [days, reservations, accommodations, lang] = await Promise.all([
      ctx.trips.getDays(tripId),
      ctx.trips.getReservations(tripId),
      ctx.trips.getAccommodations(tripId),
      readLanguage(ctx)
    ]);
    const idx = buildDayIndex(days);
    const views = resolveAll(rows2, idx);
    const handover = handovers(views);
    const counts = new Map(
      views.map((v) => [v.id, countsForSegment(v, days, reservations, accommodations, idx, handover.get(v.id))])
    );
    return buildSections(views, idx.count, counts, lang);
  } catch (err) {
    ctx.log.warn("pdfSectionProvider failed", {
      tripId,
      message: err instanceof Error ? err.message : String(err)
    });
    return [];
  }
}

// src/server/hooks/trip-card.ts
function buildCards(rows2, lang = "en") {
  const namesByTrip = /* @__PURE__ */ new Map();
  for (const row of rows2) {
    const names = namesByTrip.get(row.trip_id);
    if (names) names.push(row.name);
    else namesByTrip.set(row.trip_id, [row.name]);
  }
  const cards = [];
  for (const [tripId, names] of namesByTrip) {
    const preview = names.slice(0, TRIP_CARD_NAME_PREVIEW).map((n, i) => legName(lang, n, i));
    const extra = names.length - preview.length;
    cards.push({
      tripId,
      id: "segments",
      label: translate(lang, "legs", { count: names.length }),
      value: (preview.join(", ") + (extra > 0 ? ` +${extra}` : "")).slice(0, 256),
      icon: "Route",
      tone: "default"
    });
  }
  return cards;
}
async function getCards(tripIds, ctx) {
  try {
    if (!Array.isArray(tripIds) || tripIds.length === 0) return [];
    const ids = tripIds.filter((id) => Number.isInteger(id) && id > 0).slice(0, TRIP_CARD_MAX_TRIPS);
    if (ids.length === 0) return [];
    await ensureSchema(ctx);
    const rows2 = await listSegmentsForTrips(ctx, ids);
    return rows2.length === 0 ? [] : buildCards(rows2, await readLanguage(ctx));
  } catch (err) {
    ctx.log.warn("tripCardProvider failed", {
      count: tripIds?.length ?? 0,
      message: err instanceof Error ? err.message : String(err)
    });
    return [];
  }
}

// src/server/index.ts
var plugin = {
  async onLoad(ctx) {
    await ensureSchema(ctx);
    ctx.log.info("trip-segments loaded");
  },
  routes,
  /**
   * Each of these needs its matching permission in trek-plugin.json — `hook:*`,
   * or `mcp:tools` for mcpToolProvider. Without it the plugin still installs and
   * activates, and the hook is simply never called — no error, no log, nothing.
   * test/plugin.test.ts asserts the two lists agree, with no exceptions.
   *
   * mcpToolProvider also needs `capabilities.mcpTools` in the manifest: the host
   * only advertises tools declared there, whatever this build reports.
   */
  hooks: {
    dayScheduleProvider: { getSchedule },
    dayTintProvider: { getDayTints },
    mapLayerProvider: { getLayers },
    pdfSectionProvider: { getSections },
    tripCardProvider: { getCards },
    mcpToolProvider
  }
};
var index_default = plugin;
