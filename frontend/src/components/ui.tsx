import { ReactNode, ButtonHTMLAttributes, InputHTMLAttributes, TextareaHTMLAttributes, useEffect, useId, useRef, useState, KeyboardEvent } from 'react';
import clsx from 'clsx';
import { X, Loader2, AlertCircle, CheckCircle2, Info, AlertTriangle, ChevronDown } from 'lucide-react';

/* ---------- Button ---------- */
type BtnVariant = 'primary' | 'secondary' | 'ghost' | 'danger' | 'success';
interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: BtnVariant;
  size?: 'sm' | 'md' | 'lg';
  loading?: boolean;
  icon?: ReactNode;
}
const variantClass: Record<BtnVariant, string> = {
  primary: 'btn-primary',
  secondary: 'btn-secondary',
  ghost: 'btn-ghost',
  danger: 'btn-danger',
  success: 'btn-success',
};
export function Button({ variant = 'primary', size = 'md', loading, icon, children, className, disabled, ...rest }: ButtonProps) {
  return (
    <button
      className={clsx(variantClass[variant], size === 'sm' && 'btn-sm', size === 'lg' && 'btn-lg', className)}
      disabled={disabled || loading}
      {...rest}
    >
      {loading ? <Loader2 size={16} className="animate-spin" /> : icon}
      {children}
    </button>
  );
}

/* ---------- Input ---------- */
interface InputProps extends InputHTMLAttributes<HTMLInputElement> {
  label?: string;
  error?: string;
  hint?: string;
}
export function Input({ label, error, hint, className, id, ...rest }: InputProps) {
  const inputId = id || rest.name;
  return (
    <div className="w-full">
      {label && <label htmlFor={inputId} className="label">{label}</label>}
      <input id={inputId} className={clsx('input', error && 'input-error', className)} {...rest} />
      {error && <p className="field-error">{error}</p>}
      {hint && !error && <p className="mt-1 text-xs text-slate-400">{hint}</p>}
    </div>
  );
}

