import type { DrinkType } from "../../lib/types";
import { contentsLabel, DRINKS, drinkStyle } from "../../look/drinks";
import { IceIcon } from "../ui/Icons";

interface Props {
  value: DrinkType;
  onChange: (d: DrinkType) => void;
  /** Leave out where ice makes no sense. */
  ice?: boolean;
  onIce?: (on: boolean) => void;
  label: string;
}

/** What's in the bottle (or what the next drink is): one swatch per drink, and ice. */
export function DrinkPicker({ value, onChange, ice, onIce, label }: Props) {
  return (
    <div className="flex min-w-0 items-center gap-1.5">
      <div className="flex gap-1" role="radiogroup" aria-label={label}>
        {DRINKS.map((d) => (
          <button
            key={d.id}
            type="button"
            role="radio"
            className="drink-swatch"
            aria-checked={d.id === value}
            aria-label={d.label}
            title={d.label}
            onClick={() => d.id !== value && onChange(d.id)}
          >
            <span style={{ background: `linear-gradient(180deg, ${d.top}, ${d.bottom})` }} />
          </button>
        ))}
      </div>
      {onIce && (
        <button
          type="button"
          className="icon-btn h-6! w-6! shrink-0"
          aria-pressed={!!ice}
          aria-label="Ice"
          title={ice ? "Take the ice out" : "Add ice"}
          onClick={() => onIce(!ice)}
          style={ice ? { background: "color-mix(in srgb, var(--aqua) 20%, transparent)", color: "var(--aqua)" } : undefined}
        >
          <IceIcon size={14} />
        </button>
      )}
      <span className="text-fg-2 min-w-0 truncate text-[11.5px]" title={contentsLabel(value, !!onIce && !!ice)}>
        {drinkStyle(value).label}
      </span>
    </div>
  );
}
