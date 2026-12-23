import { safeLabel } from '../shared/format';
import { translate } from '../shared/i18n';

/** A leg's name as the host can show it, or `Leg 3` when nothing of it would be left. */
export function legName(lang: string, name: string, index: number): string {
  return safeLabel(name, translate(lang, 'legNumber', { number: index + 1 }));
}
