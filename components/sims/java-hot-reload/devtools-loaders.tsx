import { cn } from "@/lib/utils";

function Loader({ title, detail, items, tone }: { title: string; detail: string; items: string[]; tone: "kept" | "dropped" | "new" }) {
  return (
    <div
      className={cn(
        "rounded-xl border p-3",
        tone === "kept" && "border-flow-primary/40 bg-flow-primary/5",
        tone === "dropped" && "border-dashed border-flow-failure/50 bg-flow-failure/5 opacity-80",
        tone === "new" && "border-flow-success/50 bg-flow-success/5",
      )}
    >
      <p className="text-sm font-medium">{title}</p>
      <p className="text-xs text-muted-foreground">{detail}</p>
      <ul className="mt-2 flex flex-wrap gap-1.5">
        {items.map((item) => (
          <li key={item} className={cn("rounded-md border bg-card px-1.5 py-0.5 font-mono text-[11px]", tone === "dropped" && "line-through")}>
            {item}
          </li>
        ))}
      </ul>
    </div>
  );
}

const YOURS = ["HitCounter", "CartController", "AppConfig"];

/** DevTools' two classloaders: the base one survives a restart, the restart one is replaced. */
export function DevtoolsLoaders() {
  return (
    <figure className="space-y-3" aria-label="Spring Boot DevTools' base and restart classloaders">
      <Loader
        title="Base classloader: kept for the life of the JVM"
        detail="Classes that don’t change: your dependencies’ jars"
        items={["spring-core", "spring-webmvc", "tomcat-embed", "jackson", "…"]}
        tone="kept"
      />
      <div className="grid gap-3 sm:grid-cols-2">
        <Loader title="Restart classloader #1: thrown away" detail="Your project’s classes, as they were" items={YOURS} tone="dropped" />
        <Loader title="Restart classloader #2: new" detail="Your classes, loaded fresh from the build output" items={YOURS} tone="new" />
      </div>
      <figcaption className="text-xs text-muted-foreground text-pretty">
        On a restart DevTools closes the application context, drops restart classloader #1 with every object it made, creates #2
        and runs <code>main</code> again on a new thread named <code>restartedMain</code>. The JVM and the classes the base loader
        already loaded carry on, which is why a restart beats a cold start.
      </figcaption>
    </figure>
  );
}
