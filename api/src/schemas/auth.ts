import { z } from 'zod';

export const passwordPolicy = z
  .string()
  .min(8)
  .regex(/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d).+$/);

export const registerSchema = z.object({
  email: z.string().email(),
  password: passwordPolicy,
  privacy_accepted: z.boolean().refine((value) => value === true),
});

export const loginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
