const { Pool } = require('pg');

const config = require('./config');

const pool = new Pool({ connectionString: config.databaseUrl, keepAlive: true });

// Si el servidor de la base de datos cierra una conexión que estaba esperando en el grupo (Neon
// lo hace con las que están paradas), pg avisa con un evento 'error'. Sin quien lo escuche, Node
// cierra el programa entero: la API o el importador se caen. Basta con apuntarlo; la conexión
// rota sale del grupo y la siguiente consulta abre otra.
function logIdleError(error) {
  console.error(`Se ha perdido una conexión con la base de datos: ${error.message}`);
}
pool.on('error', logIdleError);

async function checkConnection() {
  await pool.query('SELECT 1');
}

module.exports = { pool, checkConnection, logIdleError };
