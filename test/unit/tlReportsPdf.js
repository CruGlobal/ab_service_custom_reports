/**
 * tlReportsPdf
 * The PDF builders and text helpers used for the Team Leader report email.
 */
import { expect } from "chai";
import fs from "fs";
import path from "path";
import {
   buildTeamMonthlyPdf,
   buildBudgetVsExpensePdf,
   teamMonthlyDoc,
   budgetVsExpenseDoc,
   teamLabel,
   rowColor,
} from "../../reports/pdf/tlReportsPdf.js";
import {
   calendarMonth,
   fiscalRange,
   emailHtml,
   teamGroups,
} from "../../reports/tlReportsEmail.js";

// The text of every cell in a pdfmake table body, row by row.
function cellTexts(body) {
   return body.map((row) => row.map((cell) => cell?.text ?? ""));
}

const RC = (name) => ({
   name,
   begin: 100,
   income: 10,
   expense: 5,
   transfers: 0,
   end: 105,
});

function isPdf(buffer) {
   return (
      Buffer.isBuffer(buffer) && buffer.subarray(0, 5).toString() == "%PDF-"
   );
}

// Set TL_PDF_OUT=<folder> to keep the files and look at them.
function keep(name, buffer) {
   const dir = process.env.TL_PDF_OUT;
   if (!dir) return;
   fs.writeFileSync(path.join(dir, name), buffer);
}

describe("custom_reports: tlReportsEmail text", function () {
   it("shows a fiscal month as a calendar month", function () {
      expect(calendarMonth("FY26 M07")).to.equal("2026/01");
      expect(calendarMonth("FY25 M07")).to.equal("2025/01");
      expect(calendarMonth("FY26 M01")).to.equal("2025/07");
      expect(calendarMonth("FY25 M12")).to.equal("2025/06");
   });

   it("shows the fiscal year range up to the closed month", function () {
      expect(fiscalRange("FY26 M07")).to.equal("2025/07 - 2026/01");
      expect(fiscalRange("FY26 M01")).to.equal("2025/07 - 2025/07");
   });

   it("names the Team Monthly report and the calendar month", function () {
      const html = emailHtml("2026/01");
      expect(html).to.include("财务月 2026/01 已关月");
      expect(html).to.include("团队月度收支报告");
      expect(html).to.not.include("RC 余额报告");
   });
});

