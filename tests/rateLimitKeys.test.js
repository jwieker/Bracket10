import pointsRoutes from '../src/routes/pointsRoutes.js';
import { dailyCap } from '../src/middleware/rateLimit.js';
import viewRoutes, {
  createEntryLimiter,
  dailyIpEntryLimiter,
  dailyIpCap,
} from '../src/routes/viewRoutes.js';

// firestoreRateLimit returns an opaque middleware, and tests/firestoreRateLimit
// .test.js feeds it keyGenerators it wrote itself, so nothing exercises the
// closures the routes actually pass. Record the options each limiter is built
// with (keyed by the middleware it returned) and look up the limiter mounted on
// a real route, so a prefix typo or a dropped normalizeIP in the route file fails.
const { optionsByLimiter } = vi.hoisted(() => ({
  optionsByLimiter: new Map(),
}));

vi.mock('../src/middleware/rateLimit.js', async (importOriginal) => {
  const actual = await importOriginal();
  return {
    ...actual,
    firestoreRateLimit: (options) => {
      const limiter = actual.firestoreRateLimit(options);
      optionsByLimiter.set(limiter, options);
      return limiter;
    },
  };
});

function limiterMountedOn(router, method, path) {
  const layer = router.stack.find(
    (l) => l.route?.path === path && l.route.methods[method],
  );
  if (!layer)
    throw new Error(`${method.toUpperCase()} ${path} is not registered`);
  const limiter = layer.route.stack
    .map((l) => l.handle)
    .find((handle) => optionsByLimiter.has(handle));
  if (!limiter) {
    throw new Error(
      `${method.toUpperCase()} ${path} has no firestoreRateLimit`,
    );
  }
  return limiter;
}

describe.each([
  [
    'login limiter on GET /auth/google/start',
    'login',
    () => limiterMountedOn(pointsRoutes, 'get', '/auth/google/start'),
  ],
  ['createEntry limiter', 'createEntry', () => createEntryLimiter],
  ['daily per-visitor entry cap', 'entryDay', () => dailyIpCap],
])('%s keyGenerator', (_label, prefix, getLimiter) => {
  const keyFor = (ip) =>
    optionsByLimiter.get(getLimiter()).keyGenerator({ ip });

  test('keys an IPv4 client by its exact address', () => {
    expect(keyFor('203.0.113.7')).toBe(`${prefix}:203.0.113.7`);
  });

  test('puts every address in one IPv6 /64 on the same key', () => {
    const first = keyFor('2001:db8:abcd:12::1');

    // Rotating the low 64 bits must not mint a fresh bucket (the bypass
    // normalizeIP exists to close); a different /64 still gets its own.
    expect(keyFor('2001:db8:abcd:12:ffff:ffff:ffff:ffff')).toBe(first);
    expect(keyFor('2001:db8:abcd:13::1')).not.toBe(first);
  });

  test('shares one "unknown" bucket when req.ip is unset', () => {
    expect(keyFor(undefined)).toBe(`${prefix}:unknown`);
  });
});

describe('daily per-visitor sign-up cap', () => {
  test('allows 40 a day', () => {
    expect(optionsByLimiter.get(dailyIpCap)).toMatchObject({
      windowMs: 24 * 60 * 60 * 1000,
      max: 40,
    });
  });

  test('runs on POST /entryVerify after the per-minute limiter', () => {
    const handlers = viewRoutes.stack
      .find((l) => l.route?.path === '/entryVerify')
      .route.stack.map((l) => l.handle);
    expect(handlers.indexOf(dailyIpEntryLimiter)).toBe(
      handlers.indexOf(createEntryLimiter) + 1,
    );
  });

  test('skips a signed-in admin', () => {
    const next = vi.fn();
    dailyIpEntryLimiter({ session: { siteAdmin: true } }, {}, next);
    expect(next).toHaveBeenCalledOnce();
  });
});

test.each(['1,000', '1e-3', '0', '-5', ''])(
  'a daily cap of "%s" falls back to the default',
  (value) => {
    vi.stubEnv('ENTRY_DAILY_LIMIT', value);
    expect(dailyCap('ENTRY_DAILY_LIMIT', 1000)).toBe(1000);
    vi.unstubAllEnvs();
  },
);
