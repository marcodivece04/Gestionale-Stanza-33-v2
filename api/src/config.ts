import { z } from 'zod';
import dotenv from 'dotenv';

dotenv.config();

const envSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().default(4000),
  DATABASE_URL: z.string().min(1),
  JWT_SECRET: z.string().min(16),
  CORS_ORIGIN: z.string().min(1),
  ENABLE_SDI_SYNC: z.string().default('false'),
  SDI_SYNC_INTERVAL_MINUTES: z.coerce.number().default(60),
  ENABLE_ORDER_IMPORT: z.string().default('false'),
  ORDER_IMPORT_WATCH_DIR: z.string().default('/data/order-imports'),
  ORDER_IMPORT_STORAGE_DIR: z.string().default('/data/order-imports/processed'),
  ORDER_IMPORT_IMAP_ENABLED: z.string().default('false'),
  ORDER_IMPORT_IMAP_HOST: z.string().default(''),
  ORDER_IMPORT_IMAP_PORT: z.coerce.number().default(993),
  ORDER_IMPORT_IMAP_USER: z.string().default(''),
  ORDER_IMPORT_IMAP_PASS: z.string().default(''),
  ORDER_IMPORT_IMAP_TLS: z.string().default('true'),
  ORDER_IMPORT_IMAP_MAILBOX: z.string().default('INBOX'),
  ORDER_IMPORT_USER_EMAIL: z.string().default(''),
  ORDER_IMPORT_POLL_MINUTES: z.coerce.number().default(5),
});

export const env = envSchema.parse({
  NODE_ENV: process.env.NODE_ENV,
  PORT: process.env.PORT,
  DATABASE_URL: process.env.DATABASE_URL,
  JWT_SECRET: process.env.JWT_SECRET,
  CORS_ORIGIN: process.env.CORS_ORIGIN,
  ENABLE_SDI_SYNC: process.env.ENABLE_SDI_SYNC,
  SDI_SYNC_INTERVAL_MINUTES: process.env.SDI_SYNC_INTERVAL_MINUTES,
  ENABLE_ORDER_IMPORT: process.env.ENABLE_ORDER_IMPORT,
  ORDER_IMPORT_WATCH_DIR: process.env.ORDER_IMPORT_WATCH_DIR,
  ORDER_IMPORT_STORAGE_DIR: process.env.ORDER_IMPORT_STORAGE_DIR,
  ORDER_IMPORT_IMAP_ENABLED: process.env.ORDER_IMPORT_IMAP_ENABLED,
  ORDER_IMPORT_IMAP_HOST: process.env.ORDER_IMPORT_IMAP_HOST,
  ORDER_IMPORT_IMAP_PORT: process.env.ORDER_IMPORT_IMAP_PORT,
  ORDER_IMPORT_IMAP_USER: process.env.ORDER_IMPORT_IMAP_USER,
  ORDER_IMPORT_IMAP_PASS: process.env.ORDER_IMPORT_IMAP_PASS,
  ORDER_IMPORT_IMAP_TLS: process.env.ORDER_IMPORT_IMAP_TLS,
  ORDER_IMPORT_IMAP_MAILBOX: process.env.ORDER_IMPORT_IMAP_MAILBOX,
  ORDER_IMPORT_USER_EMAIL: process.env.ORDER_IMPORT_USER_EMAIL,
  ORDER_IMPORT_POLL_MINUTES: process.env.ORDER_IMPORT_POLL_MINUTES,
});