describe("custom_reports: tlReportsPdf", function () {
   this.timeout(20000);

   it("colors rows like the web page", function () {
      expect(rowColor(150, 100)).to.equal("red");
      expect(rowColor(10, 100)).to.equal("yellow");
      expect(rowColor(50, 100)).to.equal("none");
      expect(rowColor(100, 100)).to.equal("none");
      expect(rowColor(20, 100)).to.equal("none");
      // no budget: 0 %, so yellow (same as the web page)
      expect(rowColor(500, 0)).to.equal("yellow");
   });

   it("builds the Team Monthly PDF, Chinese text included", async function () {
      const buffer = await buildTeamMonthlyPdf({
         month: "2026/01",
         tlName: "王小明 (Test TL)",
         rcs: {
            "06 : Q100-GSM Fund": {
               name: "06 : Q100-GSM Fund",
               begin: 194919.24,
               income: 485.8,
               expense: 18117.33,
               transfers: 0,
               end: 177287.71,
               details: {
                  expenses: [
                     {
                        _dateFormat: "02/12/2025",
                        description: "Serena/探访喜悦帮",
                        debit: 943,
                     },
                  ],
                  income: [],
                  transfers: [],
               },
            },
            "11 : Q100-GSM Lifecare": {
               name: "11 : Q100-GSM Lifecare",
               begin: 13444.23,
               income: 0,
               expense: 0,
               transfers: 0,
               end: 13444.23,
            },
         },
         generatedAt: "2026-12-11",
      });
      expect(isPdf(buffer)).to.equal(true);
      keep("Team-Monthly-2026-01.pdf", buffer);
   });

   it("builds the Team Monthly PDF with no rows", async function () {
      const buffer = await buildTeamMonthlyPdf({
         month: "2026/01",
         tlName: "Test TL",
         rcs: {},
      });
      expect(isPdf(buffer)).to.equal(true);
   });

   it("builds the Budget vs. Actual PDF", async function () {
      const buffer = await buildBudgetVsExpensePdf({
         fyYear: "FY26",
         range: "2025/07 - 2026/01",
         tlName: "王小明 (Test TL)",
         rcInfos: {
            "TEST RC": {
               total_budget_amount: 13000,
               total_actual_expense: 13700.25,
               "P-001": {
                  project_name: "Summer camp 夏令营",
                  budget_amount: 6000,
                  actual_expense: 5000.25,
               },
               "P-002": {
                  project_name: "Training",
                  budget_amount: 4000,
                  actual_expense: 200,
               },
               "P-003": {
                  project_name: "Over budget",
                  budget_amount: 3000,
                  actual_expense: 8000,
               },
               "P-004": {
                  project_name: "No budget",
                  budget_amount: 0,
                  actual_expense: 500,
               },
            },
         },
         generatedAt: "2026-12-11",
      });
      expect(isPdf(buffer)).to.equal(true);
      keep("Budget-vs-Actual-2026-01.pdf", buffer);
   });

   it("shows each team's name above its RCs (Team Monthly)", async function () {
      const teams = [
         {
            name: "麦田禾场",
            rcs: {
               "Q4GZ-B": RC("Q4GZ-B"),
               "Q4GZ-A": {
                  ...RC("Q4GZ-A"),
                  details: {
                     expenses: [{ _dateFormat: "01/12/2024", debit: 5 }],
                     income: [],
                     transfers: [],
                  },
               },
            },
         },
         { name: "Empty team", rcs: {} },
         { name: "广州城光", rcs: { "Q3MT-C": RC("Q3MT-C") } },
      ];
      const doc = teamMonthlyDoc({ month: "2024/12", tlName: "TL", teams });
      const summary = cellTexts(doc.content[3].table.body).map((r) => r[0]);
      expect(summary).to.deep.equal([
         "Responsibility Centre",
         teamLabel("麦田禾场"),
         "Q4GZ-A",
         "Q4GZ-B",
         teamLabel("广州城光"),
         "Q3MT-C",
      ]);
      // the detail table has the team row above the RC row
      const detail = cellTexts(doc.content[4].table.body).map((r) => r[0]);
      expect(detail.slice(0, 2)).to.deep.equal([
         teamLabel("麦田禾场"),
         "Q4GZ-A",
      ]);
      expect(doc.content[4].table.headerRows).to.equal(2);
      expect(doc.content).to.have.length(5);

      const buffer = await buildTeamMonthlyPdf({
         month: "2024/12",
         tlName: "TL",
         teams,
      });
      expect(isPdf(buffer)).to.equal(true);
      keep("Team-Monthly-teams.pdf", buffer);
   });

   it("shows no team row when no teams are given", function () {
      const doc = teamMonthlyDoc({
         month: "2024/12",
         tlName: "TL",
         rcs: { "Q4GZ-A": RC("Q4GZ-A") },
      });
      const summary = cellTexts(doc.content[3].table.body).map((r) => r[0]);
      expect(summary).to.deep.equal(["Responsibility Centre", "Q4GZ-A"]);
   });

   it("shows each team's name above its RCs (Budget vs. Actual)", async function () {
      // RC-1 has projects of both teams, so it shows under each team with
      // that team's projects only (like on production).
      const teams = [
         {
            name: "麦田禾场",
            rcInfos: {
               "RC-1": {
                  total_budget_amount: 1000,
                  total_actual_expense: 500,
                  "P-1": {
                     project_name: "Team A project",
                     budget_amount: 1000,
                     actual_expense: 500,
                  },
               },
            },
         },
         {
            name: "广州城光",
            rcInfos: {
               "RC-1": {
                  total_budget_amount: 100,
                  total_actual_expense: 50,
                  "P-9": {
                     project_name: "Team B project",
                     budget_amount: 100,
                     actual_expense: 50,
                  },
               },
               "RC-2": {
                  total_budget_amount: 200,
                  total_actual_expense: 300,
                  "P-2": {
                     project_name: "Other",
                     budget_amount: 200,
                     actual_expense: 300,
                  },
               },
            },
         },
      ];
      const doc = budgetVsExpenseDoc({
         fyYear: "FY25",
         range: "2024/07 - 2024/12",
         tlName: "TL",
         teams,
      });
      const rows = cellTexts(doc.content[4].table.body);
      expect(rows.map((r) => r[0])).to.deep.equal([
         "Project",
         teamLabel("麦田禾场"),
         "RC-1",
         "P-1",
         "Total RC-1",
         teamLabel("广州城光"),
         "RC-1",
         "P-9",
         "Total RC-1",
         "RC-2",
         "P-2",
         "Total RC-2",
         "Grand total",
      ]);
      // every section adds to the grand total: 1000 + 100 + 200, 500 + 50 + 300
      const grand = rows[rows.length - 1];
      expect(grand[2]).to.equal("1,300.00");
      expect(grand[3]).to.equal("850.00");

      const buffer = await buildBudgetVsExpensePdf({
         fyYear: "FY25",
         range: "2024/07 - 2024/12",
         tlName: "TL",
         teams,
      });
      expect(isPdf(buffer)).to.equal(true);
      keep("Budget-vs-Actual-teams.pdf", buffer);
   });

   it("keeps one entry per team for the email", function () {
      const groups = teamGroups(
         ["A", "B"],
         [{ rcs: { X: 1 } }, null],
         "rcs",
         "rcs",
      );
      expect(groups).to.deep.equal([
         { name: "A", rcs: { X: 1 } },
         { name: "B", rcs: {} },
      ]);
   });
});
