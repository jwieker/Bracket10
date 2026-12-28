import fs from 'node:fs';
import vm from 'node:vm';
import { describe, expect, test, vi } from 'vitest';

const script = fs.readFileSync('public/js/shareLink.js', 'utf-8');
const link = 'https://pool.example/g/abcd2345';

/** Loads the browser script against a stand-in page and returns the click. */
function load({ touch = false, share, writeText = vi.fn(async () => {}) }) {
  let click;
  const button = {
    dataset: { path: '/g/abcd2345', title: 'Family pool standings' },
    classList: { add: vi.fn(), remove: vi.fn() },
    addEventListener: (_name, handler) => {
      click = handler;
    },
  };
  const status = { textContent: '' };
  const window = {
    location: { origin: 'https://pool.example' },
    matchMedia: () => ({ matches: touch }),
    prompt: vi.fn(),
  };
  vm.runInNewContext(script, {
    document: {
      getElementById: (id) => (id === 'shareBtn' ? button : status),
    },
    window,
    navigator: { share, clipboard: { writeText } },
    URL,
    setTimeout: () => 0,
    clearTimeout: () => {},
  });
  return { click: () => click(), button, status, window, writeText };
}

const closed = Object.assign(new Error('closed'), { name: 'AbortError' });

describe('share button', () => {
  test('opens the share sheet on a touch device', async () => {
    const share = vi.fn(async () => {});
    const page = load({ touch: true, share });
    await page.click();
    expect(share).toHaveBeenCalledWith({
      title: 'Family pool standings',
      url: link,
    });
    expect(page.writeText).not.toHaveBeenCalled();
  });

  test('copies the link on a computer, even one with a share sheet', async () => {
    const share = vi.fn();
    const page = load({ share });
    await page.click();
    expect(share).not.toHaveBeenCalled();
    expect(page.writeText).toHaveBeenCalledWith(link);
    expect(page.button.classList.add).toHaveBeenCalledWith('is-copied');
    expect(page.status.textContent).toBe('Link copied');
  });

  test('closing the share sheet does nothing else', async () => {
    const page = load({
      touch: true,
      share: vi.fn(async () => Promise.reject(closed)),
    });
    await page.click();
    expect(page.writeText).not.toHaveBeenCalled();
  });

  test('shows the link when it cannot be copied', async () => {
    const page = load({
      writeText: vi.fn(async () => Promise.reject(new Error('blocked'))),
    });
    await page.click();
    expect(page.window.prompt).toHaveBeenCalledWith('Copy this link', link);
    expect(page.button.classList.add).not.toHaveBeenCalled();
  });
});