interface TextAreaProps extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  label?: string;
  error?: string;
}
export function TextArea({ label, error, className, id, ...rest }: TextAreaProps) {
  const inputId = id || rest.name;
  return (
    <div className="w-full">
      {label && <label htmlFor={inputId} className="label">{label}</label>}
      <textarea id={inputId} className={clsx('input min-h-[100px] resize-y', error && 'input-error', className)} {...rest} />
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}

interface SelectProps {
  label?: string;
  error?: string;
  options: { value: string | number; label: string }[];
  placeholder?: string;
  value?: string | number;
  onValueChange?: (value: string) => void;
  className?: string;
  id?: string;
  name?: string;
  required?: boolean;
  disabled?: boolean;
  'aria-label'?: string;
}
export function Select({
  label,
  error,
  options,
  placeholder,
  value = '',
  onValueChange,
  className,
  id,
  name,
  required,
  disabled,
  'aria-label': ariaLabel,
}: SelectProps) {
  const generatedId = useId();
  const inputId = id || name || generatedId;
  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const selected = options.find((option) => String(option.value) === String(value));
  const normalize = (text: string) => text.toLocaleLowerCase().normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '').replace(/đ/g, 'd');
  const selectableOptions = placeholder ? [{ value: '', label: placeholder }, ...options] : options;
  const filteredOptions = selectableOptions.filter((option) => normalize(option.label).includes(normalize(query)));

  useEffect(() => {
    if (!open) return;
    const closeOnOutsideClick = (event: MouseEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', closeOnOutsideClick);
    return () => document.removeEventListener('mousedown', closeOnOutsideClick);
  }, [open]);

  const selectOption = (option: { value: string | number; label: string }) => {
    onValueChange?.(String(option.value));
    setQuery('');
    setOpen(false);
    inputRef.current?.setCustomValidity('');
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'ArrowDown') {
      event.preventDefault();
      if (!open) setOpen(true);
      setActiveIndex((index) => Math.min(index + 1, filteredOptions.length - 1));
    } else if (event.key === 'ArrowUp') {
      event.preventDefault();
      setActiveIndex((index) => Math.max(index - 1, 0));
    } else if (event.key === 'Enter' && open) {
      event.preventDefault();
      if (filteredOptions[activeIndex]) selectOption(filteredOptions[activeIndex]);
    } else if (event.key === 'Escape') {
      setOpen(false);
      setQuery('');
    }
  };
  const displayedPlaceholder = placeholder ?? '-- Chọn --';

  return (
    <div ref={rootRef} className="relative w-full">
      {label && <label htmlFor={inputId} className="label">{label}</label>}
      <div className="relative">
        <input
          ref={inputRef}
          id={inputId}
          type="text"
          role="combobox"
          aria-label={ariaLabel}
          aria-autocomplete="list"
          aria-expanded={open}
          aria-controls={`${inputId}-options`}
          aria-activedescendant={open && filteredOptions[activeIndex] ? `${inputId}-option-${activeIndex}` : undefined}
          aria-required={required || undefined}
          aria-invalid={Boolean(error) || undefined}
          autoComplete="off"
          className={clsx('input pr-10', error && 'input-error', className)}
          placeholder={displayedPlaceholder}
          value={open ? query : selected?.label ?? ''}
          disabled={disabled}
          required={required && !selected}
          onFocus={() => {
            setOpen(true);
            setQuery('');
            setActiveIndex(0);
          }}
          onChange={(event) => {
            setQuery(event.target.value);
            setOpen(true);
            setActiveIndex(0);
            if (required && !selected && event.target.value) {
              event.target.setCustomValidity('Vui lòng chọn một giá trị trong danh sách.');
            } else {
              event.target.setCustomValidity('');
            }
          }}
          onKeyDown={handleKeyDown}
          onBlur={() => {
            setOpen(false);
            setQuery('');
          }}
        />
        <ChevronDown size={16} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-slate-400" />
      </div>
      {name && <input type="hidden" name={name} value={selected ? String(selected.value) : ''} />}
      {open && !disabled && (
        <ul
          id={`${inputId}-options`}
          role="listbox"
          className="absolute z-40 mt-1 max-h-60 w-full overflow-auto rounded-xl border border-slate-200 bg-white py-1 shadow-lg"
        >
          {filteredOptions.length > 0 ? filteredOptions.map((option, index) => (
            <li
              key={option.value === '' ? 'placeholder' : option.value}
              id={`${inputId}-option-${index}`}
              role="option"
              aria-selected={selected?.value === option.value || (option.value === '' && !selected)}
            >
              <button
                type="button"
                className={clsx(
                  'w-full px-3.5 py-2 text-left text-sm hover:bg-blue-50',
                  index === activeIndex && 'bg-blue-50 text-blue-700',
                  selected?.value === option.value && 'font-medium',
                )}
                onMouseDown={(event) => event.preventDefault()}
                onClick={() => selectOption(option)}
              >
                {option.label}
              </button>
            </li>
          )) : (
            <li className="px-3.5 py-2 text-sm text-slate-400">Không tìm thấy lựa chọn</li>
          )}
        </ul>
      )}
      {error && <p className="field-error">{error}</p>}
    </div>
  );
}

/* ---------- Modal ---------- */
export function Modal({ open, onClose, title, children, footer, panelClassName }: {
  open: boolean;
  onClose: () => void;
  title: string;
  children: ReactNode;
  footer?: ReactNode;
  panelClassName?: string;
}) {
  if (!open) return null;
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div className={clsx('modal-panel', panelClassName)} onClick={(e) => e.stopPropagation()}>
        <div className="flex items-center justify-between mb-5">
          <h3 className="text-lg font-bold text-slate-900">{title}</h3>
          <button onClick={onClose} className="p-1.5 rounded-lg hover:bg-slate-100 text-slate-400 hover:text-slate-600">
            <X size={18} />
          </button>
        </div>
        <div>{children}</div>
        {footer && <div className="mt-6 flex justify-end gap-2">{footer}</div>}
      </div>
    </div>
  );
}

