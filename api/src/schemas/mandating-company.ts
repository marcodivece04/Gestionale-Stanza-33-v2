import { z } from 'zod';

export const mandatingCompanySchema = z.object({
  name: z.string().min(1),
  address: z.string().optional().default(''),
  legal_address: z.string().optional().default(''),
  operational_address: z.string().optional().default(''),
  city: z.string().optional().default(''),
  province: z.string().optional().default(''),
  email: z.string().optional().default(''),
  phone: z.string().optional().default(''),
  piva: z.string().optional().default(''),
  pec: z.string().optional().default(''),
  unique_code: z.string().optional().default(''),
  commission_rate: z.string().optional().default(''),
  budget: z.string().optional().default(''),
  notes: z.string().optional().default(''),
});
