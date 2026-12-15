// One shared formatter. number.toLocaleString("en-US", {...}) builds a new
// formatter on every call, which is slow when a report formats many numbers.
// Same locale and options, so the output is the same.
const numberFormat = new Intl.NumberFormat("en-US", {
   minimumFractionDigits: 2,
   maximumFractionDigits: 2,
});

export default {
   valueFormat: (number) => {
      if (number == null) return;
      if (typeof number == "number") return numberFormat.format(number);
      else if (!number.toLocaleString) number = parseFloat(number);

      return number.toLocaleString("en-US", {
         minimumFractionDigits: 2,
         maximumFractionDigits: 2,
      });
   },

   /**
    * @function convertFYtoDate
    * Convert FY period to the calendar date
    *
    * @param {string} fyPeriod - FY## M##
    * @returns
    */
   convertFYtoDate: function (fyPeriod) {
      if (!fyPeriod) return;

      const fyVals = fyPeriod.toString().split(" ");
      if (fyVals.length < 2) return;

      const fyYear = parseInt(fyVals[0].replace("FY", ""));
      const fyMonth = parseInt(fyVals[1].replace("M", ""));

      // Year
      let year = "20";
      if (fyMonth <= 6) {
         year += fyYear - 1;
      } else {
         year += fyYear;
      }

      // Month
      let month = "";
      if (fyMonth <= 6) month = fyMonth + 6;
      else month = fyMonth - 6;

      month = month.toString().length == 1 ? `0${month}` : month;

      return `${year}/${month}`;
   },

   getData: async (req, objectID, cond = {}) => {
      try {
         const results = await req.serviceRequest("appbuilder.model-get", {
            objectID,
            cond,
         });
         return results?.data ?? [];
      } catch (err) {
         req.notify.developer(err, {
            context: "Custom reports utils.getData > appbuilder.model-get",
            jobData: { objectID, cond },
         });
         return [];
      }
   },
};
