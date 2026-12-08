import { z } from "zod";

/** Mirrors the Supabase Auth policy in supabase/config.jsonc (min 10, lower+upper+digit). */
export const passwordSchema = z
  .string()
  .min(10, "Use at least 10 characters")
  .max(128, "Password is too long")
  .regex(/[a-z]/, "Include a lowercase letter")
  .regex(/[A-Z]/, "Include an uppercase letter")
  .regex(/\d/, "Include a number");

const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .max(254, "Email is too long")
  .pipe(z.email("Enter a valid email address"));

export const loginSchema = z.object({
  email: emailSchema,
  // Do not enforce complexity at login: only presence and a sane upper bound.
  password: z.string().min(1, "Enter your password").max(128, "Password is too long"),
});

export const forgotPasswordSchema = z.object({ email: emailSchema });

export const resetPasswordSchema = z
  .object({
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  });

export const changePasswordSchema = z
  .object({
    currentPassword: z.string().min(1, "Enter your current password").max(128),
    password: passwordSchema,
    confirmPassword: z.string(),
  })
  .refine((v) => v.password === v.confirmPassword, {
    path: ["confirmPassword"],
    message: "Passwords do not match",
  })
  .refine((v) => v.password !== v.currentPassword, {
    path: ["password"],
    message: "Choose a password different from the current one",
  });

const phoneSchema = z
  .string()
  .trim()
  .max(40, "Phone number is too long")
  .refine((v) => v === "" || /^\+?[\d\s()-]{6,}$/.test(v), "Enter a valid phone number");

export const profileSchema = z.object({
  fullName: z.string().trim().min(2, "Enter your full name").max(150, "Name is too long"),
  phone: phoneSchema,
});
