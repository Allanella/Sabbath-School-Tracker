export const normalizeMemberName = (name) => String(name || '').trim().replace(/\s+/g, ' ');

export const memberNamesMatch = (a, b) =>
  normalizeMemberName(a).toLowerCase() === normalizeMemberName(b).toLowerCase();

/** One row per name within a class (case-insensitive, trimmed). */
export const dedupeMembersByName = (members) => {
  const seen = new Set();
  return (members || []).filter((member) => {
    if (member.is_active === false) return false;
    const key = normalizeMemberName(member.member_name).toLowerCase();
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};