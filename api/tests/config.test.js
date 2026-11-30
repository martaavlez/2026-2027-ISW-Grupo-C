// RNF-11 y RNF-12 · En producción, la clave de los tokens y el origen permitido son obligatorios.
const ORIGINAL = { ...process.env };

function loadConfig(env) {
  process.env = { ...ORIGINAL, ...env };
  let config;
  jest.isolateModules(() => {
    config = require('../src/config');
  });
  return config;
}

afterEach(() => {
  process.env = { ...ORIGINAL };
});

const SECRET = 'x'.repeat(40);

test('test_production_withoutCorsOrigin_refusesToStart', () => {
  expect(() => loadConfig({ NODE_ENV: 'production', JWT_SECRET: SECRET, CORS_ORIGIN: '' })).toThrow(
    'CORS_ORIGIN es obligatoria en producción',
  );
  expect(() =>
    loadConfig({ NODE_ENV: 'production', JWT_SECRET: SECRET, CORS_ORIGIN: ' * ' }),
  ).toThrow('no puede ser *');
});

test('test_production_withCorsOrigin_usesIt', () => {
  const config = loadConfig({
    NODE_ENV: 'production',
    JWT_SECRET: SECRET,
    CORS_ORIGIN: 'https://hertz.example',
  });
  expect(config.corsOrigin).toBe('https://hertz.example');
});

test('test_development_withoutCorsOrigin_allowsAnyOrigin', () => {
  expect(loadConfig({ NODE_ENV: 'development', CORS_ORIGIN: '' }).corsOrigin).toBe('*');
});

test('test_production_shortJwtSecret_refusesToStart', () => {
  expect(() =>
    loadConfig({
      NODE_ENV: 'production',
      JWT_SECRET: 'corta',
      CORS_ORIGIN: 'https://hertz.example',
    }),
  ).toThrow('JWT_SECRET es obligatoria');
});

test('test_corsOrigin_acceptsSeveralOrigins_withoutTrailingSlash', () => {
  const config = loadConfig({
    NODE_ENV: 'production',
    JWT_SECRET: SECRET,
    CORS_ORIGIN: 'https://hertz.vercel.app/, https://hertz-pruebas.vercel.app',
  });
  expect(config.corsOrigin).toEqual([
    'https://hertz.vercel.app',
    'https://hertz-pruebas.vercel.app',
  ]);
  expect(() =>
    loadConfig({ NODE_ENV: 'production', JWT_SECRET: SECRET, CORS_ORIGIN: 'https://a.app, *' }),
  ).toThrow('no puede ser *');
});

test('test_trustProxy_isOffByDefault_andReadFromTheEnvironment', () => {
  expect(loadConfig({ TRUST_PROXY: '' }).trustProxy).toBe(0);
  expect(loadConfig({ TRUST_PROXY: '1' }).trustProxy).toBe(1);
  expect(loadConfig({ TRUST_PROXY: '-3' }).trustProxy).toBe(0);
});
