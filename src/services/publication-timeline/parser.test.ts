import { describe, expect, it } from "vitest";
import { selectMainPdfAttachment } from "./attachment-selector";
import { diffCalendarDays, parseTimelineDate } from "./dates";
import { extractBackMatterOutsideReferences, parsePublicationTimelineText } from "./parser";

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

  it("keeps the formal publication interval unknown when only the online date is available", () => {
    const res = parsePublicationTimelineText({
      text: "Received: May 29, 2024\nPublished online: September 5, 2024",
    });
    expect(res.received?.date).toBe("2024-05-29");
    expect(res.online?.date).toBe("2024-09-05");
    expect(res.metrics.receivedToAcceptedDays).toBeNull();
    expect(res.metrics.receivedToPublishedDays).toBeNull();
  });

  it("pairs 2-column ACS history blocks extracted column-by-column without misassigning Published", () => {
    const columnarAcs = [
      "AUTHOR INFORMATION",
      "History",
      "Received:",
      "Revised:",
      "Accepted:",
      "Published:",
      "January 12, 2022",
      "February 20, 2022",
      "March 28, 2022",
      "April 5, 2022",
    ].join("\n");
    const res = parsePublicationTimelineText({ text: columnarAcs });
    expect(res.status).toBe("complete");
    expect(res.received?.date).toBe("2022-01-12");
    expect(res.revisions.map(r => r.date)).toEqual(["2022-02-20"]);
    expect(res.accepted?.date).toBe("2022-03-28");
    expect(res.published?.date).toBe("2022-04-05");
    expect(res.metrics.receivedToAcceptedDays).toBe(75);
  });

  it("parses IEEE, RSC, APS phrasing, hyphenated/dotted dates, and prioritizes pre-References back-matter", () => {
    expect(parseTimelineDate("17-Apr-2023")?.iso).toBe("2023-04-17");
    expect(parseTimelineDate("17.04.2023")?.iso).toBe("2023-04-17");
    expect(parseTimelineDate("03.04.2023")?.issue).toBe("ambiguous-date");

    const ieee = parsePublicationTimelineText({
      text: "Manuscript received 15-Jan-2024; revised 12-Mar-2024; accepted for publication 02-Apr-2024. Date of publication 10-Apr-2024.",
    });
    expect(ieee.status).toBe("complete");
    expect(ieee.received?.date).toBe("2024-01-15");
    expect(ieee.revisions.map(r => r.date)).toEqual(["2024-03-12"]);
    expect(ieee.accepted?.date).toBe("2024-04-02");
    expect(ieee.published?.date).toBe("2024-04-10");

    const rsc = parsePublicationTimelineText({
      text: "Received on 10th Jan 2024, Accepted on 15th Mar 2024, First published on 28th Mar 2024",
    });
    expect(rsc.online?.date).toBe("2024-03-28");

    const longBibliography = `${"1. Cited paper title Submitted 1 January 2019 in journal.\n".repeat(250)}Colophon footer\n`;
    const tailWithRefs = `AUTHOR INFORMATION\nReceived: May 10, 2024\nAccepted: August 20, 2024\n\nREFERENCES\n${longBibliography}`;
    const focused = extractBackMatterOutsideReferences(tailWithRefs);
    const parsedFocused = parsePublicationTimelineText({ text: focused });
    expect(parsedFocused.status).toBe("complete");
    expect(parsedFocused.received?.date).toBe("2024-05-10");
    expect(parsedFocused.accepted?.date).toBe("2024-08-20");
  });
});
