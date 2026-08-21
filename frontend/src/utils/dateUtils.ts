/**
 * Utility functions for date & time parsing and formatting in EcoRide.
 */

/**
 * Parses a date string (e.g. "2026-08-21" or ISO string) and a 12-hour/24-hour time string
 * (e.g. "09:30 AM", "05:30 PM", "17:30") into a precise Epoch millisecond timestamp.
 * 
 * Correctly accounts for AM/PM designators so 5:30 PM (17:30) is chronologically
 * ordered AFTER 9:30 AM (09:30) on the same date.
 */
export function parseRideDateTimeToMs(dateStr?: string, timeStr?: string): number {
  if (!dateStr) return 0;
  
  let year = 2026;
  let month = 7;
  let day = 21;

  const d = new Date(dateStr);
  if (!isNaN(d.getTime())) {
    year = d.getFullYear();
    month = d.getMonth();
    day = d.getDate();
  } else {
    const parts = dateStr.split("-").map(Number);
    if (parts.length === 3) {
      year = parts[0];
      month = parts[1] - 1;
      day = parts[2];
    }
  }

  let hours = 0;
  let minutes = 0;

  if (timeStr) {
    const raw = timeStr.trim().toUpperCase();
    const isPM = raw.includes("PM");
    const isAM = raw.includes("AM");
    const cleanTime = raw.replace(/(AM|PM)/g, "").trim();
    const timeParts = cleanTime.split(":").map(p => parseInt(p, 10));

    if (timeParts.length >= 2 && !isNaN(timeParts[0]) && !isNaN(timeParts[1])) {
      hours = timeParts[0];
      minutes = timeParts[1];

      if (isPM && hours < 12) {
        hours += 12;
      } else if (isAM && hours === 12) {
        hours = 0;
      }
    }
  }

  return new Date(year, month, day, hours, minutes, 0, 0).getTime();
}

/**
 * Formats a date string (YYYY-MM-DD) into a friendly short string (e.g. "Aug 21").
 */
export function formatRideDate(dateStr?: string): string {
  if (!dateStr) return "";
  const parts = dateStr.split("-");
  if (parts.length !== 3) return dateStr;
  const [year, month, day] = parts;
  const date = new Date(Number(year), Number(month) - 1, Number(day));
  return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
