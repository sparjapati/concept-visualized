"use client";

import { useState } from "react";
import { learningBackup, refreshLearning } from "@/components/learning";
import { mergeBackup, parseBackup, type Backup } from "@/lib/backup";

const button = "min-h-11 rounded-lg border px-4 text-sm font-medium hover:bg-muted";

export function BackupControls() {
  const [pending, setPending] = useState<Backup | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  function download() {
    try {
      const json = JSON.stringify(learningBackup(), null, 2);
      parseBackup(json);
      const link = document.createElement("a");
      link.href = URL.createObjectURL(new Blob([json], { type: "application/json" }));
      link.download = "concepts-progress-" + new Date().toISOString().slice(0,10) + ".json";
      link.click();
      setTimeout(() => URL.revokeObjectURL(link.href), 30000);
      setMessage("Download requested. Keep the file private because it contains your notes.");
    } catch {
      setMessage("Could not create a backup. Check browser storage.");
    }
  }
  function restore(data: Backup) {
    try {
      const conflicts = mergeBackup(localStorage, data);
      refreshLearning();
      setMessage("Progress merged. " + (conflicts ? `Kept local notes for ${conflicts} conflicting entries.` : "All notes are up to date."));
      setPending(null);
    } catch {
      setMessage("Could not merge the backup. Check available browser storage.");
    }
  }
  return <details className="rounded-xl border px-4 text-sm">
    <summary className="cursor-pointer py-3 font-medium">Export or import progress</summary>
    <div className="space-y-3 border-t py-4">
      <p>Transfer your completions, bookmarks, solved challenges, last lesson and private notes in a JSON file. Imports keep existing notes and your current last lesson.</p>
      <div className="flex flex-wrap items-center gap-3">
        <button className={button} onClick={download}>Export JSON</button>
        <label className="grid min-w-0 gap-1">Import JSON
          <input type="file" accept=".json,application/json" disabled={busy} className="max-w-full file:mr-2 file:min-h-11 file:rounded-lg file:border file:px-3"
            onChange={async e => {
              const file = e.target.files?.[0];
              if (!file) return;
              e.target.value = "";
              setPending(null);
              setBusy(true);
              setMessage("Checking backup…");
              try {
                const data = parseBackup(await file.text());
                setPending(data);
                setMessage(`File contains ${data.completed.length} completions, ${data.bookmarks.length} bookmarks, ${data.solved.length} solved challenges and ${Object.keys(data.notes).length} notes.`);
              } catch {
                setMessage("Invalid or incompatible backup. No changes made.");
              } finally { setBusy(false); }
            }} />
        </label>
      </div>
      <p role="status">{message}</p>
      {pending && <div className="flex gap-3">
        <button className={button} onClick={() => restore(pending)}>Merge progress</button>
        <button className={button} onClick={() => { setPending(null); setMessage(""); }}>Cancel</button>
      </div>}
    </div>
  </details>;
}
