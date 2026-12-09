"use client";

import { useState } from "react";

import { DocumentUploadForm } from "@/features/shipments/components/shipment-forms";

export interface ShipmentChoice {
  value: string;
  label: string;
}

/** Pick a shipment, then upload a document to it (same upload as on the case file). */
export function QuickDocumentUpload({ companyId, shipments }: { companyId: string; shipments: ShipmentChoice[] }) {
  const [shipmentId, setShipmentId] = useState("");
  return (
    <div className="space-y-3">
      <div className="max-w-md space-y-1.5">
        <label htmlFor="upload-shipment" className="text-[0.8125rem] font-medium">
          Shipment
        </label>
        <select
          id="upload-shipment"
          value={shipmentId}
          onChange={(e) => setShipmentId(e.target.value)}
          className="h-9 w-full rounded-md border border-input bg-card px-2.5 text-sm"
        >
          <option value="">Choose an open shipment</option>
          {shipments.map((s) => (
            <option key={s.value} value={s.value}>
              {s.label}
            </option>
          ))}
        </select>
      </div>
      {shipmentId ? (
        <DocumentUploadForm key={shipmentId} companyId={companyId} shipmentId={shipmentId} milestones={[]} />
      ) : (
        <p className="text-xs text-muted-foreground">
          {shipments.length === 0 ? "There are no open shipments to attach documents to." : "Choose the shipment the document belongs to."}
        </p>
      )}
    </div>
  );
}
