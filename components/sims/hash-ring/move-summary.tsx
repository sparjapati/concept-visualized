import { colourOf } from "./geometry";
import { KEY_COUNT, movesByRoute, type Assignment, type RingChange } from "./state";

/** Old → new owner routes listed under the ring; the rest are summarised as "+N more". */
const MAX_ROUTES = 3;

/** Live summary of the last change: which keys moved from which server to which. */
export function MoveSummary({ change, assignment }: { change: RingChange | null; assignment: Assignment }) {
  const routes = change ? movesByRoute(change, assignment) : [];
  return (
    <p aria-live="polite" className="mt-1 min-h-10 text-center text-sm text-muted-foreground text-pretty">
      {change ? (
        <>
          <span className="sr-only">
            {change.label}: {change.moved.length} of {KEY_COUNT} keys moved.{" "}
          </span>
          {routes.length === 0 ? (
            "No key changed owner."
          ) : (
            <span className="flex flex-wrap justify-center gap-x-4 gap-y-1">
              {routes.slice(0, MAX_ROUTES).map((r) => (
                <span key={`${r.from}-${r.to}`} className="inline-flex items-center gap-1 whitespace-nowrap">
                  <ServerName server={r.from} />→<ServerName server={r.to} />
                  <span className="tabular-nums">×{r.count}</span>
                </span>
              ))}
              {routes.length > MAX_ROUTES && (
                <span className="whitespace-nowrap">+{routes.length - MAX_ROUTES} more routes</span>
              )}
            </span>
          )}
        </>
      ) : (
        "Change the ring below and watch which keys move."
      )}
    </p>
  );
}

function ServerName({ server }: { server: string | null }) {
  return (
    <span className="inline-flex items-center gap-1 font-mono font-medium text-foreground">
      <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: colourOf(server) }} />
      {server ?? "none"}
    </span>
  );
}
