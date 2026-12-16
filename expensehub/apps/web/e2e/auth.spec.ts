// M2 smoke tests: sign-in (Zamil SSO page + dev quick-login), menus by role, sign-out.
// Local passwords were removed on 2026-12-16 (supersedes D-58).
import { expect, test, type Page } from '@playwright/test';

async function quickLogin(page: Page, name: string) {
  await page.goto('/login');
  await page
    .getByTestId('dev-quick-login')
    .getByRole('button', { name: new RegExp(name) })
    .click();
  await expect(page.getByRole('heading', { level: 1 })).toContainText(name.split(' ')[0]!);
}

const menu = (page: Page) => page.getByRole('navigation', { name: 'Main menu' }).first();

test('a signed-out visitor is sent to sign-in and comes back after', async ({ page }) => {
  await page.goto('/admin/prerequisites');
  await expect(page).toHaveURL(/\/login\?next=%2Fadmin%2Fprerequisites/);
  await expect(page.getByRole('button', { name: 'Sign in with Zamil' })).toBeVisible();
  await expect(page.getByLabel('Password')).toHaveCount(0);
  await page
    .getByTestId('dev-quick-login')
    .getByRole('button', { name: /Yousef Al-Malki/ })
    .click();
  await expect(page.getByRole('heading', { name: 'Prerequisites' })).toBeVisible();
  // FR-SET-02: the two seeded problem cases.
  await expect(page.getByText('Mohammed Al-Shammari')).toBeVisible();
  await expect(page.getByText('Sara Al-Amri')).toBeVisible();
});

test('an employee sees only their own claims', async ({ page }) => {
  await quickLogin(page, 'Ahmed Al-Subaie');
  await expect(menu(page).getByRole('link', { name: 'Expenses' })).toBeVisible();
  await expect(menu(page).getByRole('link', { name: 'Approval inbox' })).toHaveCount(0);
  await expect(menu(page).getByRole('link', { name: 'Setup' })).toHaveCount(0);
  await page.goto('/admin/prerequisites');
  await expect(page.getByText("You don't have access to this page")).toBeVisible();
});

test('the accountant gets approvals and audit; the admin gets setup', async ({ page }) => {
  await quickLogin(page, 'Omar Al-Shehri');
  await expect(menu(page).getByRole('link', { name: 'Audit' })).toBeVisible();
  await expect(menu(page).getByRole('link', { name: 'Approval inbox' })).toBeVisible();
  await expect(menu(page).getByRole('link', { name: 'Setup' })).toHaveCount(0);

  await page.getByRole('button', { name: 'Account' }).click();
  await page.getByRole('menuitem', { name: 'Sign out' }).click();
  await expect(page.getByRole('heading', { name: 'Sign in' })).toBeVisible();
  await expect(page.getByText('Your session ended')).toHaveCount(0);

  await quickLogin(page, 'Yousef Al-Malki');
  await expect(menu(page).getByRole('link', { name: 'Setup' })).toBeVisible();
  await expect(menu(page).getByRole('link', { name: 'System status' })).toBeVisible();
});

test('an employee with missing prerequisites is told who to contact', async ({ page }) => {
  await quickLogin(page, 'Mohammed Al-Shammari');
  await expect(page.getByText('Before you can submit a claim')).toBeVisible();
  await expect(page.getByText('Contact Finance (AP)', { exact: true })).toBeVisible();
});
