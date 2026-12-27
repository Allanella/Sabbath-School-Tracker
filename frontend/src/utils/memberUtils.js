export const normalizeMemberName = (name) => String(name || '').trim().replace(/\s+/g, ' ');

export const memberNameKey = (name) => normalizeMemberName(name).toLowerCase();

export const memberNamesMatch = (a, b) => memberNameKey(a) === memberNameKey(b);

export const duplicateInClassMessage = (existingName, attemptedName) => {
  const existing = normalizeMemberName(existingName);
  const attempted = normalizeMemberName(attemptedName);
  if (memberNamesMatch(existing, attempted) && existing !== attempted) {
    return `This member is already in this class as "${existing}". Capital letters do not count as a different name.`;
  }
  return `"${attempted}" is already in this class. Names with the same spelling count as one member.`;
};

export const duplicateInQuarterMessage = (existingName, className, teacherName = '') => {
  const base = teacherName
    ? `"${normalizeMemberName(existingName)}" is already registered in ${className} (Teacher: ${teacherName}) this quarter.`
    : `"${normalizeMemberName(existingName)}" is already registered in ${className} this quarter.`;
  return `${base} The same spelling cannot be added to another class, even with different capital letters.`;
};

/** One row per name within a class (case-insensitive, trimmed). */
export const dedupeMembersByName = (members) => {
  const seen = new Set();
  return (members || []).filter((member) => {
    if (member.is_active === false) return false;
    const key = memberNameKey(member.member_name);
    if (!key || seen.has(key)) return false;
    seen.add(key);
    return true;
  });
};