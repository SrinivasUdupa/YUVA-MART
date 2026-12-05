export function FormField({ id, label, required = false, hint, error, children }) {
  return (
    <div className="space-y-1.5">
      {label && (
        <label htmlFor={id} className="block text-sm font-medium text-[#222222]">
          {label}
          {required && <span className="ml-1 text-red-600" aria-hidden="true">*</span>}
        </label>
      )}
      {children}
      {hint && !error && <p className="text-xs text-slate-500">{hint}</p>}
      {error && (
        <p role="alert" className="text-xs font-medium text-red-600">
          {error}
        </p>
      )}
    </div>
  );
}

export const inputBaseClass =
  'w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm text-[#222222] placeholder:text-slate-400 focus:border-[#FF6500] focus:outline-none focus:ring-2 focus:ring-[#FF6500]/20 disabled:cursor-not-allowed disabled:bg-slate-100';

export function TextInput({ id, className = '', ...props }) {
  return <input id={id} className={`${inputBaseClass} ${className}`} {...props} />;
}

export function SelectInput({ id, className = '', children, ...props }) {
  return (
    <select id={id} className={`${inputBaseClass} ${className}`} {...props}>
      {children}
    </select>
  );
}

export function TextareaInput({ id, className = '', rows = 3, ...props }) {
  return <textarea id={id} rows={rows} className={`${inputBaseClass} ${className}`} {...props} />;
}
