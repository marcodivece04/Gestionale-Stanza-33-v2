import { z } from 'zod';

export const calendarEventSchema = z.object({
  customer_id: z.number().int().positive().optional().nullable(),
  agent_id: z.number().int().positive().optional().nullable(),
  title: z.string().min(1),
  start_at: z.string().min(1),
  end_at: z.string().min(1),
  location: z.string().optional().default(''),
  notes: z.string().optional().default(''),
});
