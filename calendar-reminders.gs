/**
 * Premed log: calendar reminders
 * ------------------------------------------------------------
 * Runs inside YOUR Google account (script.google.com). Every hour it looks at
 * the next few days of your calendar. When an event matches one of your
 * activities, it puts a tiny "Log: ..." event on a separate "Log reminders"
 * calendar that starts the moment your event ends, with a notification.
 * Tap the link in that notification and your log opens with the activity,
 * date, description and hours already filled in. Check it, then Save.
 *
 * Nothing is sent anywhere else: the script only reads your calendar and
 * writes to the reminder calendar it creates. The link carries the details
 * after a "#", which browsers never send to the website's server.
 *
 * Setup: paste this into a new Apps Script project, edit RULES below,
 * pick "setup" in the function menu and press Run (allow calendar access).
 * To stop: run "stop", or delete the project.
 */

const SITE = 'https://norahtron.github.io/premed-log/';

// One rule per activity. An event matches when its title contains any of the
// words in `match` (capital letters don't matter). `activity` must be the name
// you use in the log. `cat` is optional: leave it out and the log uses the
// category from your last entry for that activity.
// Categories: clinical, volunteering, research, shadowing, teaching, hobbies, leadership
const RULES = [
  /*RULES*/
  // { activity: 'Hillcrest', cat: 'clinical', match: ['hillcrest', 'cna shift'] },
];

// Any event with this anywhere in its title or description gets a reminder too,
// even if no rule matches. Handy for one-offs ("Shadow Dr. Lee #log").
const TAG = '#log';

// Which calendars to watch, by name. Empty means just your main calendar.
const CALENDARS = [];

// How you want to be reminded: 'popup' (phone/computer notification from
// Google Calendar), 'email', or 'both'.
const NOTIFY = 'popup';

const REMINDER_CALENDAR = 'Log reminders';
const LOOKAHEAD_DAYS = 3;

/* ---------------- you shouldn't need to edit below here ---------------- */

function setup() {
  reminderCalendar_();
  stop();
  ScriptApp.newTrigger('sync').timeBased().everyHours(1).create();
  sync();
  Logger.log('All set. Reminders will appear on the "' + REMINDER_CALENDAR + '" calendar.');
}

function stop() {
  ScriptApp.getProjectTriggers()
    .filter(t => t.getHandlerFunction() === 'sync')
    .forEach(t => ScriptApp.deleteTrigger(t));
}

function sync() {
  const now = new Date();
  const until = new Date(now.getTime() + LOOKAHEAD_DAYS * 864e5);
  const rem = reminderCalendar_();
  const tz = Session.getScriptTimeZone();

  // What reminders should exist right now
  const want = {};
  for (const cal of sourceCalendars_()) {
    for (const ev of cal.getEvents(new Date(now.getTime() - 864e5), until)) {
      if (ev.isAllDayEvent()) continue;
      const end = ev.getEndTime();
      if (end <= now) continue;
      try { if (ev.getMyStatus() === CalendarApp.GuestStatus.NO) continue; } catch (e) {}
      const hit = match_(ev);
      if (!hit) continue;
      const start = ev.getStartTime();
      const key = ev.getId() + '|' + start.getTime() + '|' + end.getTime();
      const hours = Math.round((end - start) / 36e5 * 4) / 4;
      const title = ev.getTitle().replace(TAG, '').trim();
      const p = { date: Utilities.formatDate(start, tz, 'yyyy-MM-dd'), hours: String(hours), desc: title };
      if (hit.activity) p.tag = hit.activity;
      if (hit.cat) p.cat = hit.cat;
      const link = SITE + '#log?' + Object.keys(p).map(k => k + '=' + encodeURIComponent(p[k])).join('&');
      want[key] = { end, name: hit.activity || title, hours, link };
    }
  }

  // What reminders already exist
  const have = {};
  for (const r of rem.getEvents(new Date(now.getTime() - 864e5), new Date(until.getTime() + 864e5))) {
    const m = /plog:(\S+)/.exec(r.getDescription() || '');
    if (!m) continue;
    if (want[m[1]] && !have[m[1]]) have[m[1]] = r;
    else if (r.getStartTime() > now) r.deleteEvent();   // event moved, renamed or cancelled
  }

  for (const key of Object.keys(want)) {
    if (have[key]) continue;
    const w = want[key];
    const r = rem.createEvent('Log: ' + w.name + ' (' + w.hours + ' h)', w.end, new Date(w.end.getTime() + 15 * 6e4), {
      description: 'Tap to log it:\n' + w.link + '\n\nplog:' + key,
    });
    r.removeAllReminders();
    if (NOTIFY === 'popup' || NOTIFY === 'both') r.addPopupReminder(0);
    if (NOTIFY === 'email' || NOTIFY === 'both') r.addEmailReminder(0);
  }
}

function match_(ev) {
  const title = (ev.getTitle() || '').toLowerCase();
  for (const r of RULES) {
    if ((r.match || [r.activity]).some(w => w && title.indexOf(String(w).toLowerCase()) >= 0)) return r;
  }
  const text = title + ' ' + (ev.getDescription() || '').toLowerCase();
  if (TAG && text.indexOf(TAG.toLowerCase()) >= 0) return {};
  return null;
}

function sourceCalendars_() {
  if (!CALENDARS.length) return [CalendarApp.getDefaultCalendar()];
  const out = [];
  for (const n of CALENDARS) out.push(...CalendarApp.getCalendarsByName(n));
  return out;
}

function reminderCalendar_() {
  const found = CalendarApp.getOwnedCalendarsByName(REMINDER_CALENDAR);
  if (found.length) return found[0];
  return CalendarApp.createCalendar(REMINDER_CALENDAR, { color: CalendarApp.Color.PINK });
}
