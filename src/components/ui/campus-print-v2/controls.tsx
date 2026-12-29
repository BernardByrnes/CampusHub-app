"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import type { EventCategory } from "@/domain/events/student-event-proposal";
import { CampusButton, CampusIconButton, CampusInput, CampusLabel } from "../campus-controls";
import { CategoryArt, FieldError, Mark, categories, categoryKeys, type Category } from "./static";

/** Artwork keys are not storage keys. Use this adapter for native submissions too. */
export function categoryValue(id: Category): EventCategory {
  return id === "music" ? "arts" : id;
}

export type Selection = Readonly<{ id: Category | null; custom: string }>;

type PickerProps = {
  value: Selection;
  onChange: (next: Selection) => void;
  name: string;
  legend?: string;
  error?: string;
  customError?: string;
  disabled?: boolean;
  required?: boolean;
  customId?: string;
  customName?: string;
};

export function CategoryPicker({
  value, onChange, name, legend = "Event category", error, customError,
  disabled, required, customId, customName = name + "Custom",
}: PickerProps) {
  const uid = useId();
  const field = customId ?? uid + "-other";
  const issue = error ? uid + "-error" : undefined;
  return <fieldset className="cp-picker" disabled={disabled} aria-describedby={issue}>
    <legend className="cp-body">{legend}</legend>
    {error && <FieldError id={uid + "-error"}>{error}</FieldError>}
    <div className="cp-options">
      {categoryKeys.map(id => <label key={id} className="cp-choice cp-label" data-kind={id}>
        <input type="radio" name={name} value={categoryValue(id)} required={required} checked={id === value.id}
          aria-describedby={issue}
          onChange={() => onChange({ id, custom: "" })} />
        <CategoryArt id={id} />
        <span className="cp-choice-name">{categories[id]}</span>
        <span aria-hidden="true" className="cp-indicator"><Mark name="check" /></span>
      </label>)}
    </div>
    {value.id === "other" ? <div className="cp-custom">
      <CampusLabel className="cp-label" htmlFor={field}>Custom category</CampusLabel>
      <CampusInput id={field} name={customName} className="cp-input" value={value.custom} required
        maxLength={48} readOnly={disabled} placeholder="e.g. Community service"
        aria-invalid={!!customError} aria-describedby={customError ? field + "-error" : undefined}
        onChange={e => onChange({ id: "other", custom: e.currentTarget.value })} />
      {customError && <FieldError id={field + "-error"}>{customError}</FieldError>}
    </div> : <input type="hidden" name={customName} value="" />}
  </fieldset>;
}

/** Controlled local filter. Keep server filters and cursor navigation in the caller. */
export function CategoryFilters({ value, onChange }: {
  value: Category | null;
  onChange: (value: Category | null) => void;
}) {
  const name = useId();
  return <fieldset className="cp-filter"><legend className="cp-label">Filter by category</legend>
    <div>{[null, ...categoryKeys].map(id => <label key={id ?? "all"} className="cp-caption">
      <input type="radio" name={name} checked={value === id} value={id ? categoryValue(id) : ""}
        onChange={() => onChange(id)} />
      <Mark name="check" />{id && <CategoryArt id={id} />}
      {id ? categories[id] : "All events"}
    </label>)}</div>
  </fieldset>;
}

/** Mount on a blocked submission. Key by submission attempt, never by keystroke. */
export function ErrorSummary({ errors }: { errors: readonly { id: string; text: string }[] }) {
  const target = useRef<HTMLDivElement>(null);
  const id = useId();
  const visible = errors.length > 0;
  useEffect(() => { if (visible) target.current?.focus(); }, [visible]);
  if (!visible) return null;
  return <div ref={target} role="group" aria-labelledby={id} tabIndex={-1} className="cp-note" data-tone="error">
    <Mark name="error" /><div>
      <h3 id={id} className="cp-h4">Check {errors.length === 1 ? "this field" : "these fields"}</h3>
      <ul>{errors.map(e => <li key={e.id}><a href={"#" + e.id} onClick={event => {
        const field = document.getElementById(e.id);
        if (field) {
          event.preventDefault();
          field.focus();
        }
      }}>{e.text}</a></li>)}</ul>
    </div>
  </div>;
}

