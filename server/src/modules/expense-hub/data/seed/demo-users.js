// The demo people of the mock HCM fixture (memory mode and tests). What each may do comes from
// Security Administration, as for real employees.
export const DEMO_USERS = [
  {
    personNumber: '1001',
    persona: 'CEO',
    businessUnit: 'AAP',
    scenario: 'Top of the company: no line manager',
  },
  {
    personNumber: '1002',
    persona: 'Finance Manager',
    businessUnit: 'AAP',
    scenario: 'Finance Manager, all business units',
  },
  {
    personNumber: '1003',
    persona: 'HR Manager · AAP/PKG',
    businessUnit: 'AAP',
    scenario: 'HR for AAP and PKG',
  },
  {
    personNumber: '1004',
    persona: 'HR Manager · APP',
    businessUnit: 'APP',
    scenario: 'HR for APP',
  },
  {
    personNumber: '1005',
    persona: 'Accountant · AAP/APP',
    businessUnit: 'AAP',
    scenario: 'Audits claims of AAP and APP',
  },
  {
    personNumber: '1006',
    persona: 'Accountant · PKG',
    businessUnit: 'PKG',
    scenario: 'Audits claims of PKG',
  },
  {
    personNumber: '1007',
    persona: 'Finance AP',
    businessUnit: 'AAP',
    scenario: 'Send to Payables, Quick Pay queue',
  },
  {
    personNumber: '1008',
    persona: 'Petty Cashier',
    businessUnit: 'AAP',
    scenario: 'Cash advances (phase 2)',
  },
  {
    personNumber: '1009',
    persona: 'System Admin',
    businessUnit: 'AAP',
    scenario: 'Setup screens, integration monitor',
  },
  {
    personNumber: '1010',
    persona: 'Line Manager · AAP',
    businessUnit: 'AAP',
    scenario: 'Line manager of 1011 and 1012',
  },
  {
    personNumber: '1011',
    persona: 'Employee · traveller',
    businessUnit: 'AAP',
    scenario: 'GCC + international trips, foreign currency, > SAR 5,000 claims',
  },
  {
    personNumber: '1012',
    persona: 'Employee · Quick Pay',
    businessUnit: 'AAP',
    scenario: 'Has a Quick Pay waiting to be invoiced',
  },
  {
    personNumber: '1013',
    persona: 'Line Manager · PKG',
    businessUnit: 'PKG',
    scenario: 'Line manager of 1014; domestic trip',
  },
  {
    personNumber: '1014',
    persona: 'Employee · no bank',
    businessUnit: 'PKG',
    scenario: 'payee_ok = N → submit blocked (FR-SET-02)',
  },
  {
    personNumber: '1015',
    persona: 'Line Manager · APP',
    businessUnit: 'APP',
    scenario: 'Plant manager, APP',
  },
  {
    personNumber: '1016',
    persona: 'Employee · no manager',
    businessUnit: 'APP',
    scenario: 'No supervisor in HCM',
  },
];
