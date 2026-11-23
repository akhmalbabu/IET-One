if (process.env.NODE_ENV === 'production') {
  console.error('Refusing to seed demo identities in production.');
  process.exit(1);
}
process.env.NODE_ENV = 'development';
process.env.SEED_DEMO = 'true';
const { db } = require('../db');
const { seed } = require('../seed');
seed(db);
db.close();
console.log('Development demo database initialized.');
