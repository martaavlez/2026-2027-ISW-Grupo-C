// Una conexión que la base de datos cierra mientras espera en el grupo no tumba el programa.
const db = require('../src/db');

afterAll(() => db.pool.end());

test('test_idleConnectionClosedByTheServer_isLogged_andTheProcessKeepsRunning', () => {
  const spy = jest.spyOn(console, 'error').mockImplementation(() => {});

  // Sin quien escuche, emitir 'error' lanzaría la excepción y cerraría el proceso.
  expect(() => db.pool.emit('error', new Error('read ECONNRESET'))).not.toThrow();

  expect(db.pool.listeners('error')).toContain(db.logIdleError);
  expect(spy).toHaveBeenCalledWith(
    'Se ha perdido una conexión con la base de datos: read ECONNRESET',
  );
  spy.mockRestore();
});
