/**
 * tlReportsPdf
 * Build the PDF files that are emailed to Team Leaders when a fiscal month
 * is closed: "Team Monthly Report" and "Budget vs. Actual".
 *
 * Both builders take the data the web reports already prepare
 * (team-monthly.js and budget-vs-expense.js prepareData()) so the PDF shows
 * the same numbers as the screen.
 */
import path from "path";
import { fileURLToPath } from "url";
import { createRequire } from "module";
import utils from "../_utils.js";

const require = createRequire(import.meta.url);
const pdfmake = require("pdfmake");
const Roboto = require("pdfmake/fonts/Roboto");

const __dirname = path.dirname(fileURLToPath(import.meta.url));

// Roboto (what the reports use on screen) has no Chinese glyphs, and
// pdfmake can not fall back to another font by itself. So every text run
// that holds Chinese characters is set in Noto Sans SC instead.
const CJK = /[⺀-鿿豈-﫿＀-￯]/;

// The reports load nothing from outside: no URLs at all, and only font files
// from disk.
const FONT_DIRS = [
   path.dirname(Roboto.Roboto.normal),
   path.join(__dirname, "..", "fonts"),
];
pdfmake.setUrlAccessPolicy(() => false);
pdfmake.setLocalAccessPolicy((file) =>
   FONT_DIRS.some((dir) => path.resolve(file).startsWith(dir + path.sep)),
);

pdfmake.addFonts(Roboto);
pdfmake.addFonts({
   NotoSansSC: {
      normal: path.join(__dirname, "..", "fonts", "NotoSansSC-Regular.otf"),
      bold: path.join(__dirname, "..", "fonts", "NotoSansSC-Regular.otf"),
      italics: path.join(__dirname, "..", "fonts", "NotoSansSC-Regular.otf"),
      bolditalics: path.join(
         __dirname,
         "..",
         "fonts",
         "NotoSansSC-Regular.otf",
      ),
   },
});

/**
 * @function txt
 * A text node that picks a font that can draw its characters.
 * @param {string} value
 * @param {object} [style] extra pdfmake properties
 * @return {object}
 */
function txt(value, style = {}) {
   const text = value == null ? "" : String(value);
   const node = { text, ...style };
   if (CJK.test(text)) node.font = "NotoSansSC";
   return node;
}

function money(value) {
   return utils.valueFormat(value ?? 0) ?? "0.00";
}

// Same rule as the web page: 0 when either side is 0.
function percent(part, whole) {
   return `${money(part && whole ? (part / whole) * 100 : 0)} %`;
}

function header(title, subtitle, tlName) {
   return [
      txt(title, { style: "title" }),
      txt(subtitle, { style: "subtitle" }),
      txt(`Team Leader: ${tlName ?? ""}`, { style: "meta" }),
   ];
}

function footer(generatedAt) {
   return (currentPage, pageCount) => ({
      columns: [
         txt(`Generated ${generatedAt}`, { style: "footer" }),
         txt(`${currentPage} / ${pageCount}`, {
            style: "footer",
            alignment: "right",
         }),
      ],
      margin: [40, 10, 40, 0],
   });
}

const STYLES = {
   title: { fontSize: 18, bold: true, margin: [0, 0, 0, 4] },
   subtitle: { fontSize: 12, color: "#475466", margin: [0, 0, 0, 2] },
   meta: { fontSize: 10, color: "#475466", margin: [0, 0, 0, 12] },
   th: { bold: true, fillColor: "#D3D3D3" },
   team: { bold: true, fontSize: 11, fillColor: "#C9DAF8" },
   section: { bold: true, fillColor: "#F0F0F0" },
   summary: { fontSize: 10, margin: [0, 0, 0, 10] },
   total: { bold: true },
   footer: { fontSize: 8, color: "#888888" },
};

function createBuffer(docDefinition) {
   return pdfmake.createPdf(docDefinition).getBuffer();
}

function today() {
   return new Date().toISOString().slice(0, 10);
}

function sortNames(names) {
   return names.sort((a, b) =>
      (a ?? "").toLowerCase().localeCompare((b ?? "").toLowerCase()),
   );
}

export function teamLabel(name) {
   return `Ministry Team: ${name}`;
}

// A table row that spans all columns and names the team of the RCs below it.
function teamRow(name, colCount) {
   return [
      txt(teamLabel(name), { colSpan: colCount, style: "team" }),
      ...Array(colCount - 1).fill(""),
   ];
}

// [{ name, <key>: { RC: ... } }]: the teams in the order given, each with
// its RCs sorted by name. Teams with no RCs are left out. Without a teams
// list, all RCs are one group with no team name (no team row).
function groupsOf(teams, key, single) {
   const list = teams ?? [{ name: null, [key]: single }];
   return list
      .map((t) => ({
         name: t.name,
         data: t[key] ?? {},
         rcNames: sortNames(Object.keys(t[key] ?? {})),
      }))
      .filter((g) => g.rcNames.length);
}

