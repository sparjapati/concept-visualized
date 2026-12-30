import { ROADMAP, isPublishedStep } from "@/lib/roadmap";
import { PUBLISHED } from "@/lib/concepts";
import { Dashboard } from "./dashboard";

export const metadata = { title: "My progress", robots: { index: false } };

export default function ProgressPage() {
  const order = ROADMAP.flatMap(stage => stage.steps.filter(isPublishedStep))
    .map(step => step.slug).filter(slug => PUBLISHED.has(slug));
  return <Dashboard order={order} />;
}
