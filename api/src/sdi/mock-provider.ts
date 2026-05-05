import { IncomingInvoice, SdiProvider } from './provider';

export class MockSdiProvider implements SdiProvider {
  name = 'mock';

  async listIncoming(_userId: number): Promise<IncomingInvoice[]> {
    return [];
  }
}