/**
 * Handler
 * test the interface of the report handler.
 *
 * The old tests here called Handler.init() and expected EMISSINGCONFIG and
 * EDISABLED errors from Handler.fn(). Since the ESM conversion the handler has
 * no .init(), and the controller in ab-utils checks config and "enable"
 * before a handler runs, so those cases are not this handler's job anymore.
 */
import { expect } from "chai";
import Handler from "../../handlers/report.js";

describe("custom_reports: handler", function () {
   it("answers the custom_reports.report key", function () {
      expect(Handler).to.have.property("key", "custom_reports.report");
   });

   it("has a request function", function () {
      expect(Handler.fn).to.be.a("function");
   });

   it("requires a reportKey and accepts optional data", function () {
      expect(Handler.inputValidation).to.deep.include({
         reportKey: { string: true, required: true },
         data: { object: true, required: false },
      });
   });
});
