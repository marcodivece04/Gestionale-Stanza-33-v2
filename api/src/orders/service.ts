import { env } from '../config';
import { query } from '../db';
import { runImapImport } from './imap';
import { startOrderWatch } from './watch';

type UserRow = { id: number };
type SettingRow = { value: string };

async function getUserId() {
  if (!env.ORDER_IMPORT_USER_EMAIL) return null;
  const rows = await query<UserRow>('SELECT id FROM users WHERE email = $1', [env.ORDER_IMPORT_USER_EMAIL]);
  return rows[0]?.id ?? null;
}

async function getSettingValue(userId: number, key: string, fallback = '0') {
  const rows = await query<SettingRow>('SELECT value FROM settings WHERE user_id = $1 AND key = $2', [userId, key]);
  return rows[0]?.value ?? fallback;
}

async function setSettingValue(userId: number, key: string, value: string) {
  await query(
    `INSERT INTO settings (user_id, key, value)
     VALUES ($1, $2, $3)
     ON CONFLICT (user_id, key)
     DO UPDATE SET value = EXCLUDED.value`,
    [userId, key, value]
  );
}

export async function startOrderImports() {
  if (env.ENABLE_ORDER_IMPORT !== 'true') return;
  const userId = await getUserId();
  if (!userId) return;

  console.log('[orders-import] enabled for user', userId);

  startOrderWatch({
    userId,
    watchDir: env.ORDER_IMPORT_WATCH_DIR,
    storageDir: env.ORDER_IMPORT_STORAGE_DIR,
  });

  if (env.ORDER_IMPORT_IMAP_ENABLED === 'true') {
    const pollMs = env.ORDER_IMPORT_POLL_MINUTES * 60 * 1000;
    const run = async () => {
      await runImapImport({
        userId,
        host: env.ORDER_IMPORT_IMAP_HOST,
        port: env.ORDER_IMPORT_IMAP_PORT,
        secure: env.ORDER_IMPORT_IMAP_TLS !== 'false',
        user: env.ORDER_IMPORT_IMAP_USER,
        pass: env.ORDER_IMPORT_IMAP_PASS,
        mailbox: env.ORDER_IMPORT_IMAP_MAILBOX,
        storageDir: env.ORDER_IMPORT_STORAGE_DIR,
        getLastUid: async () => Number(await getSettingValue(userId, 'orders_imap_last_uid', '0')),
        setLastUid: async (uid) => setSettingValue(userId, 'orders_imap_last_uid', String(uid)),
      });
    };
    run().catch(console.error);
    setInterval(() => run().catch(console.error), pollMs);
  }
}
