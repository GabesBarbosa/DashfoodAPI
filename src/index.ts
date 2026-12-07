import dotenv from 'dotenv';
dotenv.config();

import app from './app';
import { runMigrations } from './database/migrations';

const port = process.env.PORT || 3000;

runMigrations()
  .catch(err => console.error('[DB] Falha ao aplicar migrações:', err))
  .finally(() => {
    app.listen(port, () => {
      console.log(`Server running on port ${port}`);
      // WhatsApp é inicializado por negócio via GET /api/whatsapp/status (lazy init)
    });
  });
