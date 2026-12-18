import { describe, expect, it } from "vitest";
import { selectMainPdfAttachment } from "./attachment-selector";
import { diffCalendarDays, parseTimelineDate } from "./dates";
import { parsePublicationTimelineText } from "./parser";

describe("publication-timeline dates, parser, and attachment selector", () => {
  it("passes the Materials Today Nano regression sample (92 days, revised form separated)", () => {
    const sample = `
      Materials Today Nano 23 (2023) 100357
      DOI: 10.1016/j.mtnano.2023.100357
      Received 17 April 2023; Received in revised form 11 July 2023; Accepted 18 July 2023
      Available online 20 July 2023
    `;
    const res = parsePublicationTimelineText({
      text: sample,
      expectedDOI: "10.1016/j.mtnano.2023.100357",
      pageNumber: 1,
    });

    expect(res.status).toBe("complete");
    expect(res.received?.date).toBe("2023-04-17");
    expect(res.revisions.map(r => r.date)).toEqual(["2023-07-11"]);
    expect(res.accepted?.date).toBe("2023-07-18");
    expect(res.online?.date).toBe("2023-07-20");
    expect(res.metrics.receivedToAcceptedDays).toBe(92);
    expect(res.metrics.lastRevisionToAcceptedDays).toBe(7);
    expect(res.metrics.intervals[0].days).toBe(85);
    expect(res.metrics.intervals[1].days).toBe(7);
  });

  it("passes the Nature Communications ReS2 regression sample (139 + 24 = 163 days, no revisions)", () => {
    const sample = `
      NATURE COMMUNICATIONS | 5:3252 | DOI: 10.1038/ncomms4252
      Received 27 August 2013 | Accepted 13 January 2014 | Published 6 February 2014
    `;
    const res = parsePublicationTimelineText({
      text: sample,
      expectedDOI: "10.1038/ncomms4252",
      pageNumber: 1,
    });

    expect(res.status).toBe("complete");
    expect(res.received?.date).toBe("2013-08-27");
    expect(res.revisions).toEqual([]);
    expect(res.accepted?.date).toBe("2014-01-13");
    expect(res.published?.date).toBe("2014-02-06");
    expect(res.metrics.receivedToAcceptedDays).toBe(139);
    expect(res.metrics.acceptedToPublishedDays).toBe(24);
    expect(res.metrics.receivedToPublishedDays).toBe(163);
  });

  it("flags ambiguous dates, partial dates, invalid leap days, inverted order, and DOI mismatch for review", () => {
    expect(parseTimelineDate("03/04/2025")?.issue).toBe("ambiguous-date");
    expect(parseTimelineDate("2023-04")?.issue).toBe("partial-date");
    expect(parseTimelineDate("2023-02-29")?.issue).toBe("invalid-date");
    expect(parseTimelineDate("2024-02-29")?.iso).toBe("2024-02-29");
    expect(diffCalendarDays("2023-04-17", "2023-04-17")).toBe(0);
    expect(diffCalendarDays("2023-04-17", null)).toBeNull();

    const inverted = parsePublicationTimelineText({
      text: "Received 18 July 2023; Accepted 17 April 2023",
    });
    expect(inverted.status).toBe("needs-review");
    expect(inverted.metrics.hasDateInversion).toBe(true);
    expect(inverted.metrics.receivedToAcceptedDays).toBeNull();

    const mismatch = parsePublicationTimelineText({
      text: "DOI: 10.1038/other-paper\nReceived 1 May 2024; Accepted 10 May 2024",
      expectedDOI: "10.1038/expected-paper",
    });
    expect(mismatch.status).toBe("doi-mismatch");

    const acceptedManuscriptPhrase = parsePublicationTimelineText({
      text: "Accepted manuscript 2024-01-01. Received: 2023 年 10 月 5 日; 录用日期：2023 年 12 月 20 日",
    });
    expect(acceptedManuscriptPhrase.received?.date).toBe("2023-10-05");
    expect(acceptedManuscriptPhrase.accepted?.date).toBe("2023-12-20");
    expect(acceptedManuscriptPhrase.metrics.receivedToAcceptedDays).toBe(76);
  });

  it("excludes SI and erratum PDFs when selecting the main article PDF", () => {
    const selected = selectMainPdfAttachment([
      { id: 1, key: "SI1", title: "[SI] Supporting Information.pdf", contentType: "application/pdf", linkMode: 0 },
      { id: 2, key: "MAIN", title: "1-s2.0-main.pdf", contentType: "application/pdf", linkMode: 0 },
      { id: 3, key: "ERR", title: "Corrigendum.pdf", contentType: "application/pdf", linkMode: 0 },
    ]);
    expect(selected.kind).toBe("selected");
    if (selected.kind === "selected")
      expect(selected.attachment.key).toBe("MAIN");
  });

  it("computes receivedToPublishedDays from online date when published date is absent", () => {
    const res = parsePublicationTimelineText({
      text: "Received: May 29, 2024\nPublished online: September 5, 2024",
    });
    expect(res.received?.date).toBe("2024-05-29");
    expect(res.online?.date).toBe("2024-09-05");
    expect(res.metrics.receivedToAcceptedDays).toBeNull();
    expect(res.metrics.receivedToPublishedDays).toBe(99);
  });
});
