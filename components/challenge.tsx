"use client";

import { useState } from "react";
import Link from "@/components/navigation-link";
import { solved } from "@/lib/completed-concepts";
import { useSolved } from "@/hooks/use-completed-concepts";
import type { challengeFor } from "@/lib/challenge";

export function Challenge({ slug, lab }: { slug: string; lab: NonNullable<ReturnType<typeof challengeFor>> }) {
  const won = useSolved().has(slug);
  const [choices, setChoices] = useState([0,0]);
  const [attempt, setAttempt] = useState<typeof lab.results[number][number] | null>(null);
  return <section id="challenge" data-toc className="scroll-mt-20 space-y-4 rounded-2xl border bg-flow-primary/5 p-5">
    <p className="font-mono text-xs uppercase tracking-widest text-flow-primary">Simulation challenge {won && "· Solved ✓"}</p>
    <h2 className="text-xl font-semibold">{lab.title}</h2>
    <p>{lab.goal}</p>
    <div className="flex flex-wrap items-end gap-4">
      {[lab.first,lab.second].map(([label, options], i) =>
        <label key={label} className="grid gap-1 text-sm">{label}
          <select className="min-h-11 rounded-lg border bg-background px-3" value={choices[i]} onChange={e => {
            setChoices(choices.map((v,j) => i === j ? Number(e.target.value) : v));
            setAttempt(null);
          }}>{options.map((option,j) => <option key={option} value={j}>{option}</option>)}</select>
        </label>)}
      <button className="min-h-11 rounded-lg bg-foreground px-4 text-sm font-medium text-background" onClick={() => {
        const outcome = lab.results[choices[0]][choices[1]];
        setAttempt(outcome);
        if (outcome.pass) solved.add(slug);
      }}>Run challenge</button>
    </div>
    <p role="status" className="text-sm">{attempt && <><strong>{attempt.result}. </strong>{attempt.pass ? "Solved! " + lab.explanation : "Adjust the settings and try again."}</>}</p>
    <details className="text-sm"><summary className="cursor-pointer py-2">Show hint</summary>{lab.hint}</details>
    {won && <Link href="/roadmap/#paths" className="text-sm underline">More challenges</Link>}
  </section>;
}
