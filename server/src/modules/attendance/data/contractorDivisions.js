// The two divisions of XX_CON_EMPLOYEE_INFO. The rows copied to ADW (and the page's lists) hold the
// Oracle Fusion business-unit id, rows from EBS the CI3 code: IBM is AAP BU and Z3P is PKG BU.
export const CONTRACTOR_DIVISION_FORMS = Object.freeze([
  Object.freeze({ id: '300000003618177', code: 'IBM' }),
  Object.freeze({ id: '300000003618190', code: 'Z3P' }),
]);

/** The division a stored or submitted value stands for; undefined for any other text. */
export const contractorDivision = (value) =>
  CONTRACTOR_DIVISION_FORMS.find(({ id, code }) => value === id || value === code);
