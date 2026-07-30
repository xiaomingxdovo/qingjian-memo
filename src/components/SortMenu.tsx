import { Check, ChevronDown, SlidersHorizontal } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent
} from "react";
import { SORT_OPTIONS } from "../lib/notes";
import type { SortMode } from "../types";

interface SortMenuProps {
  value: SortMode;
  onChange: (value: SortMode) => void;
}

export function SortMenu({ value, onChange }: SortMenuProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(
      0,
      SORT_OPTIONS.findIndex((option) => option.value === value)
    )
  );
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();
  const selected = SORT_OPTIONS.find((option) => option.value === value)!;

  useEffect(() => {
    if (!open) return;
    const selectedIndex = Math.max(
      0,
      SORT_OPTIONS.findIndex((option) => option.value === value)
    );
    setActiveIndex(selectedIndex);
    requestAnimationFrame(() => optionRefs.current[selectedIndex]?.focus());

    const closeOnOutsidePointer = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () =>
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [open, value]);

  const closeAndFocusTrigger = () => {
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const choose = (next: SortMode) => {
    onChange(next);
    closeAndFocusTrigger();
  };

  const handleTriggerKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
    }
  };

  const handleOptionKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    if (event.key === "Escape") {
      event.preventDefault();
      closeAndFocusTrigger();
      return;
    }
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const direction = event.key === "ArrowDown" ? 1 : -1;
    const nextIndex =
      (index + direction + SORT_OPTIONS.length) % SORT_OPTIONS.length;
    setActiveIndex(nextIndex);
    optionRefs.current[nextIndex]?.focus();
  };

  return (
    <div className="sort-menu no-drag" ref={rootRef}>
      <button
        ref={triggerRef}
        type="button"
        className="sort-trigger"
        role="combobox"
        aria-label="排序方式"
        aria-controls={listboxId}
        aria-expanded={open}
        aria-haspopup="listbox"
        onClick={() => setOpen((current) => !current)}
        onKeyDown={handleTriggerKeyDown}
      >
        <SlidersHorizontal size={16} aria-hidden="true" />
        <span>{selected.label}</span>
        <ChevronDown
          className={open ? "open" : ""}
          size={16}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          id={listboxId}
          className="sort-popover"
          role="listbox"
          aria-label="选择排序方式"
        >
          {SORT_OPTIONS.map((option, index) => {
            const active = option.value === value;
            return (
              <button
                key={option.value}
                ref={(element) => {
                  optionRefs.current[index] = element;
                }}
                type="button"
                className={`sort-option ${active ? "selected" : ""}`}
                role="option"
                aria-selected={active}
                tabIndex={activeIndex === index ? 0 : -1}
                onClick={() => choose(option.value)}
                onKeyDown={(event) => handleOptionKeyDown(event, index)}
              >
                <span>{option.label}</span>
                <Check size={16} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
