import { type ComponentProps, type ReactNode, useId, useState } from 'react';
import { cx } from './cx';
import { Eye, EyeSlash } from './icons';

const BOX = 'h-12 w-full rounded-field border border-field bg-surface px-4 text-text placeholder:text-muted';

type TextFieldProps = ComponentProps<'input'> & {
  label: string;
  error?: string;
  /** Help that is always visible, below the field. */
  hint?: string;
  /** A small button inside the field, on the right. */
  extra?: ReactNode;
};

export function TextField({ label, error, hint, extra, className, ...rest }: TextFieldProps) {
  const id = useId();
  return (
    <div className={cx('flex flex-col gap-2', className)}>
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <div className="relative">
        <input
          id={id}
          type="text"
          aria-invalid={error ? true : undefined}
          aria-describedby={error || hint ? `${id}-help` : undefined}
          className={cx(BOX, error && 'border-danger-text', extra !== undefined && 'pr-13')}
          {...rest}
        />
        {extra}
      </div>
      {error ? (
        <p id={`${id}-help`} role="alert" className="text-sm text-danger-text">
          {error}
        </p>
      ) : (
        hint && (
          <p id={`${id}-help`} className="text-sm text-muted">
            {hint}
          </p>
        )
      )}
    </div>
  );
}

export function PasswordField(props: TextFieldProps) {
  const [shown, setShown] = useState(false);
  const label = shown ? 'Hide password' : 'Show password';
  return (
    <TextField
      {...props}
      type={shown ? 'text' : 'password'}
      autoCapitalize="none"
      spellCheck={false}
      extra={
        <button
          type="button"
          aria-label={label}
          title={label}
          onClick={() => setShown(!shown)}
          className="absolute inset-y-1 right-1 flex w-10 items-center justify-center rounded-[9px] text-muted hover:bg-control hover:text-text"
        >
          {shown ? <EyeSlash size={20} /> : <Eye size={20} />}
        </button>
      }
    />
  );
}

type SelectFieldProps = {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (value: string) => void;
  disabled?: boolean;
};

export function SelectField({ label, value, options, onChange, disabled }: SelectFieldProps) {
  const id = useId();
  return (
    <div className="flex flex-col gap-2">
      <label htmlFor={id} className="text-sm font-medium">
        {label}
      </label>
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={BOX}>
        {options.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </div>
  );
}

type SwitchProps = {
  label: ReactNode;
  detail?: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
  disabled?: boolean;
};

export function Switch({ label, detail, checked, onChange, disabled }: SwitchProps) {
  return (
    <label className={cx('flex cursor-pointer items-center justify-between gap-4 py-2.5', disabled && 'opacity-50')}>
      <span>
        <span className="block">{label}</span>
        {detail && <span className="block text-sm text-muted">{detail}</span>}
      </span>
      <input
        type="checkbox"
        role="switch"
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
        className="relative h-7 w-12 shrink-0 appearance-none rounded-full bg-field transition-colors before:absolute before:top-1 before:left-1 before:size-5 before:rounded-full before:bg-white before:transition-transform checked:bg-accent checked:before:translate-x-5 checked:before:bg-on-accent"
      />
    </label>
  );
}
