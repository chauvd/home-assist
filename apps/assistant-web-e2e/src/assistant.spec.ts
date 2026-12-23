import { test, expect } from '@playwright/test';

test.beforeEach(async ({ page }) => {
  await page.route('**/api/**', async (route) => {
    if (route.request().url().endsWith('/health/dependencies')) {
      await route.fulfill({
        json: {
          inference: 'ready',
          inferenceReadiness: 'ready',
          recognition: 'ready',
          synthesis: 'unavailable',
        },
      });
      return;
    }
    await route.abort();
  });
});
test('opens a conversation, preserves it in satellite view and clears it', async ({
  page,
}) => {
  await page.route('**/api/inference/chat', (route) =>
    route.fulfill({
      contentType: 'application/x-ndjson',
      body: '{"type":"delta","text":"Hello "}\n{"type":"delta","text":"there"}\n{"type":"done"}\n',
    }),
  );
  await page.goto('/');
  await expect(page.getByRole('heading', { name: 'Overview' })).toBeVisible();
  await page.getByLabel('Message', { exact: true }).fill('Hello');
  await page.getByRole('button', { name: 'Send message' }).click();
  await expect(page).toHaveURL(/\/assistant$/);
  await expect(page.getByText('Hello there')).toBeVisible();
  await page.getByRole('link', { name: 'Satellite' }).click();
  await expect(page.getByText('Hello there')).toBeVisible();

  await page.getByRole('link', { name: 'Leave satellite' }).click();
  await page.getByRole('link', { name: 'Settings' }).click();
  await page.getByRole('button', { name: 'Clear conversation' }).click();
  await page.getByRole('link', { name: 'Assistant', exact: true }).click();
  await expect(page.getByText('Hello there')).toHaveCount(0);
});
test('enters and exits satellite fullscreen', async ({ page }) => {
  await page.goto('/satellite');
  const enter = page.getByRole('button', { name: 'Enter fullscreen' });
  await enter.click();
  await page.getByRole('button', { name: 'Exit fullscreen' }).click();
  await expect(enter).toBeVisible();
});

test('recovers after loss of connectivity and shows diagnostics', async ({
  page,
}) => {
  let offline = true;
  await page.route('**/api/health/dependencies', (route) =>
    offline ? route.abort() : route.fallback(),
  );
  await page.goto('/admin/diagnostics');
  await expect(page.getByText('API offline')).toBeVisible();
  offline = false;
  await page.getByRole('button', { name: 'Retry now' }).click();
  await expect(page.getByText('API connected')).toBeVisible();
  await expect(page.getByText('unavailable', { exact: true })).toBeVisible();
});
test('only requests media after an explicit test and handles permission denial', async ({
  page,
}) => {
  await page.addInitScript(() => {
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        enumerateDevices: async () => [
          { kind: 'audioinput', deviceId: 'mic', label: 'Mock mic' },
          { kind: 'videoinput', deviceId: 'camera', label: 'Mock camera' },
        ],
        getUserMedia: async () => {
          document.body.dataset.requested = 'yes';
          throw new DOMException('Blocked', 'NotAllowedError');
        },
      },
    });
  });
  await page.goto('/settings/media');
  await page.getByLabel('Microphone', { exact: true }).selectOption('mic');
  await expect(page.locator('body')).not.toHaveAttribute(
    'data-requested',
    'yes',
  );
  await page.getByRole('button', { name: 'Test microphone' }).click();
  await expect(page.getByRole('alert')).toContainText('Permission denied');
  await page.getByRole('link', { name: 'Overview' }).click();
  await expect(page.getByText('Mock mic')).toBeVisible();
  await page.getByRole('link', { name: 'Manage' }).click();
  await page.getByRole('button', { name: 'Preview camera' }).click();
  await expect(page.getByRole('alert')).toContainText('Permission denied');
});
test('stops simulated camera tracks when leaving media settings', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const track = {
      stop() {
        document.body.dataset.stopped = 'yes';
      },
      addEventListener: () => undefined,
    };
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        enumerateDevices: async () => [],
        getUserMedia: async () => ({ getTracks: () => [track] }),
      },
    });
    Object.defineProperty(HTMLMediaElement.prototype, 'srcObject', {
      writable: true,
      value: null,
    });
    HTMLMediaElement.prototype.play = async () => undefined;
  });
  await page.goto('/settings/media');
  await page.getByRole('button', { name: 'Preview camera' }).click();
  await expect(page.getByText('Camera active', { exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Overview' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-stopped', 'yes');
});
test('shows microphone levels and releases simulated audio devices on stop', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const track = Object.assign(new EventTarget(), {
      stop() {
        document.body.dataset.stopped = 'yes';
      },
    });
    Object.defineProperty(navigator, 'mediaDevices', {
      value: {
        enumerateDevices: async () => [
          { kind: 'audiooutput', label: 'Test speaker', deviceId: 'speaker' },
        ],
        getUserMedia: async () => ({ getTracks: () => [track] }),
      },
    });
    class TestAudio {
      currentTime = 0;
      async setSinkId(id: string) {
        document.body.dataset.output = id;
      }
      async resume() {
        return undefined;
      }
      async close() {
        document.body.dataset.closed = 'yes';
      }
      createAnalyser() {
        return {
          fftSize: 128,
          getByteTimeDomainData: (data: Uint8Array) => data.fill(192),
        };
      }
      createMediaStreamSource() {
        return { connect: () => undefined };
      }
      createGain() {
        return {
          connect: () => undefined,
          gain: {
            setValueAtTime: () => undefined,
            linearRampToValueAtTime: () => undefined,
          },
        };
      }
      createOscillator() {
        return {
          connect: (gain: unknown) => gain,
          start: () => undefined,
          stop: () => undefined,
        };
      }
    }
    Object.defineProperty(window, 'AudioContext', { value: TestAudio });
  });
  await page.goto('/settings/media');
  await page.getByRole('button', { name: 'Test microphone' }).click();
  await expect(
    page.getByText('Microphone active', { exact: true }),
  ).toBeVisible();
  await expect(page.getByLabel('Microphone level')).toHaveJSProperty(
    'value',
    0.5,
  );
  await page.getByRole('button', { name: 'Stop test' }).click();
  await expect(page.locator('body')).toHaveAttribute('data-stopped', 'yes');
  await expect(page.locator('body')).toHaveAttribute('data-closed', 'yes');
  await page.getByLabel('Speaker', { exact: true }).selectOption('speaker');
  await page.getByRole('button', { name: 'Play test tone' }).click();
  await expect(page.getByText('Speaker active', { exact: true })).toBeVisible();
  await expect(page.locator('body')).toHaveAttribute('data-output', 'speaker');
  await page.getByRole('button', { name: 'Stop test' }).click();
  await expect(page.getByText('Speaker active', { exact: true })).toHaveCount(
    0,
  );
});
test('mobile navigation uses the menu and supports keyboard dismissal', async ({
  page,
}) => {
  await page.setViewportSize({ width: 375, height: 760 });
  await page.goto('/');
  const menu = page.getByRole('button', { name: 'Menu', exact: true });
  await menu.click();
  await expect(page.getByRole('navigation')).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('navigation')).toBeHidden();
  await menu.click();
  await page.getByRole('link', { name: 'Assistant', exact: true }).click();
  await expect(page).toHaveURL(/\/assistant$/);
});

