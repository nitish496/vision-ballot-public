import PDFDocument from "pdfkit";
import type { ResultsPayload } from "./results.service";

function csvCell(value: string | number): string {
  const s = String(value);
  // Guard against CSV injection / broken columns from names containing
  // commas, quotes, or newlines — the same "don't crash on unexpected
  // input" discipline as the API layer, applied to file generation too.
  if (/[",\n]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

function winnerLabel(winner: Extract<ResultsPayload, { available: true }>["winner"]): string {
  if (winner.state === "WINNER") return winner.name;
  if (winner.state === "TIE") return `TIE (${winner.candidates.map((c) => c.name).join(", ")})`;
  return "No votes cast";
}

// Spec section 24: aggregate election information only — never individual
// voter choices.
export const exportService = {
  toCsv(results: Extract<ResultsPayload, { available: true }>): string {
    const rows: string[][] = [
      ["Field", "Value"],
      ["Election", results.election.name],
      ["Constituency", results.constituency.name],
      ["Total Registered Voters", String(results.totalRegisteredVoters)],
      ["Total Votes", String(results.totalVotes)],
      ["Turnout", `${results.turnoutPercentage}%`],
      ["Winner", winnerLabel(results.winner)],
      ["Generated At", new Date().toISOString()],
      [],
      ["Candidate", "Vote Count"],
      ...results.candidateTotals.map((c) => [c.name, String(c.votes)]),
    ];

    return rows.map((row) => row.map(csvCell).join(",")).join("\n");
  },

  // A real, readable PDF summary (pdfkit — pure JS, no external binary).
  toPdf(results: Extract<ResultsPayload, { available: true }>): Promise<Buffer> {
    return new Promise((resolve, reject) => {
      const doc = new PDFDocument({ margin: 50 });
      const chunks: Buffer[] = [];
      doc.on("data", (chunk) => chunks.push(chunk));
      doc.on("end", () => resolve(Buffer.concat(chunks)));
      doc.on("error", reject);

      doc.fontSize(18).text("Vision Ballot — Election Result Summary", { underline: true });
      doc.moveDown();
      doc.fontSize(11);
      doc.text(`Election: ${results.election.name}`);
      doc.text(`Constituency: ${results.constituency.name}`);
      doc.text(
        `Closed: ${results.election.closeTime ? new Date(results.election.closeTime).toISOString() : "n/a"}`
      );
      doc.moveDown();
      doc.text(`Total Registered Voters: ${results.totalRegisteredVoters}`);
      doc.text(`Total Votes Cast: ${results.totalVotes}`);
      doc.text(`Turnout: ${results.turnoutPercentage}%`);
      doc.moveDown();

      doc.fontSize(13).text("Candidate Results", { underline: true });
      doc.fontSize(11);
      [...results.candidateTotals]
        .sort((a, b) => b.votes - a.votes)
        .forEach((c) => doc.text(`${c.name} (${c.symbol}): ${c.votes} votes`));
      doc.moveDown();

      doc.fontSize(13).text("Winner", { underline: true });
      doc.fontSize(11).text(winnerLabel(results.winner));
      doc.moveDown();

      doc.fontSize(13).text("Booth-wise Turnout", { underline: true });
      doc.fontSize(11);
      results.boothTotals.forEach((b) => doc.text(`${b.name} (${b.boothCode}): ${b.votes} votes`));
      doc.moveDown();

      doc.fontSize(9).fillColor("gray").text(`Generated: ${new Date().toISOString()}`);
      doc.text("This is an academic prototype. Data is fictional/demo data.");

      doc.end();
    });
  },
};
