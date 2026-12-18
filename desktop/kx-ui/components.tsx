import { useId, useRef, type ButtonHTMLAttributes, type CSSProperties, type KeyboardEvent, type PointerEvent, type ReactNode, type Ref } from "react";
import { motion } from "motion/react";
import { Tooltip as RadixTooltip, DropdownMenu } from "radix-ui";
import { Dialog as AriaDialog, Heading, Modal, ModalOverlay } from "react-aria-components";
import { X } from "lucide-react";
import { spring } from "./motion";

/** Sets --x / --y on the element so CSS can draw a highlight that follows the pointer. */
export function trackPointer(event: PointerEvent<HTMLElement>) {
  if (event.pointerType !== "mouse") return;
  const box = event.currentTarget.getBoundingClientRect();
  event.currentTarget.style.setProperty("--x", `${event.clientX - box.left}px`);
  event.currentTarget.style.setProperty("--y", `${event.clientY - box.top}px`);
}

type ButtonProps = Omit<ButtonHTMLAttributes<HTMLButtonElement>, "onAnimationStart" | "onDrag" | "onDragStart" | "onDragEnd"> & {
  variant?: "primary" | "secondary" | "ghost" | "danger" | "prisme" | "soft";
  size?: "sm" | "md" | "lg";
  icon?: ReactNode;
  iconAfter?: ReactNode;
  ref?: Ref<HTMLButtonElement>;
  /** Unavailable while work runs, but still focusable: a native `disabled` would drop keyboard focus to the page. */
  busy?: boolean;
};

export function Button({ variant = "secondary", size = "md", icon, iconAfter, children, className = "", type = "button", ref, busy = false, onClick, ...props }: ButtonProps) {
  return <motion.button ref={ref} type={type} className={`kx-button ${className}`} data-variant={variant} data-size={size}
    whileTap={props.disabled || busy ? undefined : { scale: .97 }} transition={spring.snappy}
    onPointerMove={trackPointer} aria-disabled={busy || undefined} aria-busy={busy || undefined} {...props}
    onClick={busy ? (event) => event.preventDefault() : onClick}>
    {icon}{children !== undefined && <span className="kx-button-label">{children}</span>}{iconAfter}
  </motion.button>;
}

export function IconButton({ label, tooltip = true, children, className = "", ...props }: ButtonProps & { label: string; tooltip?: boolean }) {
  const button = <Button aria-label={label} className={`kx-icon-button ${className}`} variant="ghost" icon={children} {...props} />;
  return tooltip ? <Tooltip content={label}>{button}</Tooltip> : button;
}

export function TooltipProvider({ children }: { children: ReactNode }) {
  return <RadixTooltip.Provider delayDuration={350} skipDelayDuration={150}>{children}</RadixTooltip.Provider>;
}

export function Tooltip({ content, children, side = "bottom" }: { content: ReactNode; children: ReactNode; side?: "top" | "bottom" | "left" | "right" }) {
  return <RadixTooltip.Root>
    <RadixTooltip.Trigger asChild>{children}</RadixTooltip.Trigger>
    <RadixTooltip.Portal>
      <RadixTooltip.Content className="kx-tooltip" side={side} sideOffset={8} collisionPadding={8}>{content}</RadixTooltip.Content>
    </RadixTooltip.Portal>
  </RadixTooltip.Root>;
}

export function Badge({ tone = "neutral", children, className = "" }: { tone?: "neutral" | "success" | "warning" | "danger" | "info" | "accent" | "primary"; children: ReactNode; className?: string }) {
  return <span className={`kx-badge ${className}`} data-tone={tone}>{children}</span>;
}

export function Dialog({ isOpen, onClose, title, hideTitle, children, width = 460, role = "dialog", label, className = "", dismissable = true }: {
  isOpen: boolean; onClose: () => void; title?: ReactNode; hideTitle?: boolean; children: ReactNode; width?: number;
  role?: "dialog" | "alertdialog"; label?: string; className?: string; dismissable?: boolean;
}) {
  return <ModalOverlay className="kx-scrim" isOpen={isOpen} isDismissable={dismissable} isKeyboardDismissDisabled={!dismissable}
    onOpenChange={(open) => { if (!open) onClose(); }}>
    <Modal className={`kx-modal ${className}`} style={{ "--kx-modal-width": `${width}px` } as CSSProperties}>
      <AriaDialog className="kx-dialog" role={role} aria-label={label}>
        {title && <header className="kx-dialog-header" data-hidden={hideTitle || undefined}>
          <Heading slot="title" className="kx-h3">{title}</Heading>
          {dismissable && <IconButton label="Fermer" tooltip={false} size="sm" onClick={onClose}><X size={16} /></IconButton>}
        </header>}
        {children}
      </AriaDialog>
    </Modal>
  </ModalOverlay>;
}

