import { Check } from 'lucide-react';
import { FIELDS, formatDisplayValue } from '../data/fields.ts';
import type { FormValues } from '../data/fields.ts';

interface FormPanelProps {
  formValues: FormValues;
  currentFieldIndex: number;
  highlightCurrent: boolean;
}

export function FormPanel({
  formValues,
  currentFieldIndex,
  highlightCurrent,
}: FormPanelProps) {
  const filledCount = FIELDS.filter((f) => Boolean(formValues[f.id])).length;

  return (
    <section
      aria-label="आपका फॉर्म"
      className="bg-white border border-slate-300 rounded-2xl p-5 sm:p-6 flex flex-col justify-between"
    >
      <div>
        <div className="flex items-baseline justify-between gap-4 pb-4 border-b border-slate-200">
          <h2 className="text-2xl font-bold text-[#111827]">आपका फॉर्म</h2>
          <span className="text-base font-semibold text-slate-600 tabular-nums whitespace-nowrap">
            {filledCount} / {FIELDS.length}
          </span>
        </div>

        <ul className="divide-y divide-slate-200 mt-2">
          {FIELDS.map((field, index) => {
            const value = formValues[field.id] ?? '';
            const isFilled = Boolean(value);
            const isCurrent = highlightCurrent && index === currentFieldIndex;

            return (
              <li
                key={field.id}
                className={`flex items-center justify-between gap-4 px-3.5 py-3.5 my-1 rounded-xl transition-colors duration-150 ${
                  isCurrent
                    ? 'border-2 border-[#1E3A5F] bg-[#EEF3FA]'
                    : 'border-2 border-transparent'
                }`}
              >
                <div className="min-w-0">
                  <div className="text-lg font-semibold text-[#111827] leading-snug">
                    {field.hindiLabel}
                  </div>
                  <div className="text-sm text-slate-600 leading-tight mt-0.5">
                    {field.label}
                  </div>
                </div>

                <div className="flex items-center gap-2.5 shrink-0 text-right">
                  <span
                    className={`text-lg tabular-nums max-w-[180px] sm:max-w-[220px] break-words ${
                      isFilled
                        ? 'font-bold text-[#111827]'
                        : 'font-normal text-slate-400'
                    }`}
                  >
                    {isFilled ? formatDisplayValue(field, value) : '—'}
                  </span>

                  {isFilled && (
                    <span
                      aria-label="भरा गया"
                      className="inline-flex items-center justify-center w-7 h-7 rounded-full bg-[#15803D] text-white shrink-0"
                    >
                      <Check className="w-4 h-4 stroke-[3]" aria-hidden="true" />
                    </span>
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      </div>

      <p className="mt-5 pt-4 border-t border-slate-200 text-base text-slate-600">
        हम कोई जानकारी सहेजते नहीं।
      </p>
    </section>
  );
}
