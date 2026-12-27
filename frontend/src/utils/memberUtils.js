export const normalizeMemberName = (name) => String(name || '').trim().replace(/\s+/g, ' ');

/** Case-insensitive; "John Doe" and "Doe John" share the same key. */
export const memberNameKey = (name) => {
  const parts = normalizeMemberName(name).toLowerCase().split(' ').filter(Boolean);
  if (!parts.length) return '';
  return parts.sort().join(' ');
};

export const memberNamesMatch = (a, b) => {
  const key = memberNameKey(a);
  return key !== '' && key === memberNameKey(b);
};

export const duplicateInClassMessage = (existingName, attemptedName) => {
  const existing = normalizeMemberName(existingName);
  const attempted = normalizeMemberName(attemptedName);
  if (memberNamesMatch(existing, attempted) && existing !== attempted) {
    return `This member is already in this class as "${existing}". The same name in a different order or with different capital letters is still one person.`;
  }
  return `"${attempted}" is already in this class. Same spelling counts as one member (any word order or capitals).`;
};

export const duplicateInQuarterMessage = (existingName, className, teacherName = '') => {
  const base = teacherName
    ? `"${normalizeMemberName(existingName)}" is already registered in ${className} (Teacher: ${teacherName}) this quarter.`
    : `"${normalizeMemberName(existingName)}" is already registered in ${className} this quarter.`;
  return `${base} The same person cannot be added again in another class (word order and capital letters do not matter).`;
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