/** Accessible tab strip with a sliding pill. Panels are rendered by the caller with `panelId`. */
export function SegmentedTabs<T extends string>({ items, value, onChange, label, panelId, size = "md", idPrefix }: {
  items: { value: T; label: ReactNode; count?: number }[]; value: T; onChange: (value: T) => void; label: string;
  panelId: string; size?: "sm" | "md"; idPrefix?: string;
}) {
  const group = useId();
  const list = useRef<HTMLDivElement>(null);
  function keydown(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = event.key === "ArrowRight" ? 1 : event.key === "ArrowLeft" ? -1 : 0;
    const edge = event.key === "Home" ? 0 : event.key === "End" ? items.length - 1 : -1;
    if (!step && edge < 0) return;
    event.preventDefault();
    const next = edge >= 0 ? edge : (index + step + items.length) % items.length;
    onChange(items[next].value);
    list.current?.querySelectorAll<HTMLButtonElement>("[role=tab]")[next]?.focus();
  }
  return <div ref={list} className="kx-segmented" role="tablist" aria-label={label} data-size={size}>
    {items.map((item, index) => {
      const selected = item.value === value;
      return <button key={item.value} id={idPrefix ? `${idPrefix}-${item.value}` : undefined} type="button" role="tab"
        aria-selected={selected} aria-controls={panelId} tabIndex={selected ? 0 : -1}
        onClick={() => onChange(item.value)} onKeyDown={(event) => keydown(event, index)}>
        {selected && <motion.span layoutId={`pill-${group}`} className="kx-segmented-pill" transition={spring.smooth} />}
        <span className="kx-segmented-label">{item.label}{item.count !== undefined && <span className="kx-segmented-count">{item.count}</span>}</span>
      </button>;
    })}
  </div>;
}

export function Menu({ trigger, items, align = "end" }: {
  trigger: ReactNode; align?: "start" | "end";
  items: ({ label: string; icon?: ReactNode; onSelect: () => void; danger?: boolean; disabled?: boolean } | "separator")[];
}) {
  return <DropdownMenu.Root modal={false}>
    <DropdownMenu.Trigger asChild>{trigger}</DropdownMenu.Trigger>
    <DropdownMenu.Portal>
      <DropdownMenu.Content className="kx-menu" align={align} sideOffset={6} collisionPadding={8}>
        {items.map((item, index) => item === "separator" ? <DropdownMenu.Separator key={index} className="kx-menu-separator" />
          : <DropdownMenu.Item key={item.label} className="kx-menu-item" data-danger={item.danger || undefined}
            disabled={item.disabled} onSelect={item.onSelect}>{item.icon}<span>{item.label}</span></DropdownMenu.Item>)}
      </DropdownMenu.Content>
    </DropdownMenu.Portal>
  </DropdownMenu.Root>;
}

export function ProgressBar({ value, label, tone = "prisme" }: { value: number; label: string; tone?: "prisme" | "accent" | "warning" | "danger" }) {
  const clamped = Math.max(0, Math.min(100, value));
  return <div className="kx-progress" role="progressbar" aria-label={label} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(clamped)} data-tone={tone}>
    <motion.span className="kx-progress-fill" initial={false} animate={{ scaleX: clamped / 100 }} transition={spring.smooth} />
  </div>;
}

export function ProgressRing({ value, size = 18, label }: { value?: number; size?: number; label?: string }) {
  const radius = size / 2 - 2;
  const length = 2 * Math.PI * radius;
  const known = value !== undefined;
  return <svg className="kx-ring" data-indeterminate={!known || undefined} width={size} height={size} viewBox={`0 0 ${size} ${size}`}
    role={label ? "img" : undefined} aria-label={label} aria-hidden={label ? undefined : true}>
    <defs><linearGradient id="kx-ring-gradient" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0" stopColor="#19e6b0" /><stop offset=".5" stopColor="#4c5cff" /><stop offset="1" stopColor="#8e2df5" />
    </linearGradient></defs>
    <circle cx={size / 2} cy={size / 2} r={radius} className="kx-ring-track" />
    <circle cx={size / 2} cy={size / 2} r={radius} className="kx-ring-fill" strokeDasharray={length}
      strokeDashoffset={known ? length * (1 - Math.max(0, Math.min(100, value)) / 100) : length * .7} />
  </svg>;
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <span className={`kx-skeleton ${className}`} aria-hidden="true" />;
}

export function Kbd({ children }: { children: ReactNode }) {
  return <kbd className="kx-kbd">{children}</kbd>;
}
