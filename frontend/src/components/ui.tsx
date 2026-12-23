import type { ReactNode } from "react";
import { ApiError } from "../api";
import { SEVERITY_LABEL, STATUS_LABEL } from "../format";
import type { CaseStatus, Level, Severity } from "../types";

// Small building blocks used by every screen, so loading, empty and error states look the same everywhere.

export function PageHeader({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="page-header">
      <h1>{title}</h1>
      {children && <p className="lede">{children}</p>}
    </div>
  );
}

export function Loading({ label = "Loading" }: { label?: string }) {
  return (
    <div className="state" role="status">
      <span className="spinner" aria-hidden="true" />
      <span>{label}...</span>
    </div>
  );
}

export function ErrorBox({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  const problems = error instanceof ApiError ? error.problems : [];
  return (
    <div className="state state-error" role="alert">
      <strong>That did not work.</strong>
      <span>{error.message}</span>
      {problems.length > 0 && (
        <ul>
          {problems.map((p, i) => (
            <li key={i}>
              <code>{p.field}</code>: {p.message}
            </li>
          ))}
        </ul>
      )}
      {onRetry && (
        <button type="button" className="button" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}

export function Empty({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="state state-empty">
      <strong>{title}</strong>
      {children && <span>{children}</span>}
    </div>
  );
}

// The words always say the meaning. Colour only adds to it.
export function SeverityBadge({ severity }: { severity: Severity }) {
  return <span className={`badge badge-${severity}`}>{SEVERITY_LABEL[severity]}</span>;
}

export function StatusBadge({ status }: { status: CaseStatus }) {
  return <span className={`badge badge-status-${status}`}>{STATUS_LABEL[status]}</span>;
}

export function LevelBadge({ level }: { level: Level | string }) {
  return <span className="badge badge-level">{level}</span>;
}

// A label that wraps its control, so a screen reader reads them together.
export function Field({ label, hint, error, children }: { label: string; hint?: string; error?: string[]; children: ReactNode }) {
  return (
    <label className="field">
      <span className="label">{label}</span>
      {children}
      {hint && <span className="hint">{hint}</span>}
      {error && error.length > 0 && <span className="field-error">{error.join(". ")}</span>}
    </label>
  );
}

// Turns the API's list of problems into messages grouped by the form field they belong to.
// "skills.0.proficiency" belongs to "skills".
export function groupProblems(problems: { field: string; message: string }[]): Record<string, string[]> {
  const out: Record<string, string[]> = {};
  for (const p of problems) {
    const key = p.field.split(".")[0];
    (out[key] ??= []).push(p.message);
  }
  return out;
}
