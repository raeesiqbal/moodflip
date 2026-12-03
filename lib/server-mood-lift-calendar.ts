import type { getSupabaseAdmin } from '@/lib/supabase';
import { MOOD_LIFT_TIMEZONE_HEADER, moodLiftDate } from './mood-lift-calendar';

export async function getMoodLiftCalendar(admin: ReturnType<typeof getSupabaseAdmin>, userId: string, request: Request) {
  const read = async () => {
    const { data, error } = await admin.from('profiles').select('mood_lift_timezone').eq('id', userId).single();
    if (error) throw error;
    return data.mood_lift_timezone as string | null;
  };
  let timezone = await read();
  const candidate = request.headers.get(MOOD_LIFT_TIMEZONE_HEADER);
  if (!timezone) {
    let canonical = 'UTC';
    if (candidate && candidate.length <= 100 && /^[a-zA-Z][a-zA-Z0-9_+/-]*$/.test(candidate)) {
      try {
        canonical = new Intl.DateTimeFormat('en', { timeZone: candidate }).resolvedOptions().timeZone;
      } catch {
        // Clients with an invalid or missing timezone use UTC.
      }
    }
    const { error } = await admin.from('profiles').update({ mood_lift_timezone: canonical })
      .eq('id', userId).is('mood_lift_timezone', null);
    if (error) throw error;
    timezone = await read();
  }
  if (!timezone) throw new Error('Mood Lift timezone could not be saved');
  return { timezone, date: moodLiftDate(timezone) };
}
