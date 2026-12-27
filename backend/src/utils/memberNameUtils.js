const supabase = require('../config/database');

const normalizeName = (name) => String(name || '').trim().replace(/\s+/g, ' ');

const nameKey = (name) => normalizeName(name).toLowerCase();

const namesMatch = (a, b) => nameKey(a) === nameKey(b);

const uniqueActiveMembers = (rows) => {
  const seen = new Map();
  const duplicateIds = [];

  for (const member of rows || []) {
    if (member.is_active === false) continue;
    const key = nameKey(member.member_name);
    if (!key) continue;
    if (!seen.has(key)) {
      seen.set(key, member);
    } else {
      duplicateIds.push(member.id);
    }
  }

  const unique = Array.from(seen.values()).sort((a, b) =>
    normalizeName(a.member_name).localeCompare(normalizeName(b.member_name))
  );

  return { unique, duplicateIds };
};

const deactivateDuplicateMembers = async (duplicateIds) => {
  if (!duplicateIds.length) return;
  const { error } = await supabase
    .from('class_members')
    .update({ is_active: false })
    .in('id', duplicateIds);
  if (error) {
    console.error('Failed to deactivate duplicate class members:', error);
  }
};

const findActiveMemberByName = (rows, memberName) =>
  uniqueActiveMembers(rows).unique.find((member) => namesMatch(member.member_name, memberName));

const findActiveMemberByNameInList = (rows, memberName, options = {}) => {
  const { excludeMemberId = null, excludeClassId = null } = options;

  for (const member of rows || []) {
    if (member.is_active === false) continue;
    if (excludeMemberId && member.id === excludeMemberId) continue;
    if (excludeClassId && member.class_id === excludeClassId) continue;
    if (namesMatch(member.member_name, memberName)) {
      return member;
    }
  }

  return null;
};

/** One active member per spelling per quarter — extra rows are duplicates. */
const collectQuarterWideDuplicateIds = (rows) => {
  const keeperByKey = new Map();
  const duplicateIds = [];
  const sorted = [...(rows || [])].sort((a, b) => String(a.id).localeCompare(String(b.id)));

  for (const member of sorted) {
    if (member.is_active === false) continue;
    const key = nameKey(member.member_name);
    if (!key) continue;
    if (!keeperByKey.has(key)) {
      keeperByKey.set(key, member.id);
    } else {
      duplicateIds.push(member.id);
    }
  }

  return duplicateIds;
};

const duplicateInClassMessage = (existingName, attemptedName) =>
  `This member is already in this class as "${existingName}". Spelling is the same; capital letters do not create a new member.`;

const duplicateInQuarterMessage = (existingName, className, teacherName = '') => {
  const base = teacherName
    ? `"${existingName}" is already registered in ${className} (Teacher: ${teacherName}) this quarter.`
    : `"${existingName}" is already registered in ${className} this quarter.`;
  return `${base} The same spelling cannot be added to another class, even with different capital letters.`;
};

module.exports = {
  normalizeName,
  nameKey,
  namesMatch,
  uniqueActiveMembers,
  deactivateDuplicateMembers,
  findActiveMemberByName,
  findActiveMemberByNameInList,
  collectQuarterWideDuplicateIds,
  duplicateInClassMessage,
  duplicateInQuarterMessage,
};