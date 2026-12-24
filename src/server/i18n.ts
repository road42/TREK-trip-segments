/*
 * What all five hooks need to show text in the user's language, kept here so that
 * none of them has to repeat it. The counterpart for the tab is client-src/i18n.ts.
 */
import { safeLabel } from '../shared/format';
import { matchLanguage, translate } from '../shared/i18n';
import type { PluginContext } from '../shared/host-types';

/**
 * The language for the texts the hooks build: the user's `language` setting, or
 * English until one is chosen.*
 */
export async function readLanguage(ctx: PluginContext): Promise<string> {
  try {
    const value = await ctx.settings?.get('language');
    return matchLanguage(typeof value === 'string' ? value : '');
  } catch {
    return 'en';
  }
}

/**
 * A leg's name as the host can show it. The host strips emoji and drops texts that
 * end up empty, so a leg named only with a flag is called `Leg 3` instead.
 */
export function legName(lang: string, name: string, index: number): string {
  return safeLabel(name, translate(lang, 'legNumber', { number: index + 1 }));
}
