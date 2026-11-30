import Link from "next/link";
import { Card, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { CONCEPTS, PUBLISHED, type ConceptArea } from "@/lib/concepts";

export default function Home() {
  const published = CONCEPTS.filter((c) => PUBLISHED.has(c.slug));
  const areas = [...new Set(published.map((c) => c.area))] as ConceptArea[];

  return (
    <div className="space-y-10">
      <section className="space-y-3">
        <h1 className="text-3xl font-semibold tracking-tight">System Design Visualized</h1>
        <p className="max-w-2xl text-muted-foreground">
          Core system-design concepts you can poke at: change the inputs, break things, and watch
          what happens.
        </p>
      </section>
      {areas.length === 0 ? (
        <p className="text-muted-foreground">No concepts published yet, check back soon.</p>
      ) : (
        areas.map((area) => (
          <section key={area} className="space-y-4">
            <h2 className="text-xl font-semibold">{area}</h2>
            <div className="grid gap-4 sm:grid-cols-2">
              {published
                .filter((c) => c.area === area)
                .map((c) => (
                  <Link key={c.slug} href={`/concepts/${c.slug}/`} className="rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 outline-none">
                    <Card className="h-full transition-colors hover:bg-muted">
                      <CardHeader>
                        <CardTitle>{c.title}</CardTitle>
                        <CardDescription>{c.tagline}</CardDescription>
                      </CardHeader>
                    </Card>
                  </Link>
                ))}
            </div>
          </section>
        ))
      )}
    </div>
  );
}
