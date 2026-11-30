import { X } from "lucide-react";

export type Pitfall = { mistake: string; consequence: string };

/** "Common mistakes": each mistake with what goes wrong when you make it. */
export function PitfallList({ items }: { items: Pitfall[] }) {
  return (
    <ul className="divide-y rounded-xl border">
      {items.map((item) => (
        <li key={item.mistake} className="flex gap-3 p-4">
          <X aria-hidden className="mt-1 size-4 shrink-0 text-flow-failure" />
          <div>
            <p className="font-medium">{item.mistake}</p>
            <p className="text-sm leading-6 text-muted-foreground">{item.consequence}</p>
          </div>
        </li>
      ))}
    </ul>
  );
}
