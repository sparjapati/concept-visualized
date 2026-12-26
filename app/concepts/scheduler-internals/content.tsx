/** Text and data for the scheduler internals page, kept apart from its layout in page.tsx. */
import type { AnalogyItem } from "@/components/concept/analogy";
import type { DecisionRow } from "@/components/concept/decision-table";
import type { Pitfall } from "@/components/concept/pitfall-list";

export const ALARM_ANALOGY: AnalogyItem[] = [
  { analogy: "watching the clock every second, waiting for 7:00", stands_for: "polling: waking just to find it isn’t time yet" },
  { analogy: "instead you set an alarm for exactly 7:00", stands_for: "the task’s absolute next fire time" },
  { analogy: "and go to sleep", stands_for: "the thread blocks, using no CPU" },
  { analogy: "the alarm rings once, at that instant", stands_for: "a timed wait the OS ends at the deadline" },
  { analogy: "with several alarms, only the soonest decides when you wake", stands_for: "the root of a min-heap" },
  { analogy: "someone setting an earlier alarm shakes you awake to re-arm", stands_for: "a new, earlier task interrupts the wait" },
];

export const WHEEL_ANALOGY: AnalogyItem[] = [
  { analogy: "a parking-meter dial divided into slots, with a pointer on the current one", stands_for: "a circular array of buckets, one per tick, and “now”" },
  { analogy: "a car paying for 5 slots gets its ticket dropped in the slot 5 ahead", stands_for: "insert: bucket = (now + delay ÷ tick) mod size, no comparisons" },
  { analogy: "the attendant moves one slot per tick and looks only at that slot", stands_for: "the wheel thread expires one bucket per tick" },
  { analogy: "a car paying for more than one turn gets a note “ignore me for 2 more turns”", stands_for: "a rounds counter, decremented each lap" },
  { analogy: "a car paying at 4:59 is checked when the next slot comes round", stands_for: "precision is one tick" },
];

export const LOOP_CODE = `minHeap = []   # tasks ordered by nextFireTime

function schedule(task, delay):
    minHeap.insert(task, now() + delay)
    wakeSchedulerThreadIfThisIsSoonerThanCurrentSleep()

function schedulerLoop():
    while true:
        if minHeap.isEmpty():
            sleepUntilWoken()                  # blocks indefinitely, no task pending
        else:
            next = minHeap.peekEarliest()
            delay = next.fireTime - now()
            if delay <= 0:
                run(minHeap.popEarliest().task)
            else:
                sleepFor(delay)                # exactly \`delay\`, or earlier if a sooner task arrives`;

export const SCHEDULED_CODE = `@Scheduled(cron = "0 30 2 * * *", zone = "UTC")   // pin the zone when the exact hour matters
fun nightlyBilling() {
    // Runs on EVERY instance of this service unless something makes it run once:
    // a database lock (ShedLock), or leader election.
    billing.runNightly()
}`;

export const HEAP = "Min-heap";
export const WHEEL = "Timer wheel";
export const TICK = "Fixed tick";
export const DECIDE_OPTIONS = [HEAP, WHEEL, TICK];

export const DECIDE_ROWS: DecisionRow[] = [
  {
    question: "How many timers are pending at once?",
    answers: { [HEAP]: "Hundreds to thousands", [WHEEL]: "Hundreds of thousands to millions", [TICK]: "Few, and simplicity matters most" },
    examples: {
      [HEAP]: "An app’s dozen @Scheduled jobs plus some retry delays",
      [WHEEL]: "An idle timeout on each of 500,000 open connections",
      [TICK]: "A cron daemon checking its table once a minute",
    },
  },
  {
    question: "How precise must each timer be?",
    answers: { [HEAP]: "Exact: fire at the deadline", [WHEEL]: "Within a tick is fine", [TICK]: "Within the tick is fine" },
    examples: {
      [HEAP]: "A rate limiter refilling at a precise instant",
      [WHEEL]: "Closing connections idle for “about 30 s”",
      [TICK]: "A once-a-minute housekeeping job",
    },
  },
  {
    question: "Are most timers cancelled before they fire?",
    answers: { [HEAP]: "No: most fire", [WHEEL]: "Yes: O(1) cancel matters", [TICK]: "Doesn’t matter: each tick rescans everything" },
    examples: {
      [HEAP]: "Scheduled reports that always run",
      [WHEEL]: "Request timeouts cancelled when the response arrives",
      [TICK]: "A game loop that re-checks every pending effect each frame",
    },
  },
  {
    question: "Can a thread afford to wake regularly when idle?",
    answers: { [HEAP]: "No: sleep until the next deadline", [WHEEL]: "Yes: one cheap wake per tick", [TICK]: "Yes: it’s the design" },
    examples: {
      [HEAP]: "A laptop process that should stay idle for the battery",
      [WHEEL]: "A busy network server that’s awake anyway",
      [TICK]: "A game or simulation loop that runs every frame regardless",
    },
  },
];

export const TAKEAWAYS = [
  <>
    <strong>A good scheduler sleeps until the next deadline:</strong> a min-heap of fire times, a timed wait on the soonest, and an
    early wake-up when an earlier task arrives.
  </>,
  <>
    <strong>Deadlines run on a monotonic clock;</strong> wall-clock time is only for schedules expressed in it, like cron.
  </>,
  <>
    <strong>A timer wheel trades one tick of precision for O(1) insert, cancel and expire,</strong> which wins with millions of
    mostly-cancelled timeouts.
  </>,
  <>
    <strong>Underneath, a tickless kernel</strong> arms the hardware timer for the single earliest deadline in the whole system.
  </>,
  <>
    <strong>@Scheduled computes the next fire time once per run,</strong> follows the wall clock (mind daylight saving), and runs on
    every instance unless you add a lock or leader election.
  </>,
];

export const PITFALLS: Pitfall[] = [
  {
    mistake: "Leaving Spring Boot’s scheduler pool at its default size",
    consequence:
      "Boot’s auto-configured scheduler has one thread (spring.task.scheduling.pool.size=1, unless virtual threads are enabled), so one slow @Scheduled job delays every other job behind it. Raise the pool size, or hand long work to its own executor.",
  },
  {
    mistake: "Letting an exception escape a ScheduledExecutorService task",
    consequence:
      "Its Javadoc is explicit: if any run of a periodic task throws, later runs are suppressed. The job stops for good with nothing in the logs. Catch and log inside the task. (Spring’s @Scheduled logs the error and keeps the schedule.)",
  },
  {
    mistake: "Using fixedRate for a job whose duration varies",
    consequence:
      "fixedRate measures from each start, so when a run overruns its period the next starts as soon as it finishes: runs go back to back and the job never rests. fixedDelay waits a full delay after each finish, which is what most cleanup and polling jobs want.",
  },
  {
    mistake: "Still using java.util.Timer",
    consequence:
      "A Timer runs every task on one thread, and an exception from any task kills that thread and cancels the Timer, so all its other tasks stop and new schedule() calls throw. Use a ScheduledThreadPoolExecutor.",
  },
  {
    mistake: "Setting ShedLock’s lockAtMostFor close to the job’s run time",
    consequence:
      "The lock is released after lockAtMostFor even if the job is still running, so a slow run lets a second instance start the same job. ShedLock’s docs say to set it much longer than normal execution; it is only a safety net for a node that died.",
  },
];
