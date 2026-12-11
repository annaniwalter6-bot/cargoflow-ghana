import { describe, expect, it } from "vitest";

import { bookingRequestEmail, dailyDigestEmail, depotContainersEmail } from "./emails";

const url = "https://app.example.com";

describe("alert emails", () => {
  it("booking request names the client, the request and links to it", () => {
    const m = bookingRequestEmail(
      "Pincale Bridge",
      { booking_request_id: "b1", request_number: "BR-2026-00012", client_name: "Asante Cocoa", direction: "export", load_type: "fcl", commodity: "Cocoa beans", port_of_loading: "Tema", port_of_discharge: "Antwerp", container_count: 3, container_size: "40ft", preferred_date: "2026-12-20" },
      url,
    );
    expect(m.subject).toBe("New booking request BR-2026-00012 from Asante Cocoa");
    expect(m.text).toContain("3 x 40ft");
    expect(m.text).toContain("Tema → Antwerp");
    expect(m.text).toContain("20 Dec 2026");
    expect(m.html).toContain(`${url}/bookings/b1`);
  });

  it("depot email lists every container and who recorded them", () => {
    const m = depotContainersEmail(
      "Pincale Bridge",
      { shipment_id: "s1", reference: "CFG-EXP-2026-00004", client_name: "Asante Cocoa", recorded_by: "Yaw", containers: [{ number: "MSCU1234566", size: "40HC", seal: "SL 1" }, { number: "MAEU7654320", size: "20GP", seal: null }] },
      url,
    );
    expect(m.subject).toBe("2 containers recorded for CFG-EXP-2026-00004");
    expect(m.text).toContain("Yaw recorded 2 containers");
    expect(m.text).toContain("MSCU1234566 40HC, seal SL 1");
    expect(m.html).toContain("MAEU7654320");
    expect(m.html).toContain(`${url}/shipments/s1?tab=containers`);
  });

  it("digest has a section for each kind and escapes values", () => {
    const m = dailyDigestEmail(
      "Pincale <Bridge>",
      "Ama Mensah",
      [{ container: "MSCU1234566", reference: "CFG-EXP-2026-00004", kind: "Detention", state: "overdue", days_over: 4 }],
      [{ number: "INV-2026-00007", client: "Asante & Sons", currency: "GHS", balance: 1500, due_date: "2026-12-09", state: "overdue" }],
      null,
    );
    expect(m.subject).toBe("1 container at or past free time and 1 invoice due or overdue · Pincale <Bridge>");
    expect(m.text).toContain("Good morning, Ama.");
    expect(m.text).toContain("4 day(s) over");
    expect(m.text).toContain("GHS 1,500.00, overdue since 09 Dec 2026");
    expect(m.html).toContain("Pincale &lt;Bridge&gt;");
    expect(m.html).toContain("Asante &amp; Sons");
    expect(m.html).not.toContain("<Bridge>");
    expect(m.text).not.toContain("http");
  });
});
