import { forwardRef, useId } from 'react';
import { ChevronDown } from 'lucide-react';
import { cn } from '../../lib/format.js';

export const Input = forwardRef(function Input(
  { label, error, hint, className, id, leftIcon, rightElement, required, containerClassName, ...props },
  ref,
) {
  const generatedId = useId();
  const inputId = id || generatedId;
  const describedBy = error ? `${inputId}-error` : hint ? `${inputId}-hint` : undefined;

  return (
    <div className={containerClassName}>
      {label && (
        <label htmlFor={inputId} className="label">
          {label}
          {required && <span className="ml-0.5 text-red-500">*</span>}
        </label>
      )}
      <div className="relative">
        {leftIcon && (
          <span className="pointer-events-none absolute inset-y-0 left-3 flex items-center text-ink-faint">
            {leftIcon}
          </span>
        )}
        <input
          ref={ref}
          id={inputId}
          className={cn(
            'input',
            leftIcon && 'pl-10',
            rightElement && 'pr-11',
            error && 'input-error',
            className,
          )}
          aria-invalid={Boolean(error)}
          aria-describedby={describedBy}
          required={required}
          {...props}
        />
        {rightElement && <div className="absolute inset-y-0 right-2 flex items-center">{rightElement}</div>}
      </div>
      {error ? (
        <p id={`${inputId}-error`} className="field-error">
          {error}
        </p>
      ) : hint ? (
        <p id={`${inputId}-hint`} className="field-hint">
          {hint}
        </p>
      ) : null}
    </div>
  );
});

export const Select = forwardRef(function Select(
  { label, error, hint, className, id, children, required, containerClassName, ...props },
  ref,
) {
  const generatedId = useId();
  const selectId = id || generatedId;
  return (
    <div className={containerClassName}>
      {label && (
        <label htmlFor={selectId} className="label">
          {label}
          {required && <span className="ml-0.5 text-red-500">*</span>}
        </label>
      )}
      <div className="relative">
        <select
          ref={ref}
          id={selectId}
          className={cn('input appearance-none pr-10', error && 'input-error', className)}
          aria-invalid={Boolean(error)}
          required={required}
          {...props}
        >
          {children}
        </select>
        <ChevronDown
          className="pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-faint"
          aria-hidden="true"
        />
      </div>
      {error ? (
        <p className="field-error">{error}</p>
      ) : hint ? (
        <p className="field-hint">{hint}</p>
      ) : null}
    </div>
  );
});

export const Textarea = forwardRef(function Textarea(
  { label, error, hint, className, id, required, containerClassName, rows = 4, ...props },
  ref,
) {
  const generatedId = useId();
  const textareaId = id || generatedId;
  return (
    <div className={containerClassName}>
      {label && (
        <label htmlFor={textareaId} className="label">
          {label}
          {required && <span className="ml-0.5 text-red-500">*</span>}
        </label>
      )}
      <textarea
        ref={ref}
        id={textareaId}
        rows={rows}
        className={cn('input resize-y', error && 'input-error', className)}
        aria-invalid={Boolean(error)}
        required={required}
        {...props}
      />
      {error ? (
        <p className="field-error">{error}</p>
      ) : hint ? (
        <p className="field-hint">{hint}</p>
      ) : null}
    </div>
  );
});

export function Toggle({ checked, onChange, label, description, disabled = false, id }) {
  const generatedId = useId();
  const toggleId = id || generatedId;
  return (
    <div className="flex items-start justify-between gap-4">
      <div className="min-w-0">
        {label && (
          <label htmlFor={toggleId} className="block text-sm font-semibold text-ink">
            {label}
          </label>
        )}
        {description && <p className="mt-0.5 text-xs leading-5 text-ink-soft">{description}</p>}
      </div>
      <button
        id={toggleId}
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={label}
        disabled={disabled}
        onClick={() => onChange(!checked)}
        className={cn(
          'relative inline-flex h-6 w-11 shrink-0 items-center rounded-full border-2 border-transparent transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-royal-500 focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50',
          checked ? 'bg-royal-600' : 'bg-slate-300',
        )}
      >
        <span
          className={cn(
            'pointer-events-none inline-block h-5 w-5 transform rounded-full bg-white shadow transition duration-200',
            checked ? 'translate-x-5' : 'translate-x-0',
          )}
        />
      </button>
    </div>
  );
}
