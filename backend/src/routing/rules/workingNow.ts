import { localParts } from "../../time.js";
import type { Shift } from "../types.js";

// Rule 3, part 1: is this agent working at the moment? Everything is judged in the agent's local time.
export function isWorkingNow(shift: Shift, at: Date): boolean {
  const { local_time, local_weekday } = localParts(at, shift.timezone);
  const { work_days, work_start, work_end } = shift;

  // A shift with the same start and end time has no hours.
  if (work_start === work_end) return false;

  if (work_start < work_end) {
    return work_days.includes(local_weekday) && local_time >= work_start && local_time < work_end;
  }

  // An overnight shift, for example 22:00 to 06:00. It belongs to the day it starts on.
  const yesterday = local_weekday === 1 ? 7 : local_weekday - 1;
  const eveningPart = work_days.includes(local_weekday) && local_time >= work_start;
  const morningPart = work_days.includes(yesterday) && local_time < work_end;
  return eveningPart || morningPart;
}
