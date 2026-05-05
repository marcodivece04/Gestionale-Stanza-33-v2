import { ImapFlow } from 'imapflow';
// eslint-disable-next-line @typescript-eslint/no-var-requires
const { simpleParser }: { simpleParser: any } = require('mailparser');
import { handleOrderImport } from './importer';

type ImapConfig = {
  userId: number;
  host: string;
  port: number;
  secure: boolean;
  user: string;
  pass: string;
  mailbox: string;
  storageDir: string;
  getLastUid: () => Promise<number>;
  setLastUid: (uid: number) => Promise<void>;
};

export async function runImapImport(config: ImapConfig) {
  if (!config.host || !config.user || !config.pass) return;
  const client = new ImapFlow({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: {
      user: config.user,
      pass: config.pass,
    },
  });

  await client.connect();
  try {
    await client.mailboxOpen(config.mailbox);
    const lastUid = await config.getLastUid();
    let maxUid = lastUid;

    for await (const msg of client.fetch(`${lastUid + 1}:*`, { uid: true, source: true })) {
      maxUid = Math.max(maxUid, msg.uid);
      const parsed = await simpleParser(msg.source);
      const attachments = (parsed.attachments as any[] || []).filter((a: any) =>
        a.contentType === 'application/pdf' || a.filename?.toLowerCase().endsWith('.pdf')
      );
      for (const attachment of attachments) {
        const filename = attachment.filename || `ordine-${msg.uid}.pdf`;
        await handleOrderImport(
          {
            userId: config.userId,
            source: 'imap',
            sourceId: `${msg.uid}:${filename}`,
            filename,
            subject: parsed.subject || '',
            receivedAt: parsed.date || new Date(),
            buffer: attachment.content as Buffer,
          },
          config.storageDir
        );
      }
    }

    if (maxUid > lastUid) {
      await config.setLastUid(maxUid);
    }
  } finally {
    await client.logout();
  }
}
