import { describe, expect, it } from "vitest";
import { mergeCrossrefEditorialExtra, readEditorialNotices } from "../../editorial-notices";
import { extractCrossrefPublishedDOI, transformCrossrefWork } from "./crossref-service";

describe("crossrefService transformation", () => {
  it("transforms official Crossref JSON into complete TransformedData", () => {
    const crossrefMessage = {
      "DOI": "10.1002/adma.202404734",
      "type": "journal-article",
      "title": ["Constructing Slip Stacking Diversity in Van der Waals Homobilayers"],
      "author": [
        { given: "Yun", family: "Chen", sequence: "first" },
        { given: "Jinguo", family: "Lin", sequence: "additional" },
      ],
      "container-title": ["Advanced Materials"],
      "short-container-title": ["Adv. Mater."],
      "volume": 36,
      "issue": "40",
      "page": "2404734",
      "ISSN": ["0935-9648", "1521-4095"],
      "published-online": { "date-parts": [[2024, 7, 28]] },
      "publisher": "Wiley",
      "abstract": "<jats:title>Abstract</jats:title><jats:p>The van der Waals interface provides two important degrees of freedom.</jats:p>",
    };

    const transformed = transformCrossrefWork(crossrefMessage as any);

    expect(transformed.itemType).toBe("journalArticle");
    expect(transformed.title).toBe("Constructing Slip Stacking Diversity in Van der Waals Homobilayers");
    expect(transformed.creators).toEqual([
      { firstName: "Yun", lastName: "Chen", creatorType: "author" },
      { firstName: "Jinguo", lastName: "Lin", creatorType: "author" },
    ]);
    expect(transformed.publicationTitle).toBe("Advanced Materials");
    expect(transformed.journalAbbreviation).toBe("Adv. Mater.");
    expect(transformed.volume).toBe("36");
    expect(transformed.issue).toBe("40");
    expect(transformed.pages).toBe("2404734");
    expect(transformed.DOI).toBe("10.1002/adma.202404734");
    expect(transformed.ISSN).toBe("0935-9648");
    expect(transformed.date).toBe("2024-07-28");
    expect(transformed.publisher).toBe("Wiley");
    expect(transformed.abstractNote).toBe("The van der Waals interface provides two important degrees of freedom.");
    expect(transformed.libraryCatalog).toBe("Crossref");
  });

  it("handles conference paper and single-field creator correctly", () => {
    const proceedingsMessage = {
      "DOI": "10.1145/1234567.890",
      "type": "proceedings-article",
      "title": ["Scalable Graph Learning"],
      "author": [{ name: "ACM SIGKDD Committee" }],
      "container-title": ["Proceedings of KDD 2024"],
      "issued": { "date-parts": [[2024]] },
    };

    const transformed = transformCrossrefWork(proceedingsMessage as any);

    expect(transformed.itemType).toBe("conferencePaper");
    expect(transformed.title).toBe("Scalable Graph Learning");
    expect(transformed.proceedingsTitle).toBe("Proceedings of KDD 2024");
    expect(transformed.publicationTitle).toBeUndefined();
    expect(transformed.creators).toEqual([
      { name: "ACM SIGKDD Committee", creatorType: "author" },
    ]);
    expect(transformed.date).toBe("2024");
  });

  it("reads the incoming relation on the original work in Crossref's Retraction Watch example", () => {
    // Relation fields from https://api.crossref.org/works/10.1021/am300292v.
    const work = transformCrossrefWork({
      "DOI": "10.1021/am300292v",
      "updated-by": [{ DOI: "10.1021/acsami.9b11759", type: "retraction", label: "Retraction" }],
    });
    expect(work.crossrefEditorial).toEqual({
      incoming: [{ kind: "retracted", doi: "10.1021/acsami.9b11759" }],
      outgoing: [],
    });
  });

  it("cleans up the old false alert only when the outgoing relation identifies the same target", () => {
    const work = transformCrossrefWork({
      "DOI": "10.1021/acsami.9b11759",
      "update-to": [{ DOI: "10.1021/am300292v", type: "retraction" }],
    });
    const userExtra = "Research note: keep this\nEditorial Notice: Correction (10.1234/notice-correcting-the-notice)";
    const before = `${userExtra}\nEditorial Notice: Retracted (10.1021/am300292v)`;
    expect(work.crossrefEditorial?.incoming).toEqual([]);
    expect(mergeCrossrefEditorialExtra(before, work.crossrefEditorial!)).toBe(userExtra);
  });

  it("preserves, orders and deduplicates multiple notices across repeated refreshes", () => {
    const work = transformCrossrefWork({
      "DOI": "10.1234/original",
      "updated-by": [
        { type: "erratum", DOI: "10.1234/erratum(foo)" },
        { type: "expression_of_concern" },
        { type: "retraction", DOI: "10.1234/RETRACTION" },
        { type: "retraction", DOI: "10.1234/original" },
      ],
      "relation": { "is-retracted-by": [{ id: "10.1234/retraction" }] },
    });
    const extra = mergeCrossrefEditorialExtra("Research note: preserve\r\n", work.crossrefEditorial!);
    expect(extra.startsWith("Research note: preserve\r\n\r\n")).toBe(true);
    expect(readEditorialNotices(extra, work.DOI)).toEqual([
      { kind: "retracted", doi: "10.1234/retraction" },
      { kind: "concern" },
      { kind: "correction", doi: "10.1234/erratum(foo)" },
    ]);
    expect(mergeCrossrefEditorialExtra(extra, work.crossrefEditorial!)).toBe(extra);
  });

  it("extracts published preprint DOIs", () => {
    const biorxivWork = {
      DOI: "10.1101/2024.01.01.573822",
      relation: {
        "is-preprint-of": [{ "id-type": "doi", "id": "10.1038/s41586-024-07555-1" }],
      },
    };
    expect(extractCrossrefPublishedDOI(biorxivWork as any)).toBe("10.1038/s41586-024-07555-1");
  });
});
