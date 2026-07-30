import { Check, ChevronDown, ListChecks, NotebookPen } from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent
} from "react";
import type { MainModule } from "../types";

interface ModuleSwitcherProps {
  value: MainModule;
  onChange: (value: MainModule) => void;
}

const MODULES: Array<{
  value: MainModule;
  label: string;
  description: string;
}> = [
  {
    value: "todos",
    label: "待办事项",
    description: "目标时间、优先级与完成状态"
  },
  {
    value: "notes",
    label: "笔记",
    description: "主题、内容、添加时间与颜色"
  }
];

export function ModuleSwitcher({ value, onChange }: ModuleSwitcherProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const listboxId = useId();
  const selected = MODULES.find((module) => module.value === value) ?? MODULES[0];

  useEffect(() => {
    if (!open) return;
    const selectedIndex = Math.max(
      0,
      MODULES.findIndex((module) => module.value === value)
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

  const choose = (next: MainModule) => {
    onChange(next);
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  const handleOptionKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
    index: number
  ) => {
    if (event.key === "Escape") {
      event.preventDefault();
      setOpen(false);
      requestAnimationFrame(() => triggerRef.current?.focus());
      return;
    }
    if (event.key === "Tab") {
      setOpen(false);
      return;
    }
    if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
    event.preventDefault();
    const direction = event.key === "ArrowDown" ? 1 : -1;
    const nextIndex = (index + direction + MODULES.length) % MODULES.length;
    setActiveIndex(nextIndex);
    optionRefs.current[nextIndex]?.focus();
  };

  return (
    <div className="module-switcher" ref={rootRef}>
      <h1>
        <button
          ref={triggerRef}
          type="button"
          aria-label={`切换功能，当前${selected.label}`}
          aria-haspopup="listbox"
          aria-expanded={open}
          aria-controls={listboxId}
          onClick={() => setOpen((current) => !current)}
          onKeyDown={(event) => {
            if (event.key === "ArrowDown" || event.key === "Enter" || event.key === " ") {
              event.preventDefault();
              setOpen(true);
            }
            if (event.key === "Escape") setOpen(false);
          }}
        >
          <span>{selected.label}</span>
          <ChevronDown className={open ? "open" : ""} size={20} />
        </button>
      </h1>

      {open && (
        <div
          id={listboxId}
          className="module-popover"
          role="listbox"
          aria-label="选择功能"
        >
          {MODULES.map((module, index) => {
            const active = module.value === value;
            const Icon = module.value === "todos" ? ListChecks : NotebookPen;
            return (
              <button
                type="button"
                key={module.value}
                ref={(element) => {
                  optionRefs.current[index] = element;
                }}
                role="option"
                aria-selected={active}
                tabIndex={activeIndex === index ? 0 : -1}
                className={active ? "selected" : ""}
                onClick={() => choose(module.value)}
                onKeyDown={(event) => handleOptionKeyDown(event, index)}
              >
                <Icon size={18} aria-hidden="true" />
                <span>
                  <strong>{module.label}</strong>
                  <small>{module.description}</small>
                </span>
                <Check className="module-check" size={17} aria-hidden="true" />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
