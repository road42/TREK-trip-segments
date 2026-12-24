import { buildDayIndex, coveredDayCount, handovers, resolveAll, uncoveredRanges } from '../../shared/drift';
import { countsForSegment } from '../../shared/filter';
import { PDF_MAX_ROWS } from '../../shared/limits';
import { rangesToText } from '../../shared/format';
import { dateRangeLabel, translate } from '../../shared/i18n';
import { legName, readLanguage } from '../i18n';
import { listSegments } from '../repo';
import { ensureSchema } from '../schema';
import type { PdfSection, PluginContext } from '../../shared/host-types';
import type { SegmentCounts, SegmentView } from '../../shared/types';

/**
 * One section summarising the legs. Returns an empty array when the trip has no
 * segments — a plugin should not put an empty table into somebody's PDF export.
 *
 * Host caps: 5 sections, 20 paragraphs of 2000 chars, 8 headers, 50 rows. Our
 * own 40-segment limit keeps the table under the row cap by construction.
 */
export function buildSections(
  views: readonly SegmentView[],
  dayCount: number,
  counts: ReadonlyMap<number, SegmentCounts>,
  lang = 'en',
): PdfSection[] {
  if (views.length === 0) return [];

  const covered = coveredDayCount(views, dayCount);
  const gaps = uncoveredRanges(views, dayCount);
  const drifted = views.filter((v) => v.status !== 'ok');

  const paragraphs: string[] = [
    translate(lang, 'pdfCoverage', {
      legs: translate(lang, 'legs', { count: views.length }),
      covered,
      count: dayCount,
    }),
  ];
  if (gaps.length > 0) {
    paragraphs.push(translate(lang, 'pdfGaps', { ranges: rangesToText(gaps) }));
  }
  if (drifted.length > 0) {
    paragraphs.push(translate(lang, 'pdfShortened', { count: drifted.length }));
  }

  const rows = views.slice(0, PDF_MAX_ROWS).map((view) => {
    const c = counts.get(view.id) ?? { places: 0, stays: 0, bookings: 0 };
    const days =
      view.effStart === null || view.effEnd === null
        ? translate(lang, 'pdfNotInTrip')
        : rangesToText([[view.effStart, view.effEnd]]);

    return [
      legName(lang, view.name, view.index),
      days,
      dateRangeLabel(lang, view.startDate, view.endDate) ?? '-',
      String(c.places),
      String(c.stays),
      String(c.bookings),
    ];
  });

  return [
    {
      title: translate(lang, 'tripSegments'),
      paragraphs,
      table: {
        headers: [
          translate(lang, 'column.leg'),
          translate(lang, 'column.days'),
          translate(lang, 'column.dates'),
          translate(lang, 'column.places'),
          translate(lang, 'column.stays'),
          translate(lang, 'column.bookings'),
        ],
        rows,
      },
    },
  ];
}

export async function getSections(tripId: number, ctx: PluginContext): Promise<PdfSection[]> {
  try {
    await ensureSchema(ctx);

    const rows = await listSegments(ctx, tripId);
    if (rows.length === 0) return [];

    const [days, reservations, accommodations, lang] = await Promise.all([
      ctx.trips.getDays(tripId),
      ctx.trips.getReservations(tripId),
      ctx.trips.getAccommodations(tripId),
      readLanguage(ctx),
    ]);

    const idx = buildDayIndex(days);
    const views = resolveAll(rows, idx);
    const handover = handovers(views);
    const counts = new Map(
      views.map((v) => [v.id, countsForSegment(v, days, reservations, accommodations, idx, handover.get(v.id))]),
    );

    return buildSections(views, idx.count, counts, lang);
  } catch (err) {
    ctx.log.warn('pdfSectionProvider failed', {
      tripId,
      message: err instanceof Error ? err.message : String(err),
    });
    return [];
  }
}