/* ---------- Alert / Toast inline ---------- */
export function Alert({ type = 'error', children }: { type?: 'error' | 'success' | 'info' | 'warning'; children: ReactNode }) {
  const styles = {
    error: 'bg-red-50 border-red-200 text-red-800',
    success: 'bg-emerald-50 border-emerald-200 text-emerald-800',
    info: 'bg-blue-50 border-blue-200 text-blue-800',
    warning: 'bg-amber-50 border-amber-200 text-amber-800',
  };
  const icons = {
    error: <AlertCircle size={16} />,
    success: <CheckCircle2 size={16} />,
    info: <Info size={16} />,
    warning: <AlertTriangle size={16} />,
  };
  return (
    <div className={clsx('flex items-start gap-2.5 rounded-xl border px-3.5 py-3 text-sm', styles[type])}>
      <span className="mt-0.5 shrink-0">{icons[type]}</span>
      <div className="flex-1">{children}</div>
    </div>
  );
}

/* ---------- Empty state ---------- */
export function EmptyState({ title, description, action }: { title: string; description?: string; action?: ReactNode }) {
  return (
    <div className="flex flex-col items-center justify-center py-16 px-4 text-center">
      <div className="w-16 h-16 rounded-2xl bg-slate-100 flex items-center justify-center mb-4">
        <div className="w-8 h-8 rounded-lg bg-slate-200" />
      </div>
      <h3 className="text-base font-semibold text-slate-800">{title}</h3>
      {description && <p className="text-sm text-slate-500 mt-1 max-w-sm">{description}</p>}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}

/* ---------- Page header ---------- */
export function PageHeader({ title, subtitle, actions }: { title: string; subtitle?: string; actions?: ReactNode }) {
  return (
    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
      <div>
        <h1 className="page-title">{title}</h1>
        {subtitle && <p className="page-subtitle">{subtitle}</p>}
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function DetailGrid({ children }: { children: ReactNode }) {
  return (
    <dl className="grid grid-cols-1 gap-x-6 gap-y-3 text-sm sm:grid-cols-2">
      {children}
    </dl>
  );
}

export function DetailItem({
  label,
  children,
  full = false,
}: {
  label: string;
  children: ReactNode;
  full?: boolean;
}) {
  return (
    <div className={full ? 'sm:col-span-2' : undefined}>
      <dt className="text-xs font-medium uppercase tracking-wide text-slate-400">{label}</dt>
      <dd className="mt-0.5 break-words text-slate-800">{children ?? '—'}</dd>
    </div>
  );
}

/* ---------- Stat card ---------- */
export function StatCard({ title, value, icon, trend, color = 'blue' }: {
  title: string; value: string | number; icon: ReactNode; trend?: string; color?: string;
}) {
  const bg: Record<string, string> = {
    blue: 'bg-blue-50 text-blue-600',
    green: 'bg-emerald-50 text-emerald-600',
    amber: 'bg-amber-50 text-amber-600',
    violet: 'bg-violet-50 text-violet-600',
    red: 'bg-red-50 text-red-600',
    slate: 'bg-slate-100 text-slate-600',
  };
  return (
    <div className="card p-5 card-hover">
      <div className="flex items-start justify-between">
        <div className={clsx('rounded-xl p-2.5', bg[color] || bg.blue)}>{icon}</div>
        {trend && <span className="text-xs font-medium text-emerald-600 bg-emerald-50 px-2 py-0.5 rounded-full">{trend}</span>}
      </div>
      <p className="text-sm text-slate-500 mt-4">{title}</p>
      <p className="text-3xl font-bold text-slate-900 mt-1 tracking-tight">{value}</p>
    </div>
  );
}

/* ---------- Loading ---------- */
export function Spinner({ className }: { className?: string }) {
  return <Loader2 className={clsx('animate-spin text-blue-600', className)} size={24} />;
}

export function PageLoader() {
  return (
    <div className="flex items-center justify-center py-24">
      <Spinner className="w-8 h-8" />
    </div>
  );
}
