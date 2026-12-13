export type Role = 'admin' | 'manager' | 'employee';
export interface User { id: number; name: string; email: string; role: Role }
export interface Template { id: number; name: string; startTime: string; endTime: string; breakMinutes: number; crossesMidnight: boolean }
export interface Shift { id: number; userId: number; templateId: number | null; startsAt: string; endsAt: string; breakMinutes: number }
export interface AttendanceRecord { id: number; userId: number; shiftId: number | null; clockIn: string; clockOut: string | null }
export interface DayRow {
  date: string; status: 'present' | 'open' | 'absent' | 'scheduled';
  lateMin: number; workedMin: number; regularMin: number; overtimeMin: number;
  firstClockIn: string | null; lastClockOut: string | null;
}
export interface EmployeeReport {
  userId: number; name: string; days: DayRow[];
  totals: { workedMin: number; regularMin: number; overtimeMin: number; daysPresent: number; daysAbsent: number; lateMin: number };
}
export interface Report { month: string; rule: { dailyThresholdMin: number; weeklyThresholdMin: number; multiplier: number }; employees: EmployeeReport[] }
