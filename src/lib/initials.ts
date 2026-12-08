/** Up to two upper-case initials from a person's name, falling back to their email. */
export function initialsFor(fullName: string, email: string): string {
  const words = fullName.trim().split(/\s+/).filter(Boolean);
  const first = words[0];
  const last = words[words.length - 1];
  const fromName = words.length > 1 && first && last ? `${first[0]}${last[0]}` : (first?.slice(0, 2) ?? "");
  const value = fromName || email.trim().slice(0, 2);
  return value.toUpperCase() || "?";
}
