/** Small design-system primitives (dark theme, token-based). */

import clsx from "clsx";
import { useEffect, useId, useRef } from "react";
import type { ButtonHTMLAttributes, ComponentProps, ReactNode, SelectHTMLAttributes } from "react";

export function Button({
  variant = "default",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: "default" | "primary" | "danger" | "ghost" }) {
  return (
    <button
      className={clsx(
        "inline-flex cursor-pointer items-center gap-1.5 rounded-md px-3 py-1.5 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50",
        variant === "default" && "bg-surface-3 hover:bg-border text-text",
        variant === "primary" && "bg-accent-dim hover:bg-accent text-black",
        variant === "danger" && "bg-surface-3 hover:bg-danger/20 text-danger",
        variant === "ghost" && "hover:bg-surface-2 text-muted hover:text-text",
        className,
      )}
      {...props}
    />
  );
}

/** Botão só de ícone. O `title` vira também o nome lido por leitor de tela. */
export function IconButton({
  title,
  tone = "default",
  className,
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { title: string; tone?: "default" | "danger" }) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      className={clsx(
        "inline-flex shrink-0 cursor-pointer items-center justify-center rounded-md p-1.5 text-muted transition-colors hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-50",
        tone === "danger" ? "hover:text-danger" : "hover:text-text",
        className,
      )}
      {...props}
    />
  );
}

// ComponentProps em vez de InputHTMLAttributes: no React 19 o `ref` é uma prop
// comum de componentes de função, mas só ComponentProps a inclui no tipo.
export function Input({ className, ...props }: ComponentProps<"input">) {
  return (
    <input
      className={clsx(
        "rounded-md border border-border bg-surface-2 px-3 py-1.5 text-sm outline-none placeholder:text-muted focus:border-accent-dim",
        className,
      )}
      {...props}
    />
  );
}

export function Select({ className, ...props }: SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <select
      className={clsx(
        "cursor-pointer rounded-md border border-border bg-surface-2 px-2 py-1.5 text-sm outline-none focus:border-accent-dim",
        className,
      )}
      {...props}
    />
  );
}

export function Badge({
  tone = "neutral",
  children,
  title,
}: {
  tone?: "neutral" | "green" | "orange" | "blue" | "red";
  children: ReactNode;
  title?: string;
}) {
  return (
    <span
      title={title}
      className={clsx(
        "inline-flex items-center rounded px-1.5 py-0.5 text-xs font-semibold whitespace-nowrap",
        tone === "neutral" && "bg-surface-3 text-muted",
        tone === "green" && "bg-accent/15 text-accent",
        tone === "orange" && "bg-warn/15 text-warn",
        tone === "blue" && "bg-info/15 text-info",
        tone === "red" && "bg-danger/15 text-danger",
      )}
    >
      {children}
    </span>
  );
}

export function Switch({
  checked,
  onChange,
  title,
}: {
  checked: boolean;
  onChange: () => void;
  title?: string;
}) {
  return (
    <button
      role="switch"
      aria-checked={checked}
      title={title}
      onClick={onChange}
      className={clsx(
        "relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors",
        checked ? "bg-accent-dim" : "bg-surface-3",
      )}
    >
      {/* Posição explícita em px: o knob fica sempre 2px dentro da trilha. */}
      <span
        className="absolute top-1/2 h-4 w-4 -translate-y-1/2 rounded-full bg-white shadow-sm transition-[left] duration-150"
        style={{ left: checked ? "calc(100% - 18px)" : "2px" }}
      />
    </button>
  );
}

