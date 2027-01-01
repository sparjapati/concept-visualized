export const paths = [
  { title: "Protect a busy API", prerequisite: "Basic HTTP", stages: [
    { goal: "Reduce database reads", steps: ["database-indexing", "bloom-filters", "caching-fundamentals"] },
    { goal: "Survive traffic spikes", steps: ["thundering-herd", "rate-limiters", "circuit-breaker"] },
  ] },
  { title: "Write concurrent Java", prerequisite: "Java classes and methods", stages: [
    { goal: "Trace shared state", steps: ["java-memory-management", "java-threads", "java-concurrency"] },
    { goal: "Coordinate threads safely", steps: ["java-synchronized", "java-locks", "java-deadlock"] },
  ] },
  { title: "Trace a Spring request", prerequisite: "Java and HTTP basics", stages: [
    { goal: "Follow a web request", steps: ["spring-request-lifecycle", "exception-handlers", "tomcat-threading"] },
    { goal: "Reach the database", steps: ["jpa-hibernate-stack", "derived-query-methods", "sql-injection"] },
  ] },
];

export const challenges = {
  "caching-fundamentals": "Cut database reads",
  "bloom-filters": "Reduce false positives",
  "rate-limiters": "Tame a burst",
};

export function pathProgress(path: typeof paths[number], done: ReadonlySet<string>) {
  const steps = path.stages.flatMap(stage => stage.steps);
  return { steps, count: steps.filter(s => done.has(s)).length, next: steps.find(s => !done.has(s)) };
}
