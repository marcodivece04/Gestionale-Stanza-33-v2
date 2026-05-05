import { z } from 'zod';

export const customerSchema = z.object({
  name: z.string().min(1),
  customer_code: z.string().optional().default(''),
  city: z.string().optional().default(''),
  province: z.string().optional().default(''),
  cap: z.string().optional().default(''),
  state: z.string().optional().default(''),
  store_signage: z.string().optional().default(''),
  legal_address: z.string().optional().default(''),
  store_location: z.string().optional().default(''),
  payment_method: z.string().optional().default(''),
  email: z.string().email().optional().or(z.literal('')).default(''),
  phone: z.string().optional().default(''),
  mobile: z.string().optional().default(''),
  piva: z.string().optional().default(''),
  fiscal_code: z.string().optional().default(''),
  address: z.string().optional().default(''),
  iban: z.string().optional().default(''),
  pec: z.string().optional().default(''),
  unique_code: z.string().optional().default(''),
});
