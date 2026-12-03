export type LeadInput = { name: string; email: string; phone?: string; company?: string; serviceInterest?: string; budget?: number; timeline?: string; consent?: boolean };

export function scoreLead(lead: LeadInput) {
  const criteria = [
    { reason: 'Valid contact email', points: 20, matched: /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(lead.email) },
    { reason: 'Company identified', points: 15, matched: Boolean(lead.company?.trim()) },
    { reason: 'Service interest identified', points: 20, matched: Boolean(lead.serviceInterest?.trim()) },
    { reason: 'Budget at least 2,000 USD', points: 25, matched: (lead.budget ?? 0) >= 2000 },
    { reason: 'Implementation timeline supplied', points: 15, matched: Boolean(lead.timeline?.trim()) },
    { reason: 'Phone supplied', points: 5, matched: Boolean(lead.phone?.trim()) },
  ];
  const score = criteria.reduce((n, c) => n + (c.matched ? c.points : 0), 0);
  return { score, qualificationStatus: score >= 65 ? 'qualified' : 'unqualified', criteria };
}

export const appointmentMinutes = { discovery: 30, consultation: 60, technical: 60 } as const;
export type AppointmentType = keyof typeof appointmentMinutes;

/** Fictional Nexa office hours: Sunday–Thursday, 09:00–17:00 Asia/Riyadh (UTC+03). */
export function validateSlot(startsAt: string, type: AppointmentType, now = new Date()) {
  const start = new Date(startsAt);
  if (!Number.isFinite(start.valueOf())) throw new Error('Invalid appointment timestamp.');
  if (start <= now) throw new Error('Appointments must be in the future.');
  const local = new Date(start.valueOf() + 3 * 3600000);
  const minutes = local.getUTCHours() * 60 + local.getUTCMinutes();
  if ([5, 6].includes(local.getUTCDay()) || local.getUTCSeconds() !== 0 || local.getUTCMilliseconds() !== 0 || minutes % 30 !== 0 || minutes < 9 * 60 || minutes + appointmentMinutes[type] > 17 * 60) {
    throw new Error('Choose a half-hour slot Sunday–Thursday, 09:00–17:00 Asia/Riyadh.');
  }
  return { startsAt: start.toISOString(), endsAt: new Date(start.valueOf() + appointmentMinutes[type] * 60000).toISOString() };
}

export function candidateSlots(date: string, type: AppointmentType, now = new Date()) {
  const calendarDate = new Date(`${date}T12:00:00Z`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(calendarDate.valueOf()) || calendarDate.toISOString().slice(0, 10) !== date) throw new Error('Use a valid YYYY-MM-DD date.');
  const results: { startsAt: string; endsAt: string }[] = [];
  for (let minutes = 540; minutes + appointmentMinutes[type] <= 1020; minutes += 30) {
    const iso = `${date}T${String(Math.floor(minutes / 60)).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}:00+03:00`;
    try { results.push(validateSlot(iso, type, now)); } catch { /* outside office hours or past */ }
  }
  return results;
}

export function chunkText(text: string, size = 1600, overlap = 200) {
  const clean = text.replace(/\r\n/g, '\n').replace(/\u0000/g, '').trim();
  if (size < 100 || overlap < 0 || overlap >= size) throw new Error('Invalid chunk configuration.');
  const chunks: string[] = [];
  for (let offset = 0; offset < clean.length; offset += size - overlap) {
    chunks.push(clean.slice(offset, offset + size));
    if (offset + size >= clean.length) break;
  }
  return chunks;
}

export function normalizeVector(values: number[]) {
  if (values.length !== 768 || values.some(v => !Number.isFinite(v))) throw new Error('Embedding must contain 768 finite dimensions.');
  const norm = Math.sqrt(values.reduce((n, x) => n + x * x, 0));
  if (!norm) throw new Error('Embedding vector is empty.');
  return values.map(x => x / norm);
}
