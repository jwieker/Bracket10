import { describe, test, expect, vi, afterEach } from 'vitest';
import {
  printableBracket,
  securityTxt,
  securityPolicy,
} from '../src/controllers/linksController.js';

afterEach(() => vi.useRealTimers());

function at(instant) {
  vi.useFakeTimers();
  vi.setSystemTime(new Date(instant));
}

describe('yearly links', () => {
  test('the printable bracket follows the newest announced bracket', () => {
    at('2027-04-01T12:00:00Z');
    const res = { redirect: vi.fn() };

    printableBracket({}, res);

    expect(res.redirect).toHaveBeenCalledWith(
      'https://www.ncaa.com/brackets/print/basketball-men/d1/2027',
    );
  });

  test('security.txt always expires in the future', () => {
    at('2031-12-31T12:00:00Z');
    const res = { type: vi.fn().mockReturnThis(), send: vi.fn() };

    securityTxt({}, res);

    expect(res.send.mock.calls[0][0]).toContain('Expires: 2032-06-28T00:00');
  });

  test('security.txt names a policy link that this app serves', () => {
    const res = { type: vi.fn().mockReturnThis(), send: vi.fn() };
    securityTxt({}, res);
    expect(res.send.mock.calls[0][0]).toContain(
      'Policy: https://bracket10.com/SECURITY.md',
    );

    const redirect = vi.fn();
    securityPolicy({}, { redirect });
    expect(redirect).toHaveBeenCalledWith(
      'https://github.com/jwieker/bracket10/blob/main/SECURITY.md',
    );
  });
});