export function Modal({
  open,
  onClose,
  title,
  children,
  size = "md",
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  size?: "md" | "lg";
}) {
  const panel = useRef<HTMLDivElement>(null);
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;
  useEffect(() => {
    if (!open) return;
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const element = panel.current;
    const focusable = () => Array.from(element?.querySelectorAll<HTMLElement>(
      'button:not([disabled]), input:not([disabled]), select:not([disabled]), textarea:not([disabled]), a[href], [tabindex="0"]'
    ) ?? []).filter(node => node.getClientRects().length > 0);
    (focusable()[0] ?? element)?.focus();
    const keydown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close.current();
      }
      if (event.key !== "Tab") return;
      const items = focusable();
      const first = items[0], last = items[items.length - 1];
      if (!first) { event.preventDefault(); element?.focus(); return; }
      if (event.shiftKey && (document.activeElement === first || !element?.contains(document.activeElement))) {
        event.preventDefault(); last.focus();
      } else if (!event.shiftKey && (document.activeElement === last || document.activeElement === element)) {
        event.preventDefault(); first.focus();
      }
    };
    element?.addEventListener("keydown", keydown);
    return () => { element?.removeEventListener("keydown", keydown); previous?.focus(); };
  }, [open]);
  if (!open) return null;
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
      onClick={onClose}
    >
      {/* max-h + overflow: formulários longos rolam dentro do modal em vez
          de vazar para fora da tela. */}
      <div
        ref={panel} role="dialog" aria-modal="true" aria-labelledby={titleId} tabIndex={-1}
        className={clsx(
          "flex max-h-[90vh] w-full flex-col rounded-lg border border-border bg-surface shadow-2xl",
          size === "lg" ? "max-w-2xl" : "max-w-md",
        )}
        onClick={(e) => e.stopPropagation()}
      >
        <h2 id={titleId} className="border-b border-border px-5 py-3 text-base font-semibold">{title}</h2>
        <div className="min-h-0 flex-1 overflow-y-auto p-5">{children}</div>
      </div>
    </div>
  );
}

/**
 * Bloco de conteúdo padrão do painel. Nasceu na Visão geral e virou primitiva
 * para que todas as telas compartilhem a mesma moldura.
 */
export function Panel({
  title,
  icon,
  hint,
  aside,
  children,
  className,
  bodyClassName,
}: {
  title?: string;
  icon?: ReactNode;
  hint?: string;
  aside?: ReactNode;
  children: ReactNode;
  className?: string;
  bodyClassName?: string;
}) {
  return (
    <section className={clsx("rounded-xl border border-border bg-surface", className)}>
      {(title || aside) && (
        <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 pt-4 pb-3">
          <div className="min-w-0">
            <h3 className="flex items-center gap-2 text-sm font-semibold">
              {icon}
              {title}
            </h3>
            {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
          </div>
          {aside}
        </div>
      )}
      <div className={clsx(!title && !aside && "pt-4", "px-4 pb-4", bodyClassName)}>{children}</div>
    </section>
  );
}

/** Número-herói com rótulo em caixa alta — a leitura rápida do topo das telas. */
export function StatTile({
  icon,
  label,
  value,
  sub,
  tone,
}: {
  icon?: ReactNode;
  label: string;
  value: string;
  sub?: string;
  tone?: "accent" | "warn" | "danger" | "info";
}) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <div className="flex items-center gap-2 text-muted">
        {icon}
        <span className="text-xs font-semibold tracking-wider uppercase">{label}</span>
      </div>
      <div
        className={clsx(
          "mt-1.5 text-2xl font-bold tabular-nums",
          tone === "accent" && "text-accent",
          tone === "warn" && "text-warn",
          tone === "danger" && "text-danger",
          tone === "info" && "text-info",
        )}
      >
        {value}
      </div>
      {sub && <div className="text-xs text-muted">{sub}</div>}
    </div>
  );
}

/** Alternador de modo de exibição (ícones grandes / lista, cartões / lista…). */
export function Segmented<T extends string>({
  value,
  onChange,
  options,
}: {
  value: T;
  onChange: (v: T) => void;
  options: readonly { value: T; icon: ReactNode; label: string }[];
}) {
  return (
    <span className="flex overflow-hidden rounded-md border border-border">
      {options.map((o) => (
        <button
          key={o.value}
          title={o.label}
          aria-label={o.label}
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
          className={clsx(
            "cursor-pointer px-2 py-1.5 transition-colors",
            value === o.value ? "bg-surface-3 text-text" : "text-muted hover:bg-surface-2",
          )}
        >
          {o.icon}
        </button>
      ))}
    </span>
  );
}

export function Spinner() {
  return (
    <div className="flex items-center justify-center py-16 text-muted">
      <div className="h-6 w-6 animate-spin rounded-full border-2 border-border border-t-accent" />
    </div>
  );
}
