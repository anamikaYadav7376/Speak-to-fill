import { FIELDS, formatDisplayValue } from '../data/fields.ts';
import type { FormValues } from '../data/fields.ts';

interface PrintFormViewProps {
  formValues: FormValues;
}

export function PrintFormView({ formValues }: PrintFormViewProps) {
  return (
    <div className="hidden print:block bg-white text-black p-4">
      <div className="text-center border-b-2 border-black pb-4 mb-6">
        <h1 className="text-3xl font-bold text-black">आवेदन पत्र</h1>
        <p className="text-base text-black mt-1">Application Form</p>
      </div>

      <table className="w-full border-collapse border border-black text-left">
        <tbody>
          {FIELDS.map((field, index) => {
            const value = formValues[field.id] ?? '';
            return (
              <tr key={field.id} className="border-b border-black">
                <th
                  scope="row"
                  className="border-r border-black px-4 py-3 font-semibold align-top w-1/2"
                >
                  <div className="text-lg">
                    {index + 1}. {field.hindiLabel}
                  </div>
                  <div className="text-sm font-normal text-neutral-700">
                    {field.label}
                  </div>
                </th>
                <td className="px-4 py-3 text-lg font-medium align-top tabular-nums">
                  {value ? formatDisplayValue(field, value) : '—'}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
