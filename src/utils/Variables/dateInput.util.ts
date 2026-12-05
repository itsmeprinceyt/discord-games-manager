/** "YYYY-MM-DDTHH:mm" for a datetime-local input, rendered in local time. */
export function getLocalDateTimeString(date: Date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");

  return `${year}-${month}-${day}T${hours}:${minutes}`;
}

/** Validates a datetime-local value; returns an error message or "" when valid. */
export function validateDateTimeString(dateTimeString: string): string {
  if (!dateTimeString) return "Date and time are required";
  const dateTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/;
  if (!dateTimePattern.test(dateTimeString)) return "Invalid date/time format";
  const [datePart, timePart] = dateTimeString.split("T");
  const [year, month, day] = datePart.split("-").map(Number);
  const [hours, minutes] = timePart.split(":").map(Number);
  if (year < 1000 || year > 9999) return "Year must be between 1000 and 9999";
  if (month < 1 || month > 12) return "Month must be between 01 and 12";
  const daysInMonth = new Date(year, month, 0).getDate();
  if (day < 1 || day > daysInMonth)
    return `Day must be between 01 and ${daysInMonth} for month ${month}`;
  if (hours < 0 || hours > 23) return "Hour must be between 00 and 23";
  if (minutes < 0 || minutes > 59) return "Minutes must be between 00 and 59";
  const date = new Date(dateTimeString);
  if (isNaN(date.getTime())) return "Invalid date/time";
  return "";
}

/** True when the value parses to a real date. */
export function isValidISODate(dateStr: string): boolean {
  if (!dateStr || typeof dateStr !== "string") return false;
  const date = new Date(dateStr);
  return !isNaN(date.getTime());
}

/** Normalise a nullable timestamp to a sortable number (-Infinity when null/invalid). */
export function safeTs(iso: string | null): number {
  if (!iso) return -Infinity;
  const t = new Date(iso).getTime();
  return Number.isNaN(t) ? -Infinity : t;
}
