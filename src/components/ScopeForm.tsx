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
  'External Perimeter & Identity',
  'Banking / Core Payment Infrastructure',
  'E-Commerce API & Cloud Workloads',
  'Corporate VPN & Ransomware Containment',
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

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const nextErrors: ScopeErrors = {};

    if (name.trim().length < 2) {
      nextErrors.name = 'Enter your name so we know who to address in the brief.';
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
  };

  const resetForm = () => {
    setReceipt(null);
    setName('');
    setCompany('');
    setNotes('');
    setErrors({});
  };

  return (
    <div className="zd-card p-6 sm:p-8">
      {receipt ? (
        <div aria-live="polite" className="space-y-5 font-mono text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#A855F7]/30 pb-4">
            <span className="zd-core-glow font-semibold text-[#F5ECFF]">
              SCOPE_RECEIPT // LOGGED LOCALLY
            </span>
            <span translate="no" className="tabular-nums text-xs text-[#C084FC]">
              {receipt.refId}
            </span>
          </div>

          <dl className="grid gap-3 text-xs sm:grid-cols-2">
            <div className="border border-[#A855F7]/25 bg-[#08060F]/75 p-3">
              <dt className="text-[#A29DB8]">Point of Contact</dt>
              <dd className="mt-1 text-sm text-[#ECEBF4]">{receipt.name}</dd>
            </div>
            <div className="border border-[#A855F7]/25 bg-[#08060F]/75 p-3">
              <dt className="text-[#A29DB8]">Organization</dt>
              <dd className="mt-1 text-sm text-[#ECEBF4]">{receipt.company}</dd>
            </div>
            <div className="border border-[#A855F7]/25 bg-[#08060F]/75 p-3">
              <dt className="text-[#A29DB8]">Target Surface</dt>
              <dd className="mt-1 text-sm text-[#ECEBF4]">{receipt.surface}</dd>
            </div>
            <div className="border border-[#A855F7]/25 bg-[#08060F]/75 p-3">
              <dt className="text-[#A29DB8]">Simulated Timestamp</dt>
              <dd className="mt-1 tabular-nums text-sm text-[#ECEBF4]">
                {receipt.timestamp}
              </dd>
            </div>
          </dl>

          <p className="font-sans text-sm text-[#A29DB8]">
            Simulated intake complete. No network request was sent — this confirmation is generated locally for portfolio demonstration.
          </p>

          <button
            type="button"
            data-interactive="true"
            onClick={resetForm}
            className="zd-btn-ghost min-h-[44px] cursor-pointer px-5 text-xs font-medium tracking-wider uppercase"
          >
            Draft Another Scope
          </button>
        </div>
      ) : (
        <form
          data-scope-form="true"
          noValidate
          onSubmit={handleSubmit}
          className="space-y-5"
        >
          <div className="grid gap-5 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label
                htmlFor="scope-name"
                className="block font-mono text-xs text-[#C084FC]"
              >
                Operator / Contact Name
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
                  if (errors.name) setErrors((prev) => ({ ...prev, name: undefined }));
                }}
                placeholder="Elena Vance…"
                aria-invalid={Boolean(errors.name)}
                aria-describedby={errors.name ? 'scope-name-err' : undefined}
                className="min-h-[44px] w-full border border-[#A855F7]/45 bg-[#08060F]/85 px-3.5 text-sm text-[#ECEBF4] placeholder:text-[#A29DB8]/55 focus:border-[#F5ECFF]"
              />
              {errors.name && (
                <p
                  id="scope-name-err"
                  role="alert"
                  className="font-mono text-xs text-[#F5ECFF]"
                >
                  {errors.name}
                </p>
              )}
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="scope-company"
                className="block font-mono text-xs text-[#C084FC]"
              >
                Company / Institution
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
                placeholder="Northstar Clearing Group…"
                aria-invalid={Boolean(errors.company)}
                aria-describedby={errors.company ? 'scope-company-err' : undefined}
                className="min-h-[44px] w-full border border-[#A855F7]/45 bg-[#08060F]/85 px-3.5 text-sm text-[#ECEBF4] placeholder:text-[#A29DB8]/55 focus:border-[#F5ECFF]"
              />
              {errors.company && (
                <p
                  id="scope-company-err"
                  role="alert"
                  className="font-mono text-xs text-[#F5ECFF]"
                >
                  {errors.company}
                </p>
              )}
            </div>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="scope-surface"
              className="block font-mono text-xs text-[#C084FC]"
            >
              Target Surface
            </label>
            <select
              id="scope-surface"
              name="surface"
              value={surface}
              onChange={(e) => setSurface(e.target.value)}
              className="min-h-[44px] w-full border border-[#A855F7]/45 bg-[#08060F] px-3.5 text-sm text-[#ECEBF4] focus:border-[#F5ECFF]"
            >
              {TARGET_SURFACES.map((item) => (
                <option key={item} value={item} className="bg-[#0E0A1C] text-[#ECEBF4]">
                  {item}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="scope-notes"
              className="block font-mono text-xs text-[#C084FC]"
            >
              Objectives &amp; Environment Notes
            </label>
            <textarea
              ref={notesRef}
              id="scope-notes"
              name="notes"
              rows={3}
              value={notes}
              onChange={(e) => {
                setNotes(e.target.value);
                if (errors.notes) setErrors((prev) => ({ ...prev, notes: undefined }));
              }}
              placeholder="Outline key crown-jewel assets, testing window, and detection goals…"
              aria-invalid={Boolean(errors.notes)}
              aria-describedby={errors.notes ? 'scope-notes-err' : undefined}
              className="w-full border border-[#A855F7]/45 bg-[#08060F]/85 px-3.5 py-2.5 text-sm text-[#ECEBF4] placeholder:text-[#A29DB8]/55 focus:border-[#F5ECFF]"
            />
            {errors.notes && (
              <p
                id="scope-notes-err"
                role="alert"
                className="font-mono text-xs text-[#F5ECFF]"
              >
                {errors.notes}
              </p>
            )}
          </div>

          <div className="flex flex-col gap-3 pt-1 sm:flex-row sm:items-center sm:justify-between">
            <button
              type="submit"
              data-interactive="true"
              className="zd-btn-primary min-h-[44px] cursor-pointer px-6 font-mono text-xs font-semibold tracking-wider uppercase"
            >
              Generate Scope Receipt
            </button>
            <p className="text-xs text-[#A29DB8]">
              Client-side simulation only — zero data leaves your browser.
            </p>
          </div>
        </form>
      )}
    </div>
  );
}
