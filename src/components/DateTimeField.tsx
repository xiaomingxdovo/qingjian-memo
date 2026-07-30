import {
  CalendarDays,
  Check,
  ChevronsUpDown
} from "lucide-react";
import {
  useEffect,
  useId,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent
} from "react";
import { toDateTimeInput } from "../lib/notes";

interface DateTimeFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

interface TimeParts {
  date: string;
  hour: number;
  minute: number;
}

interface DragState {
  pointerId: number;
  startY: number;
  startValue: number;
  lastStep: number;
}

function pad(value: number): string {
  return String(value).padStart(2, "0");
}

function wrap(value: number, max: number): number {
  return ((value % (max + 1)) + max + 1) % (max + 1);
}

function timeParts(value: string): TimeParts {
  const fallback = toDateTimeInput(new Date().toISOString());
  const source = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)
    ? value
    : fallback;
  return {
    date: source.slice(0, 10),
    hour: Number(source.slice(11, 13)),
    minute: Number(source.slice(14, 16))
  };
}

interface TimeScrubberProps {
  label: string;
  value: number;
  max: number;
  onChange: (value: number) => void;
}

function TimeScrubber({
  label,
  value,
  max,
  onChange
}: TimeScrubberProps) {
  const dragState = useRef<DragState | null>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const valueRef = useRef(value);
  const onChangeRef = useRef(onChange);
  valueRef.current = value;
  onChangeRef.current = onChange;

  const changeBy = (amount: number) => onChange(wrap(value + amount, max));

  useEffect(() => {
    const button = buttonRef.current;
    if (!button) return;
    const handleWheel = (event: WheelEvent) => {
      event.preventDefault();
      if (!event.deltaY) return;
      onChangeRef.current(
        wrap(valueRef.current + (event.deltaY < 0 ? 1 : -1), max)
      );
    };
    button.addEventListener("wheel", handleWheel, { passive: false });
    return () => button.removeEventListener("wheel", handleWheel);
  }, [max]);

  const handlePointerDown = (event: PointerEvent<HTMLButtonElement>) => {
    if (event.button !== 0 || !event.isPrimary) return;
    dragState.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      startValue: value,
      lastStep: 0
    };
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const handlePointerMove = (event: PointerEvent<HTMLButtonElement>) => {
    const current = dragState.current;
    if (!current || current.pointerId !== event.pointerId || !(event.buttons & 1)) {
      return;
    }
    const step = Math.trunc((current.startY - event.clientY) / 7);
    if (step === current.lastStep) return;
    current.lastStep = step;
    onChange(wrap(current.startValue + step, max));
  };

  const stopDragging = (event: PointerEvent<HTMLButtonElement>) => {
    if (dragState.current?.pointerId !== event.pointerId) return;
    dragState.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLButtonElement>) => {
    if (event.key !== "ArrowUp" && event.key !== "ArrowDown") return;
    event.preventDefault();
    changeBy(event.key === "ArrowUp" ? 1 : -1);
  };

  return (
    <button
      ref={buttonRef}
      type="button"
      className="time-scrubber"
      role="spinbutton"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={max}
      aria-valuenow={value}
      aria-valuetext={pad(value)}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={stopDragging}
      onPointerCancel={stopDragging}
      onLostPointerCapture={() => {
        dragState.current = null;
      }}
      onKeyDown={handleKeyDown}
      title="滚轮或上下拖动调整"
    >
      <strong>{pad(value)}</strong>
      <ChevronsUpDown size={14} aria-hidden="true" />
    </button>
  );
}

export function DateTimeField({
  label,
  value,
  onChange
}: DateTimeFieldProps) {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const inputId = useId();
  const popoverId = useId();
  const parts = timeParts(value);

  useEffect(() => {
    if (!open) return;
    const closeOnOutsidePointer = (event: globalThis.PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    return () =>
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
  }, [open]);

  const updateParts = (patch: Partial<TimeParts>) => {
    const next = { ...parts, ...patch };
    onChange(`${next.date}T${pad(next.hour)}:${pad(next.minute)}`);
  };

  const closeAndFocus = () => {
    setOpen(false);
    requestAnimationFrame(() => triggerRef.current?.focus());
  };

  return (
    <div
      ref={rootRef}
      className={`field datetime-field ${open ? "open" : ""}`}
      onKeyDown={(event) => {
        if (event.key !== "Escape" || !open) return;
        event.preventDefault();
        event.stopPropagation();
        closeAndFocus();
      }}
    >
      <label htmlFor={inputId}>{label}</label>
      <span className="datetime-input">
        <input
          id={inputId}
          type="datetime-local"
          value={value}
          onChange={(event) => onChange(event.target.value)}
        />
        <button
          ref={triggerRef}
          type="button"
          className={open ? "active" : ""}
          aria-label={`${open ? "关闭" : "打开"}${label}选择器`}
          aria-controls={popoverId}
          aria-expanded={open}
          aria-haspopup="dialog"
          onClick={() => setOpen((current) => !current)}
        >
          <CalendarDays size={17} aria-hidden="true" />
        </button>
      </span>

      {open && (
        <section
          id={popoverId}
          className="datetime-popover"
          role="dialog"
          aria-label={`${label}选择器`}
        >
          <label className="datetime-date">
            <span>日期</span>
            <input
              type="date"
              value={parts.date}
              onChange={(event) => updateParts({ date: event.target.value })}
            />
          </label>

          <div className="datetime-time" aria-label={`${label}具体时间`}>
            <div>
              <span>小时</span>
              <TimeScrubber
                label={`${label}小时`}
                value={parts.hour}
                max={23}
                onChange={(hour) => updateParts({ hour })}
              />
            </div>
            <span className="time-colon" aria-hidden="true">
              :
            </span>
            <div>
              <span>分钟</span>
              <TimeScrubber
                label={`${label}分钟`}
                value={parts.minute}
                max={59}
                onChange={(minute) => updateParts({ minute })}
              />
            </div>
          </div>

          <div className="quarter-hour-options" aria-label="刻钟快捷选择">
            {[15, 30, 45, 0].map((minute) => (
              <button
                type="button"
                key={minute}
                className={parts.minute === minute && value ? "selected" : ""}
                aria-label={`${label}分钟设为 ${pad(minute)}`}
                onClick={() => updateParts({ minute })}
              >
                {pad(minute)}
              </button>
            ))}
          </div>

          <footer className="datetime-popover-actions">
            <button
              type="button"
              className="text-button"
              onClick={() => onChange("")}
            >
              清空
            </button>
            <button
              type="button"
              className="secondary-button"
              onClick={closeAndFocus}
            >
              <Check size={15} />
              完成
            </button>
          </footer>
        </section>
      )}
    </div>
  );
}
