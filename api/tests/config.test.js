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
