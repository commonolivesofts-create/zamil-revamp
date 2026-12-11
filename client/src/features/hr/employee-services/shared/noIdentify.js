// Switches off the recruitment loader's demo user identification for employee-services screens.
// Kept in a module with no imports: the forms that only need this would otherwise download the
// whole employee-services service (useEmployeeServicesUser.js imports it).
export const NO_IDENTIFY = () => {}