function detailRows(title, list) {
   const rows = [[txt(title, { colSpan: 3, style: "section" }), "", ""]];
   (list ?? []).forEach((je) => {
      rows.push([
         txt(je._dateFormat ?? ""),
         txt(je.description ?? ""),
         txt(money(je.debit || je.credit), { alignment: "right" }),
      ]);
   });
   return rows;
}

/**
 * @function buildTeamMonthlyPdf
 * @param {object} opts  see teamMonthlyDoc()
 * @return {Promise<Buffer>}
 */
export function buildTeamMonthlyPdf(opts) {
   return createBuffer(teamMonthlyDoc(opts));
}

/**
 * @function teamMonthlyDoc
 * The pdfmake document of the Team Monthly PDF.
 * @param {object} opts
 * @param {string} opts.month   the closed month as a calendar month, ex "2025/01"
 * @param {string} opts.tlName  the Team Leader's display name
 * @param {object} opts.rcs     data.rcs of team-monthly.js:
 *                              { RC: { begin, income, expense, transfers, end,
 *                                      details?: { expenses, income,
 *                                                  transfers } } }
 *                              Used when opts.teams is not given.
 * @param {object[]} [opts.teams] [{ name, rcs }] one entry per Ministry Team,
 *                              in the order to show. Each team's name is shown
 *                              above its RCs.
 * @param {string} [opts.generatedAt]
 * @return {object}
 */
export function teamMonthlyDoc({ month, tlName, rcs, teams, generatedAt }) {
   const groups = groupsOf(teams, "rcs", rcs);

   const summary = [];
   groups.forEach((g) => {
      if (g.name != null) summary.push(teamRow(g.name, 6));
      g.rcNames.forEach((rcName) => {
         summary.push([
            txt(rcName),
            ...["begin", "income", "expense", "transfers", "end"].map((k) =>
               txt(money(g.data[rcName]?.[k]), { alignment: "right" }),
            ),
         ]);
      });
   });
   if (!summary.length) {
      summary.push([
         txt("No data", { colSpan: 6, color: "#888888" }),
         "",
         "",
         "",
         "",
         "",
      ]);
   }

   const details = [];
   groups.forEach((g) => {
      g.rcNames.forEach((rcName) => {
         const d = g.data[rcName]?.details;
         if (!d) return;
         details.push({
            table: {
               headerRows: g.name != null ? 2 : 1,
               widths: [70, "*", 90],
               body: [
                  ...(g.name != null ? [teamRow(g.name, 3)] : []),
                  [txt(rcName, { colSpan: 3, style: "th" }), "", ""],
                  ...detailRows("Expenses", d.expenses),
                  ...detailRows("Income", d.income),
                  ...detailRows("Transfers", d.transfers),
               ],
            },
            layout: "lightHorizontalLines",
            margin: [0, 12, 0, 0],
         });
      });
   });

   return {
      info: { title: `Team Monthly Report ${month}` },
      pageMargins: [40, 40, 40, 50],
      defaultStyle: { font: "Roboto", fontSize: 9 },
      styles: STYLES,
      footer: footer(generatedAt ?? today()),
      content: [
         ...header("Team Monthly Report", `FY Period: ${month}`, tlName),
         {
            table: {
               headerRows: 1,
               widths: ["*", 70, 65, 65, 65, 70],
               body: [
                  [
                     txt("Responsibility Centre", { style: "th" }),
                     txt("Beginning Balance", {
                        style: "th",
                        alignment: "right",
                     }),
                     txt("Income", { style: "th", alignment: "right" }),
                     txt("Expense", { style: "th", alignment: "right" }),
                     txt("Transfers", { style: "th", alignment: "right" }),
                     txt("Ending Balance", { style: "th", alignment: "right" }),
                  ],
                  ...summary,
               ],
            },
            layout: "lightHorizontalLines",
         },
         ...details,
      ],
   };
}

// Same rule and colors as the web page (budget-vs-expense.ejs): red when the
// actual expense is over 100% of the budget, yellow when under 20% (a project
// with no budget is 0%, so yellow too).
const ROW_COLORS = {
   red: { fillColor: "#e35151", color: "#ffffff" },
   yellow: { fillColor: "#f5f360" },
};
const COLOR_ORDER = { red: 0, yellow: 1, none: 2 };

export const BUDGET_SUMMARY =
   "下面是截止本月的预算和实际支出报告，标红的项目为支出高于预算100%，标黄的项目为支出低于预算20%";

export function rowColor(actual, budget) {
   const ratio = actual && budget ? (actual / budget) * 100 : 0;
   if (ratio > 100) return "red";
   if (ratio < 20) return "yellow";
   return "none";
}

/**
 * @function buildBudgetVsExpensePdf
 * @param {object} opts  see budgetVsExpenseDoc()
 * @return {Promise<Buffer>}
 */
export function buildBudgetVsExpensePdf(opts) {
   return createBuffer(budgetVsExpenseDoc(opts));
}

