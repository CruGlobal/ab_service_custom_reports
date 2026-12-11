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
   rowColor,
} from "../../reports/pdf/tlReportsPdf.js";
import {
   calendarMonth,
   fiscalRange,
   emailHtml,
} from "../../reports/tlReportsEmail.js";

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
});
