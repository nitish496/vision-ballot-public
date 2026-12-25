import type { Page } from '@playwright/test';

/**
 * Every vote-casting / query-raising / voter-lookup flow on the officer and
 * admin pages uses window.prompt()/confirm()/alert() (documented as a
 * deliberate placeholder — see voteguard-api.js header note — until this
 * gets ported to a real component framework). Playwright auto-dismisses
 * native dialogs unless a handler is registered first, so every test that
 * exercises one of these flows needs a scripted sequence of answers.
 *
 * queueDialogs registers a one-shot 'dialog' listener that pops the next
 * answer off `answers` each time a dialog appears, in order. An answer of
 * `null` dismisses the dialog (equivalent to Cancel); any other value
 * accepts it with that string typed into the prompt.
 */
export function queueDialogs(page: Page, answers: (string | null)[]) {
  let i = 0;
  page.on('dialog', async (dialog) => {
    const answer = i < answers.length ? answers[i] : null;
    i++;
    if (answer === null) {
      await dialog.dismiss();
    } else {
      await dialog.accept(answer);
    }
  });
}

export async function loginAsOfficer(page: Page) {
  await page.goto('/officer-auth.html');
  await page.click('#role-officer');
  await page.click('#clean-signin-btn');
  await page.waitForURL('**/officer-booth-dashboard.html');
}

export async function loginAsAdmin(page: Page) {
  await page.goto('/officer-auth.html');
  await page.click('#role-admin');
  await page.click('#clean-signin-btn');
  await page.waitForURL('**/admin-control-center.html');
}
