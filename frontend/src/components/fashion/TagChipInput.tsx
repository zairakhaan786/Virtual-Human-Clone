import { useState, type KeyboardEvent } from "react";
import { Plus, X } from "lucide-react";

interface TagChipInputProps {
  label: string;
  values: string[];
  onChange: (next: string[]) => void;
  placeholder?: string;
}

/** Free-form tag input that renders values as removable chips */
export function TagChipInput({ label, values, onChange, placeholder }: TagChipInputProps) {
  const [draft, setDraft] = useState("");

  const commit = (raw: string) => {
    const v = raw.trim().replace(/,+$/, "");
    if (!v) return;
    if (!values.some((existing) => existing.toLowerCase() === v.toLowerCase())) {
      onChange([...values, v]);
    }
    setDraft("");
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "Enter" || e.key === ",") {
      e.preventDefault();
      commit(draft);
    } else if (e.key === "Backspace" && !draft && values.length > 0) {
      onChange(values.slice(0, -1));
    }
  };

  return (
    <div>
      <label className="block text-xs font-medium uppercase tracking-wider text-slate-500 mb-1.5">
        {label}
      </label>
      <div className="input-field flex flex-wrap items-center gap-1.5 min-h-[42px] py-2 cursor-text">
        {values.map((v) => (
          <span
            key={v}
            className="chip border-neon-violet/40 bg-neon-violet/10 text-slate-200"
          >
            {v}
            <button
              type="button"
              onClick={() => onChange(values.filter((x) => x !== v))}
              className="text-slate-400 hover:text-red-400 transition-colors"
              aria-label={`Remove ${v}`}
            >
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={onKeyDown}
          onBlur={() => commit(draft)}
          placeholder={values.length === 0 ? placeholder : "Add more..."}
          className="flex-1 min-w-[120px] bg-transparent outline-none text-sm text-slate-100 placeholder:text-slate-500"
        />
        {draft.trim() && (
          <button
            type="button"
            onClick={() => commit(draft)}
            className="text-neon-cyan hover:text-white transition-colors"
            aria-label="Add tag"
          >
            <Plus className="w-4 h-4" />
          </button>
        )}
      </div>
    </div>
  );
}