test('requires a one-time code and returns to pairing after logout', async ({
  page,
}) => {
  await page.route('**/api/browser/auth', (route) =>
    route.fulfill({ json: { mode: 'local' } }),
  );
  let paired = false;
  await page.route('**/api/health/dependencies', (route) =>
    paired ? route.fallback() : route.fulfill({ status: 401 }),
  );
  await page.route('**/api/browser/pair', (route) => {
    paired = route.request().postDataJSON().code === 'a'.repeat(32);
    return route.fulfill({ status: paired ? 200 : 401 });
  });
  await page.route('**/api/browser/logout', (route) => {
    paired = false;
    return route.fulfill({ status: 200 });
  });
  await page.goto('/');
  const code = page.getByLabel('One-time code');
  await code.fill('wrong');
  await page.getByRole('button', { name: 'Pair browser' }).click();
  await expect(page.getByRole('alert')).toContainText('Pairing failed');
  await expect(code).toHaveValue('');
  await code.fill('a'.repeat(32));
  await page.getByRole('button', { name: 'Pair browser' }).click();
  await expect(page.getByText('API connected')).toBeVisible();
  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('button', { name: 'Sign out' }).click();
  await expect(code).toBeVisible();
  expect(paired).toBe(false);
});

test('offers Home Assistant login without asking for a credential', async ({
  page,
}) => {
  await page.route('**/api/health/dependencies', (r) =>
    r.fulfill({ status: 401 }),
  );
  await page.route('**/api/browser/auth', (r) =>
    r.fulfill({ json: { mode: 'home-assistant' } }),
  );
  await page.route('**/api/browser/login', (r) =>
    r.fulfill({
      json: { url: 'http://127.0.0.1:9812/auth/authorize?state=test' },
    }),
  );
  await page.route('http://127.0.0.1:9812/auth/authorize**', (r) =>
    r.fulfill({
      contentType: 'text/html',
      body: '<h1>Simulated Home Assistant</h1>',
    }),
  );
  await page.goto('/satellite?satellite=office');
  await expect(page.getByText('One-time code')).toHaveCount(0);
  await page.getByLabel('Enable local voice for this session').check();
  const sent = page.waitForRequest('**/api/browser/login');
  await page
    .getByRole('button', { name: 'Continue with Home Assistant' })
    .click();
  expect((await sent).postDataJSON()).toEqual({
    id: 'office',
    satellite: true,
    speech: true,
  });
  await expect(
    page.getByRole('heading', { name: 'Simulated Home Assistant' }),
  ).toBeVisible();
});

test('reviews and deletes saved notes without clearing chat history', async ({
  page,
}) => {
  const entry = {
    id: '8de6ac92-e324-4faa-bed8-1b2974434165',
    created: '2026-01-01T12:00:00.000Z',
    expires: '2026-03-31T12:00:00.000Z',
  };
  let saved = false;
  let order = 'name';
  await page.route('**/api/browser/profile', async (route) => {
    const input = route.request().postDataJSON();
    if (input.action === 'order') order = input.value;
    if (input.action === 'remember') saved = true;
    if (input.action === 'forget' && input.id === entry.id) saved = false;
    await route.fulfill({
      json: {
        order,
        memory: saved
          ? [{ ...entry, message: 'I prefer tea', reply: null }]
          : [],
        history: [
          { ...entry, message: 'Earlier question', reply: 'Earlier answer' },
        ],
      },
    });
  });
  await page.goto('/settings');
  await page.getByRole('button', { name: 'Review my data' }).click();
  await page.getByLabel('Light list order').selectOption('on-first');
  await expect(page.getByLabel('Light list order')).toHaveValue('on-first');
  await page.getByLabel('New memory').fill('I prefer tea');
  await page.getByRole('button', { name: 'Remember', exact: true }).click();
  await expect(page.getByText('I prefer tea', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Forget', exact: true }).click();
  await expect(page.getByText('I prefer tea', { exact: true })).toHaveCount(0);
  await expect(page.getByText('Earlier answer')).toBeVisible();
});
