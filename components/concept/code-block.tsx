/** A short, illustrative code listing; scrolls horizontally rather than wrapping. */
export function CodeBlock({ code, language, caption }: { code: string; language: string; caption?: string }) {
  return (
    <figure className="overflow-hidden rounded-xl border bg-muted/40">
      <div className="flex items-center justify-between border-b px-4 py-2 font-mono text-xs text-muted-foreground">
        <span>{caption}</span>
        <span className="uppercase tracking-wider">{language}</span>
      </div>
      <pre className="overflow-x-auto p-4 text-[0.8rem] leading-6">
        <code className="font-mono">{code.trim()}</code>
      </pre>
    </figure>
  );
}
