/**
 * Alert emails (pure, unit-tested). Every value from the database is escaped;
 * subjects are single lines. Links point at the app (NEXT_PUBLIC_APP_URL).
 */
import { emailButton, emailShell, escapeHtml as e, oneLine } from "@/lib/email/html";

export type Email = { subject: string; html: string; text: string };

const FOOTER = "You receive this because email alerts are on in your CargoFlow profile. Switch them off under My profile.";
const dFmt = new Intl.DateTimeFormat("en-GB", { day: "2-digit", month: "short", year: "numeric", timeZone: "UTC" });
const date = (d: unknown) => (typeof d === "string" && /^\d{4}-\d{2}-\d{2}/.test(d) ? dFmt.format(new Date(`${d.slice(0, 10)}T00:00:00Z`)) : "");
const str = (v: unknown) => (typeof v === "string" ? v : typeof v === "number" ? String(v) : "");
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

function render(companyName: string, title: string, lines: string[], button: { label: string; href: string } | null, tableHtml = "", tableText: string[] = []): Email {
  const subject = oneLine(title, 200);
  const body =
    lines.map((l) => `<p style="margin:0 0 12px;">${e(l)}</p>`).join("") +
    tableHtml +
    (button ? emailButton(button.label, button.href) : "");
  const text = [...lines, ...tableText, ...(button ? ["", `${button.label}: ${button.href}`] : []), "", FOOTER].join("\n");
  return { subject, html: emailShell({ title: subject, companyName: oneLine(companyName), bodyHtml: body, footer: FOOTER }), text };
}

function table(headers: string[], rows: string[][]): string {
  const th = headers.map((h) => `<th align="left" style="padding:6px 8px;border-bottom:1px solid #e3e7ee;font-size:12px;color:#5b6576;font-weight:600;">${e(h)}</th>`).join("");
  const tr = rows
    .map((r) => `<tr>${r.map((c) => `<td style="padding:6px 8px;border-bottom:1px solid #f0f2f6;font-size:13px;">${e(c)}</td>`).join("")}</tr>`)
    .join("");
  return `<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-collapse:collapse;margin:4px 0 8px;"><thead><tr>${th}</tr></thead><tbody>${tr}</tbody></table>`;
}

/** New booking request from a client (to staff who manage that direction). */
export function bookingRequestEmail(companyName: string, d: Record<string, unknown>, appUrl: string | null): Email {
  const number = str(d.request_number);
  const client = str(d.client_name);
  const direction = str(d.direction);
  const containers = d.container_count ? `${str(d.container_count)} x ${str(d.container_size) || "container"}` : str(d.load_type).toUpperCase();
  const route = [str(d.port_of_loading), str(d.port_of_discharge)].filter(Boolean).join(" → ");
  const lines = [
    `${client} has sent a new ${direction} booking request (${number}).`,
    [str(d.commodity), containers, route, d.preferred_date ? `preferred ${date(d.preferred_date)}` : ""].filter(Boolean).join(" · "),
    "Pick it up in Booking Requests to review and accept it.",
  ];
  const href = appUrl && d.booking_request_id ? `${appUrl}/bookings/${str(d.booking_request_id)}` : null;
  return render(companyName, `New booking request ${number} from ${client}`, lines, href ? { label: "Open the request", href } : null);
}

/** Containers recorded at the depot (to documentation staff). */
export function depotContainersEmail(companyName: string, d: Record<string, unknown>, appUrl: string | null): Email {
  const containers = Array.isArray(d.containers) ? (d.containers as Record<string, unknown>[]) : [];
  const n = containers.length;
  const reference = str(d.reference);
  const who = str(d.recorded_by) || "A field officer";
  const lines = [
    `${who} recorded ${n} container${n === 1 ? "" : "s"} at the depot for ${reference} (${str(d.client_name)}${d.commodity ? `, ${str(d.commodity)}` : ""}).`,
    d.booking_reference ? `Booking ${str(d.booking_reference)}.` : "",
  ].filter(Boolean);
  const rows = containers.map((c) => [str(c.number), str(c.size), str(c.seal) || "—"]);
  const href = appUrl && d.shipment_id ? `${appUrl}/shipments/${str(d.shipment_id)}?tab=containers` : null;
  return render(
    companyName,
    `${n} container${n === 1 ? "" : "s"} recorded for ${reference}`,
    lines,
    href ? { label: "Open the case", href } : null,
    table(["Container", "Size", "Seal"], rows),
    rows.map((r) => `• ${r[0]} ${r[1]}${r[2] !== "—" ? `, seal ${r[2]}` : ""}`),
  );
}

/** Daily digest: free time ending or over, and invoices due or overdue. */
export function dailyDigestEmail(
  companyName: string,
  fullName: string,
  containers: Record<string, unknown>[],
  invoices: Record<string, unknown>[],
  appUrl: string | null,
): Email {
  const overdueC = containers.filter((c) => c.state === "overdue").length;
  const overdueI = invoices.filter((i) => i.state === "overdue").length;
  const parts = [
    containers.length ? `${containers.length} container${containers.length === 1 ? "" : "s"} at or past free time` : "",
    invoices.length ? `${invoices.length} invoice${invoices.length === 1 ? "" : "s"} due or overdue` : "",
  ].filter(Boolean);
  const lines = [`Good morning${fullName ? `, ${fullName.split(" ")[0]}` : ""}. Here is what needs attention today at ${companyName}.`];
  let html = "";
  const text: string[] = [];
  if (containers.length) {
    const rows = containers.map((c) => [
      str(c.container),
      str(c.reference),
      str(c.kind),
      c.state === "overdue" ? `${str(c.days_over)} day(s) over` : `ends ${date(c.free_until)}`,
    ]);
    html += `<p style="margin:14px 0 4px;font-weight:600;">Free time${overdueC ? ` · ${overdueC} overdue` : ""}</p>` + table(["Container", "Case", "Type", "Free time"], rows);
    text.push("", "FREE TIME", ...rows.map((r) => `• ${r[0]} (${r[1]}) ${r[2]}: ${r[3]}`));
  }
  if (invoices.length) {
    const rows = invoices.map((i) => [
      str(i.number),
      str(i.client),
      `${str(i.currency)} ${Number(i.balance ?? 0).toLocaleString("en-GB", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`,
      i.state === "overdue" ? `overdue since ${date(i.due_date)}` : `due ${date(i.due_date)}`,
    ]);
    html += `<p style="margin:14px 0 4px;font-weight:600;">Invoices${overdueI ? ` · ${overdueI} overdue` : ""}</p>` + table(["Invoice", "Client", "Balance", "Due"], rows);
    text.push("", "INVOICES", ...rows.map((r) => `• ${r[0]} ${r[1]}: ${r[2]}, ${r[3]}`));
  }
  const href = appUrl ? `${appUrl}/dashboard` : null;
  return render(companyName, `${cap(parts.join(" and "))} · ${companyName}`, lines, href ? { label: "Open CargoFlow", href } : null, html, text);
}
