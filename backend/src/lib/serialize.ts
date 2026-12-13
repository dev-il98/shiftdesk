export const user = (r: any) => ({ id: r.id, name: r.name, email: r.email, role: r.role });

export const template = (r: any) => ({
  id: r.id,
  name: r.name,
  startTime: String(r.start_time).slice(0, 5),
  endTime: String(r.end_time).slice(0, 5),
  breakMinutes: r.break_minutes,
  crossesMidnight: String(r.end_time) <= String(r.start_time),
});

export const shift = (r: any) => ({
  id: r.id,
  userId: r.user_id,
  templateId: r.template_id,
  startsAt: r.starts_at,
  endsAt: r.ends_at,
  breakMinutes: r.break_minutes,
});

export const attendance = (r: any) => ({
  id: r.id,
  userId: r.user_id,
  shiftId: r.shift_id,
  clockIn: r.clock_in,
  clockOut: r.clock_out,
});