/**
 * @function budgetVsExpenseDoc
 * The pdfmake document of the Budget vs. Actual PDF.
 * Rows are sorted red first, then yellow, then the rest (by project number
 * inside each color).
 * @param {object} opts
 * @param {string} opts.fyYear    ex "FY25"
 * @param {string} opts.range     the months the actuals cover, as calendar
 *                                months, ex "2024/07 - 2025/01"
 * @param {string} opts.tlName
 * @param {object} opts.rcInfos   data.rc_infos of budget-vs-expense.js:
 *                                { RC: { total_budget_amount,
 *                                        total_actual_expense,
 *                                        <project number>: { project_name,
 *                                           budget_amount, actual_expense } } }
 *                                Used when opts.teams is not given.
 * @param {object[]} [opts.teams] [{ name, rcInfos }] one entry per Ministry
 *                                Team, in the order to show. Each team's name
 *                                is shown above its RCs. Budgets and
 *                                expenses are grouped by the team on each
 *                                project, so one RC can show under two teams,
 *                                each with its own projects. Every section
 *                                adds to the grand total (no project is in
 *                                two teams, so nothing counts twice).
 * @param {string} [opts.generatedAt]
 * @return {object}
 */
export function budgetVsExpenseDoc({
   fyYear,
   range,
   tlName,
   rcInfos,
   teams,
   generatedAt,
}) {
   const body = [
      [
         txt("Project", { style: "th" }),
         txt("Name", { style: "th" }),
         txt("Budget", { style: "th", alignment: "right" }),
         txt("Actual", { style: "th", alignment: "right" }),
         txt("Actual / Budget", { style: "th", alignment: "right" }),
      ],
   ];

   let totalBudget = 0;
   let totalActual = 0;

   const groups = groupsOf(teams, "rcInfos", rcInfos);

   groups.forEach((g) => {
      if (g.name != null) body.push(teamRow(g.name, 5));
      g.rcNames.forEach((rcName) => addRc(rcName, g.data[rcName]));
   });

   function addRc(rcName, rc) {
      body.push([
         txt(rcName, { colSpan: 5, bold: true, fillColor: "#F0F0F0" }),
         "",
         "",
         "",
         "",
      ]);
      Object.keys(rc)
         .filter(
            (k) => k != "total_budget_amount" && k != "total_actual_expense",
         )
         .map((projectNumber) => {
            const p = rc[projectNumber];
            return {
               projectNumber,
               p,
               color: rowColor(p.actual_expense, p.budget_amount),
            };
         })
         .sort(
            (a, b) =>
               COLOR_ORDER[a.color] - COLOR_ORDER[b.color] ||
               a.projectNumber.localeCompare(b.projectNumber),
         )
         .forEach(({ projectNumber, p, color }) => {
            const style = ROW_COLORS[color] ?? {};
            body.push([
               txt(projectNumber, style),
               txt(p.project_name, style),
               txt(money(p.budget_amount), { ...style, alignment: "right" }),
               txt(money(p.actual_expense), { ...style, alignment: "right" }),
               txt(percent(p.actual_expense, p.budget_amount), {
                  ...style,
                  alignment: "right",
               }),
            ]);
         });
      body.push([
         txt(`Total ${rcName}`, { colSpan: 2, style: "total" }),
         "",
         txt(money(rc.total_budget_amount), {
            style: "total",
            alignment: "right",
         }),
         txt(money(rc.total_actual_expense), {
            style: "total",
            alignment: "right",
         }),
         txt(percent(rc.total_actual_expense, rc.total_budget_amount), {
            style: "total",
            alignment: "right",
         }),
      ]);
      totalBudget += rc.total_budget_amount ?? 0;
      totalActual += rc.total_actual_expense ?? 0;
   }

   if (!groups.length) {
      body.push([
         txt("No data", { colSpan: 5, color: "#888888" }),
         "",
         "",
         "",
         "",
      ]);
   }

   body.push([
      txt("Grand total", { colSpan: 2, style: "total" }),
      "",
      txt(money(totalBudget), { style: "total", alignment: "right" }),
      txt(money(totalActual), { style: "total", alignment: "right" }),
      txt(percent(totalActual, totalBudget), {
         style: "total",
         alignment: "right",
      }),
   ]);

   return {
      info: { title: `Budget vs. Actual ${fyYear}` },
      pageMargins: [40, 40, 40, 50],
      defaultStyle: { font: "Roboto", fontSize: 9 },
      styles: STYLES,
      footer: footer(generatedAt ?? today()),
      content: [
         txt(BUDGET_SUMMARY, { style: "summary" }),
         ...header("Budget vs. Actual", `${fyYear}: ${range ?? ""}`, tlName),
         {
            table: {
               headerRows: 1,
               widths: [60, "*", 70, 70, 75],
               body,
            },
            layout: "lightHorizontalLines",
         },
      ],
   };
}

export default { buildTeamMonthlyPdf, buildBudgetVsExpensePdf };
