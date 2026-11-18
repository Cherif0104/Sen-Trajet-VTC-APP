"use client";

import { useState } from "react";
import { LeaveRequestForm } from "@/components/app/hr-forms";

export function LeaveForOther({ options }: { options: { value: string; label: string }[] }) {
  const [employeeId, setEmployeeId] = useState(options[0]?.value ?? "");
  if (!options.length) return <p className="text-sm text-muted-foreground">Créez d&apos;abord des dossiers du personnel.</p>;
  return (
    <div className="space-y-3">
      <label className="block space-y-1.5 text-sm font-medium">
        <span>Personne concernée</span>
        <select value={employeeId} onChange={(e) => setEmployeeId(e.target.value)} className="h-11 w-full rounded-lg border border-input bg-white px-3 text-[0.95rem]">
          {options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      </label>
      <LeaveRequestForm key={employeeId} employeeId={employeeId} />
    </div>
  );
}