/** Keep mounted, initially empty. Caller owns dismissal and return focus. */
export function Toast({ message, dismiss, tone = "success" }: {
  message: string;
  dismiss: () => void;
  tone?: "success" | "info";
}) {
  return <div className="cp-toast">
    <span className="cp-label" role="status">{message && <><Mark name={tone} />{message}</>}</span>
    {message && <CampusIconButton label="Dismiss notification" onClick={dismiss}><Mark name="close" /></CampusIconButton>}
  </div>;
}

type ModalProps = { open: boolean; title: string; onClose: () => void };

function Modal({ open, title, onClose, description, drawer, children }: ModalProps & {
  description?: string;
  drawer?: boolean;
  children: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  useEffect(() => {
    const element = dialog.current;
    if (!element) return;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);
  return <dialog className={drawer ? "cp-dialog cp-drawer" : "cp-dialog"} ref={dialog}
    aria-labelledby={id} aria-describedby={description ? id + "-body" : undefined}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    {drawer ? <CampusIconButton label="Close panel" onClick={onClose}><Mark name="close" /></CampusIconButton>
      : <Mark name="warning" />}
    <h2 className="cp-h2" id={id}>{title}</h2>
    {description && <p id={id + "-body"} className="cp-body">{description}</p>}
    {children}
  </dialog>;
}

/** The safe option is first in focus order. Callers must close on both outcomes. */
export function ConfirmDialog({ action, cancel, onConfirm, ...modal }: ModalProps & {
  description: string;
  action: string;
  cancel: string;
  onConfirm: () => void;
}) {
  return <Modal {...modal}>
    <div className="cp-actions">
      <CampusButton className="cp-button cp-secondary" variant="outline" type="button" onClick={modal.onClose}>{cancel}</CampusButton>
      <CampusButton className="cp-button cp-danger" variant="outline" type="button" onClick={onConfirm}>{action}</CampusButton>
    </div>
  </Modal>;
}

export function Drawer(props: ModalProps & { children: ReactNode }) {
  return <Modal {...props} drawer />;
}

/** For already loaded panels only. Use links and aria-current for real destinations. */
export function Tabs({ label, items }: {
  label: string;
  items: readonly { label: string; panel: ReactNode }[];
}) {
  const [index, setIndex] = useState(0);
  const id = useId();
  if (!items.length) return null;
  const current = Math.min(index, items.length - 1);
  return <div className="cp-tabs">
    <div role="tablist" aria-label={label}>
      {items.map((item, i) => <button type="button" key={item.label} id={id + "-tab-" + i} role="tab"
        className="cp-navigation" aria-controls={id + "-panel-" + i}
        aria-selected={i === current} tabIndex={i === current ? 0 : -1} onClick={() => setIndex(i)}
        onKeyDown={event => {
          if (event.ctrlKey || event.metaKey || event.altKey) return;
          let next: number;
          switch (event.key) {
            case "Home": next = 0; break;
            case "End": next = items.length - 1; break;
            case "ArrowRight": next = (i + 1) % items.length; break;
            case "ArrowLeft": next = (i + items.length - 1) % items.length; break;
            default: return;
          }
          event.preventDefault();
          setIndex(next);
          document.getElementById(id + "-tab-" + next)?.focus();
        }}>{item.label}</button>)}
    </div>
    {items.map((item, i) => <div key={item.label} role="tabpanel" hidden={current !== i}
      aria-labelledby={id + "-tab-" + i} tabIndex={0} id={id + "-panel-" + i}>{item.panel}</div>)}
  </div>;
}

/** Optional short hints only. Required form help belongs beside the field. */
export function Tooltip({ label, text }: { label: string; text: string }) {
  const id = useId();
  const [visible, show] = useState(false);
  useEffect(() => {
    if (!visible) return;
    function dismiss(event: KeyboardEvent) {
      if (event.key === "Escape") {
        event.preventDefault();
        show(false);
      }
    }
    document.addEventListener("keydown", dismiss);
    return () => document.removeEventListener("keydown", dismiss);
  }, [visible]);
  return <div className="cp-tooltip" onPointerLeave={e => {
    if (e.pointerType === "mouse" && !e.currentTarget.contains(document.activeElement)) show(false);
  }}>
    <button className="cp-navigation" type="button" aria-describedby={id}
      onPointerEnter={e => { if (e.pointerType === "mouse") show(true); }}
      onFocus={e => { if (e.currentTarget.matches(":focus-visible")) show(true); }}
      onClick={() => show(true)} onBlur={() => show(false)}><Mark name="info" />{label}</button>
    <span role="tooltip" className="cp-caption" hidden={!visible} id={id}>{text}</span>
  </div>;
}
