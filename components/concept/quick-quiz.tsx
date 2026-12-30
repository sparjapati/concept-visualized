"use client";

import { useRef, useState } from "react";
import { Check, RotateCcw, X } from "lucide-react";
import type { Quiz } from "@/lib/quizzes";
import { cn } from "@/lib/utils";

export function QuickQuiz({ pairs }: { pairs: Quiz }) {
  const [answers, setAnswers] = useState<number[]>([]);
  const [question, setQuestion] = useState(0);
  const [attempt, setAttempt] = useState(0);
  const heading = useRef<HTMLHeadingElement>(null);
  const finished = question === pairs.length;
  const selected = answers[question];
  const score = answers.filter((answer, i) => i === answer).length;
  // Stable on hydration. Vary the position of each answer between attempts.
  const offset = finished ? 0 : (pairs[question][1].length + attempt) % pairs.length;
  const order = pairs.map((_, i) => (i + offset) % pairs.length);
  function advance() {
    if (finished) {
      setAttempt(attempt + 1);
      setAnswers([]);
      setQuestion(0);
    } else setQuestion(question + 1);
    heading.current?.focus();
    heading.current?.scrollIntoView({ block: "start" });
  }

  return (
    <section id="quick-quiz" data-toc aria-labelledby="quiz-title" className="max-w-3xl scroll-mt-20 space-y-4 rounded-2xl border bg-card p-4 sm:p-6">
      <h2 id="quiz-title" ref={heading} tabIndex={-1} className="scroll-mt-24 text-2xl font-semibold tracking-tight outline-none">Quick quiz</h2>
      <div aria-live="polite">
        {finished ? (
          <>
            <p className="text-lg font-semibold">{score} of {pairs.length} correct</p>
            <ul className="mt-4 divide-y">
              {pairs.map(([answer, prompt], i) => (
                <li key={prompt} className="py-3">
                  <p>{prompt}</p>
                  {answers[i] !== i && <p className="text-sm text-muted-foreground">You chose {pairs[answers[i]][0]}</p>}
                  <p className="font-medium">Answer · {answer}</p>
                </li>
              ))}
            </ul>
          </>
        ) : (
          <>
            <p className="text-sm text-muted-foreground">Question {question + 1} of {pairs.length}</p>
            <p className="mt-1 text-lg font-medium" id="quiz-prompt">{pairs[question][1]}</p>
          </>
        )}
      </div>
      {!finished && (
        <div key={question} className="grid gap-2" role="group" aria-labelledby="quiz-prompt">
          {order.map(i => (
            <button key={i} type="button" aria-disabled={selected !== undefined}
              onClick={() => { if (selected === undefined) setAnswers([...answers, i]); }}
              className={cn("flex min-h-12 items-center justify-between gap-2 rounded-lg border px-3 py-2 text-left [overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:ring-ring",
                selected === undefined && "hover:bg-muted",
                selected !== undefined && i === question && "border-flow-success bg-flow-success/10",
                selected === i && i !== question && "border-flow-failure bg-flow-failure/10")}>
              {pairs[i][0]}
              {selected !== undefined && i === question && <Check aria-hidden className="size-5 shrink-0" />}
              {selected === i && i !== question && <X aria-hidden className="size-5 shrink-0" />}
            </button>
          ))}
        </div>
      )}
      <div role="status">
        {selected !== undefined && (selected === question ? "Correct!" : `The correct answer is ${pairs[question][0]}.`)}
      </div>
      {(finished || selected !== undefined) && (
        <button type="button" onClick={advance} className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg bg-foreground px-4 text-sm font-medium text-background sm:w-auto">
          {finished ? <><RotateCcw aria-hidden className="size-4" />Try again</> : question + 1 === pairs.length ? "See results" : "Next question"}
        </button>
      )}
    </section>
  );
}
