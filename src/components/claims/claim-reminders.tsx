import { format } from "date-fns";
import type { ClaimReminder } from "@/lib/claims/reminders";
import { firmToday, googleCalendarUrl } from "@/lib/claims/reminders";
import { Button } from "@/components/ui/button";

function formatDay(iso: string) {
  const [year, month, day] = iso.split("-").map(Number);
  return format(new Date(year, month - 1, day), "MMM d, yyyy");
}

function ReminderRow({
  reminder,
  today,
}: {
  reminder: ClaimReminder;
  today: string;
}) {
  const href = googleCalendarUrl(reminder);
  const overdue = Boolean(reminder.dueDate && reminder.dueDate < today);
  return (
    <li className="flex flex-col gap-3 border-t border-brand-white/10 py-3 first:border-t-0 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className="text-sm text-brand-white">
          {reminder.dueDate ? (
            <span className={overdue ? "text-denied-soft" : "text-brand-gold"}>
              {formatDay(reminder.dueDate)}
              {overdue ? " · Past due" : ""}
            </span>
          ) : (
            <span className="text-brand-slate">No date</span>
          )}
          <span className="text-brand-white"> · {reminder.title}</span>
        </p>
        <p className="mt-1 text-sm text-brand-white/70">{reminder.detail}</p>
      </div>
      {href ? (
        <Button asChild size="sm" variant="outline" className="shrink-0">
          <a href={href} target="_blank" rel="noreferrer">
            Add to calendar
          </a>
        </Button>
      ) : null}
    </li>
  );
}

export function ClaimReminders({
  reminders,
  now,
}: {
  reminders: ClaimReminder[];
  now: string;
}) {
  const today = firmToday(new Date(now));
  const due = reminders.filter((row) => row.tone === "due");
  const statutory = reminders.filter((row) => row.tone === "statutory");
  const recommended = reminders.filter((row) => row.tone === "recommended");

  return (
    <section className="rounded-2xl border border-brand-gold/15 px-4 py-4 sm:px-5">
      {statutory.length ? (
        <div>
          <p className="eyebrow">Statutory deadlines</p>
          <p className="mt-2 text-sm text-brand-white/70">
            Published Florida periods. An emergency order, mediation, or a late reply to the insurer can move the response date.
          </p>
          <ul className="mt-2">
            {statutory.map((reminder) => (
              <ReminderRow key={reminder.key} reminder={reminder} today={today} />
            ))}
          </ul>
        </div>
      ) : null}

      <p className={statutory.length ? "eyebrow mt-5" : "eyebrow"}>What&apos;s due</p>
      {due.length ? (
        <ul className="mt-3">
          {due.map((reminder) => (
            <ReminderRow key={reminder.key} reminder={reminder} today={today} />
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-sm text-brand-white/70">Nothing dated is due on this file.</p>
      )}

      {recommended.length ? (
        <div className="mt-5">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-brand-slate">
            Recommended follow-ups
          </p>
          <ul className="mt-2">
            {recommended.map((reminder) => (
              <ReminderRow key={reminder.key} reminder={reminder} today={today} />
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  );
}
