/** Payroll routes: pay rules, pay slips, advances and the team recap. The handlers live in `payroll-*.ts`. */
import type { Handler } from './auth';
import { advanceHandlers } from './payroll-advances';
import { teamRecapHandlers } from './payroll-recap';
import { payRuleHandlers } from './payroll-rules';
import { payslipHandlers } from './payroll-slips';
import type { StoreDeps } from './store-scope';

export function payrollHandlers(deps: StoreDeps): Record<string, Handler> {
  return {
    ...payRuleHandlers(deps),
    ...payslipHandlers(deps),
    ...advanceHandlers(deps),
    ...teamRecapHandlers(deps),
  };
}
