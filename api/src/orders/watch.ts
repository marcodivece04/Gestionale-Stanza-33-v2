import fs from 'fs';
import path from 'path';
import chokidar from 'chokidar';
import { handleOrderImport } from './importer';

type WatchConfig = {
  userId: number;
  watchDir: string;
  storageDir: string;
};

export function startOrderWatch(config: WatchConfig) {
  console.log('[orders-import] watching', config.watchDir);
  const watcher = chokidar.watch(config.watchDir, {
    ignoreInitial: true,
    depth: 2,
    usePolling: true,
    interval: 1000,
    awaitWriteFinish: {
      stabilityThreshold: 1000,
      pollInterval: 250,
    },
  });

  watcher.on('ready', async () => {
    console.log('[orders-import] watcher ready');
    try {
      const files = await fs.promises.readdir(config.watchDir);
      console.log('[orders-import] inbox files', files);
    } catch (err) {
      console.error('[orders-import] inbox read error', err);
    }
  });

  const handleFile = async (filePath: string, event: 'add' | 'change') => {
    if (!filePath.toLowerCase().endsWith('.pdf')) return;
    try {
      console.log('[orders-import] file detected', event, filePath);
      const buffer = await fs.promises.readFile(filePath);
      const filename = path.basename(filePath);
      await handleOrderImport(
        {
          userId: config.userId,
          source: 'watch',
          sourceId: filePath,
          filename,
          buffer,
          receivedAt: new Date(),
        },
        config.storageDir
      );
    } catch (err) {
      // swallow errors; watcher should keep running
      console.error(err);
    }
  };

  watcher.on('add', (filePath) => {
    console.log('[orders-import] event add', filePath);
    handleFile(filePath, 'add');
  });
  watcher.on('change', (filePath) => {
    console.log('[orders-import] event change', filePath);
    handleFile(filePath, 'change');
  });
  watcher.on('unlink', (filePath) => {
    console.log('[orders-import] event unlink', filePath);
  });

  return watcher;
}
