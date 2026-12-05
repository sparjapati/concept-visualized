import { SimFrame } from "@/components/viz/sim-frame";
import { ADVICE_MODES, resolveException, type AdviceMode, type ExceptionName } from "@/lib/sim/spring-request";
import { cn } from "@/lib/utils";
import { ADVICE_LABELS } from "./request-sim";

const EXCEPTIONS: ExceptionName[] = [
  "EntityNotFoundException",
  "MethodArgumentNotValidException",
  "DataIntegrityViolationException",
  "HttpMessageNotReadableException",
  "NoResourceFoundException",
  "ResponseStatusException",
  "IllegalStateException",
];

function cell(exception: ExceptionName, advice: AdviceMode) {
  const r = resolveException(exception, advice);
  switch (r.kind) {
    case "advice":
      return { status: String(r.status), who: r.handler.includes("(Exception)") ? "catch-all advice" : "advice handler", tone: "bg-flow-side/10" };
    case "status-exception":
    case "default":
      return { status: String(r.status), who: r.kind === "default" ? "Default resolver" : "ResponseStatus resolver", tone: "bg-flow-primary/10" };
    case "unresolved":
      return { status: "500", who: "nobody: /error page", tone: "bg-flow-failure/10" };
  }
}

/** The exception resolver chain as a grid: which resolver answers each exception under each advice setup. */
export function ResolverGrid() {
  return (
    <SimFrame label="Who answers this exception?" footnote="Orange: your @ExceptionHandler. Blue: one of Spring's built-in resolvers (the body then comes from /error). Red: unresolved, so the container's /error page answers 500. Note the catch-all column.">
      <div className="mt-3 overflow-x-auto">
        <table className="w-full min-w-[34rem] text-xs">
          <caption className="sr-only">Status and resolver for each exception under each @ControllerAdvice setup</caption>
          <thead>
            <tr className="text-left text-muted-foreground">
              <th scope="col" className="py-1 pr-2 font-normal">
                Exception thrown
              </th>
              {ADVICE_MODES.map((a) => (
                <th key={a} scope="col" className="px-2 py-1 font-normal">
                  {ADVICE_LABELS[a]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {EXCEPTIONS.map((e) => (
              <tr key={e} className="border-t">
                <th scope="row" className="py-1.5 pr-2 text-left font-mono text-[11px] font-normal">
                  {e}
                </th>
                {ADVICE_MODES.map((a) => {
                  const c = cell(e, a);
                  return (
                    <td key={a} className={cn("px-2 py-1.5", c.tone)}>
                      <span className="font-mono font-medium">{c.status}</span> <span className="text-muted-foreground">{c.who}</span>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SimFrame>
  );
}
