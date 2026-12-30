import { useRef, useState, type FormEvent } from 'react';

interface ScopeErrors {
  name?: string;
  company?: string;
  notes?: string;
}

interface Receipt {
  refId: string;
  name: string;
  company: string;
  surface: string;
  timestamp: string;
}

const TARGET_SURFACES = [
  'External perimeter and identity',
  'Banking and core payment infrastructure',
  'E-commerce API and cloud workloads',
  'Corporate VPN and ransomware containment',
] as const;

export function ScopeForm() {
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const [surface, setSurface] = useState<string>(TARGET_SURFACES[0]);
  const [notes, setNotes] = useState('');
  const [errors, setErrors] = useState<ScopeErrors>({});
  const [receipt, setReceipt] = useState<Receipt | null>(null);

  const nameRef = useRef<HTMLInputElement | null>(null);
  const companyRef = useRef<HTMLInputElement | null>(null);
  const notesRef = useRef<HTMLTextAreaElement | null>(null);
  const receiptHeadingRef = useRef<HTMLHeadingElement | null>(null);

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: ScopeErrors = {};

    if (name.trim().length < 2) {
      nextErrors.name = 'Enter your name.';
    }
    if (company.trim().length < 2) {
      nextErrors.company = 'Enter your organization or team name.';
    }
    if (notes.trim().length < 12) {
      nextErrors.notes =
        'Add at least one sentence describing the systems or objectives in scope.';
    }

    setErrors(nextErrors);

    if (Object.keys(nextErrors).length > 0) {
      if (nextErrors.name) nameRef.current?.focus();
      else if (nextErrors.company) companyRef.current?.focus();
      else if (nextErrors.notes) notesRef.current?.focus();
      return;
    }

    const code = Math.floor(1000 + Math.random() * 9000);
    const formattedTime = new Intl.DateTimeFormat('en-US', {
      dateStyle: 'medium',
      timeStyle: 'short',
    }).format(new Date());

    setReceipt({
      refId: `ZD-REQ-${code}`,
      name: name.trim(),
      company: company.trim(),
      surface,
      timestamp: formattedTime,
    });
    window.requestAnimationFrame(() => {
      receiptHeadingRef.current?.focus();
    });
  };

  const resetForm = () => {
    setReceipt(null);
    setName('');
    setCompany('');
    setNotes('');
    setErrors({});
    window.requestAnimationFrame(() => {
      nameRef.current?.focus();
    });
  };

  return (
    <div className="w-full max-w-[760px]" aria-live="polite">
      {receipt ? (
        <div className="space-y-6 bg-[#08060F]/65 p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-[#A855F7]/20 pb-4">
            <h3
              ref={receiptHeadingRef}
              tabIndex={-1}
              className="zd-core-glow text-sm font-semibold text-[#F5ECFF]"
            >
              Scope receipt logged locally
            </h3>
            <span
              translate="no"
              className="font-mono text-xs tabular-nums text-[#C084FC]"
            >
              {receipt.refId}
            </span>
          </div>

          <dl className="grid gap-x-8 gap-y-5 text-sm sm:grid-cols-2">
            <div>
              <dt className="text-xs text-[#A29DB8]">Name</dt>
              <dd className="mt-1 text-[#ECEBF4]">{receipt.name}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#A29DB8]">Organization</dt>
              <dd className="mt-1 text-[#ECEBF4]">{receipt.company}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#A29DB8]">Target surface</dt>
              <dd className="mt-1 text-[#ECEBF4]">{receipt.surface}</dd>
            </div>
            <div>
              <dt className="text-xs text-[#A29DB8]">Timestamp</dt>
              <dd className="mt-1 font-mono tabular-nums text-[#ECEBF4]">
                {receipt.timestamp}
              </dd>
            </div>
          </dl>

          <p className="text-sm text-[#A29DB8]">
            Local preview only. No data left your browser.
          </p>

          <button
            type="button"
            data-interactive="true"
            onClick={resetForm}
            className="zd-btn-ghost min-h-[44px] cursor-pointer px-5 font-mono text-xs font-medium"
          >
            New request
          </button>
        </div>
      ) : (
        <form
          data-scope-form="true"
          noValidate
          onSubmit={handleSubmit}
          className="space-y-8"
        >
          <div className="grid gap-8 sm:grid-cols-2">
            <div className="space-y-2">
              <label
                htmlFor="scope-name"
                className="block text-sm font-medium text-[#ECEBF4]"
              >
                Name
              </label>
              <input
                ref={nameRef}
                id="scope-name"
                name="name"
                type="text"
                autoComplete="name"
                value={name}
                onChange={(e) => {
                  setName(e.target.value);
                  if (errors.name)
                    setErrors((prev) => ({ ...prev, name: undefined }));
                }}
                placeholder="Elena Vance"
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'scope-name-err' : undefined}
                className="zd-input-rule min-h-[44px] w-full py-2 text-base text-[#ECEBF4] placeholder:text-[#A29DB8]/50"
              />
              {errors.name && (
                <p
                  id="scope-name-err"
                  role="alert"
                  className="text-xs text-[#F5ECFF]"
                >
                  {errors.name}
                </p>
              )}
            </div>

            <div className="space-y-2">
              <label
                htmlFor="scope-company"
                className="block text-sm font-medium text-[#ECEBF4]"
              >
                Organization
              </label>
              <input
                ref={companyRef}
                id="scope-company"
                name="organization"
                type="text"
                autoComplete="organization"
                spellCheck={false}
                value={company}
                onChange={(e) => {
                  setCompany(e.target.value);
                  if (errors.company)
                    setErrors((prev) => ({ ...prev, company: undefined }));
                }}
                placeholder="Northstar Clearing Group"
                aria-invalid={Boolean(errors.company)}
                aria-describedby={errors.company ? 'scope-company-err' : undefined}
                className="zd-input-rule min-h-[44px] w-full py-2 text-base text-[#ECEBF4] placeholder:text-[#A29DB8]/50"
              />
              {errors.company && (
                <p
                  id="scope-company-err"
                  role="alert"
                  className="text-xs text-[#F5ECFF]"
                >
                  {errors.company}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="scope-surface"
              className="block text-sm font-medium text-[#ECEBF4]"
            >
              Target surface
            </label>
            <select
              id="scope-surface"
              name="surface"
              value={surface}
              onChange={(e) => setSurface(e.target.value)}
              className="zd-input-rule min-h-[44px] w-full py-2 text-base text-[#ECEBF4]"
            >
              {TARGET_SURFACES.map((item) => (
                <option
                  key={item}
                  value={item}
                  className="bg-[#0E0A1C] text-[#ECEBF4]"
                >
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <label
              htmlFor="scope-notes"
              className="block text-sm font-medium text-[#ECEBF4]"
            >
              Scope notes
            </label>
            <textarea
              ref={notesRef}
              id="scope-notes"
              name="notes"
              rows={3}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                if (errors.notes)
                  setErrors((prev) => ({ ...prev, notes: undefined }));
              }}
              placeholder="Systems in scope and preferred testing window"
              aria-invalid={Boolean(errors.notes)}
              aria-describedby={errors.notes ? 'scope-notes-err' : undefined}
              className="zd-input-rule w-full py-2 text-base text-[#ECEBF4] placeholder:text-[#A29DB8]/50"
            />
            {errors.notes && (
              <p
                id="scope-notes-err"
                role="alert"
                className="text-xs text-[#F5ECFF]"
              >
                {errors.notes}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:gap-6">
            <button
              type="submit"
              data-interactive="true"
              className="zd-btn-primary min-h-[44px] cursor-pointer px-6 font-mono text-xs font-semibold"
            >
              Request scope
            </button>
            <p className="text-xs text-[#A29DB8]">
              Local preview only. No data leaves your browser.
            </p>
          </div>
        </form>
      )}
    </div>
  );
}
