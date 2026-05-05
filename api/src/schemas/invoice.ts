import { z } from 'zod';

export const invoiceSchema = z.object({
  number: z.string().min(1),
  date: z.string().min(1),
  mandating_company_id: z.number().int().positive(),
  total: z.number().nonnegative(),
  vat_rate: z.string().min(1).default('22%'),
  status: z.enum(['PAID', 'UNPAID', 'OVERDUE', 'DRAFT']).default('UNPAID'),
});
