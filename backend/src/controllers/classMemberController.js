const supabase = require('../config/database');
const {
  normalizeName,
  namesMatch,
  uniqueActiveMembers,
  deactivateDuplicateMembers,
  findActiveMemberByName,
  findActiveMemberByNameInList,
  collectQuarterWideDuplicateIds,
  duplicateInClassMessage,
  duplicateInQuarterMessage,
} = require('../utils/memberNameUtils');

const loadQuarterMemberContext = async (quarterId) => {
  const { data: quarterClasses, error: classError } = await supabase
    .from('classes')
    .select('id, class_name, teacher_name, quarter_id')
    .eq('quarter_id', quarterId)
    .is('deleted_at', null);

  if (classError) throw classError;

  const classIds = (quarterClasses || []).map((cls) => cls.id);
  const classById = new Map((quarterClasses || []).map((cls) => [cls.id, cls]));

  if (!classIds.length) {
    return { quarterClasses: quarterClasses || [], classById, classIds, members: [] };
  }

  const { data: members, error: membersError } = await supabase
    .from('class_members')
    .select('id, class_id, member_name, is_active')
    .in('class_id', classIds);

  if (membersError) throw membersError;

  let rows = members || [];
  const quarterDuplicateIds = collectQuarterWideDuplicateIds(rows);
  await deactivateDuplicateMembers(quarterDuplicateIds);

  if (quarterDuplicateIds.length) {
    const duplicateSet = new Set(quarterDuplicateIds);
    rows = rows.map((member) => (
      duplicateSet.has(member.id) ? { ...member, is_active: false } : member
    ));
  }

  return { quarterClasses: quarterClasses || [], classById, classIds, members: rows };
};

const classMemberController = {
  // Case-insensitive name check anywhere in the quarter
  checkNameInQuarter: async (req, res, next) => {
    try {
      const { quarter_id } = req.params;
      const member_name = normalizeName(req.query.member_name || req.query.name);
      const class_id = req.query.class_id || null;
      const exclude_member_id = req.query.exclude_member_id || null;

      if (!member_name) {
        return res.status(400).json({
          success: false,
          message: 'member_name is required',
        });
      }

      const { classById, members } = await loadQuarterMemberContext(quarter_id);

      const activeInSameClass = class_id
        ? members.find((m) => m.is_active !== false
          && m.class_id === class_id
          && namesMatch(m.member_name, member_name)
          && m.id !== exclude_member_id)
        : null;

      if (activeInSameClass) {
        return res.json({
          success: true,
          data: {
            blocked: true,
            reason: 'same_class',
            member_name: activeInSameClass.member_name,
            class_id: activeInSameClass.class_id,
            class_name: classById.get(activeInSameClass.class_id)?.class_name || '',
            message: duplicateInClassMessage(activeInSameClass.member_name, member_name),
          },
        });
      }

      const activeInOtherClass = findActiveMemberByNameInList(members, member_name, {
        excludeMemberId: exclude_member_id,
        excludeClassId: class_id,
      });

      if (activeInOtherClass) {
        const cls = classById.get(activeInOtherClass.class_id);
        return res.json({
          success: true,
          data: {
            blocked: true,
            reason: 'other_class',
            member_name: activeInOtherClass.member_name,
            class_id: activeInOtherClass.class_id,
            class_name: cls?.class_name || '',
            teacher_name: cls?.teacher_name || '',
            message: duplicateInQuarterMessage(
              activeInOtherClass.member_name,
              cls?.class_name || 'another class',
              cls?.teacher_name || ''
            ),
          },
        });
      }

      return res.json({
        success: true,
        data: {
          blocked: false,
          message: 'Name is available in this quarter',
        },
      });
    } catch (error) {
      console.error('Error in checkNameInQuarter:', error);
      next(error);
    }
  },

  // Member counts per class and total for a quarter
  getQuarterSummary: async (req, res, next) => {
    try {
      const { quarter_id } = req.params;

      const { data: classes, error: classError } = await supabase
        .from('classes')
        .select('id, class_name')
        .eq('quarter_id', quarter_id)
        .is('deleted_at', null)
        .order('class_name');

      if (classError) throw classError;

      const classIds = (classes || []).map((cls) => cls.id);
      if (classIds.length > 0) {
        const { data: allMembers } = await supabase
          .from('class_members')
          .select('id, class_id, member_name, is_active')
          .in('class_id', classIds);
        await deactivateDuplicateMembers(collectQuarterWideDuplicateIds(allMembers));
      }

      const classSummaries = [];
      let totalMembers = 0;

      for (const cls of classes || []) {
        const { data: members, error: membersError } = await supabase
          .from('class_members')
          .select('id, member_name, is_active')
          .eq('class_id', cls.id)
          .or('is_active.eq.true,is_active.is.null');

        if (membersError) throw membersError;

        const { unique, duplicateIds } = uniqueActiveMembers(members);
        await deactivateDuplicateMembers(duplicateIds);

        classSummaries.push({
          class_id: cls.id,
          class_name: cls.class_name,
          member_count: unique.length,
        });
        totalMembers += unique.length;
      }

      res.json({
        success: true,
        data: {
          quarter_id,
          totalMembers,
          classCount: classSummaries.length,
          classes: classSummaries,
        },
      });
    } catch (error) {
      console.error('Error in getQuarterSummary:', error);
      next(error);
    }
  },

  // Get all active members for a class
  getByClass: async (req, res, next) => {
    try {
      const { class_id } = req.params;

      const { data, error } = await supabase
        .from('class_members')
        .select('*')
        .eq('class_id', class_id)
        .or('is_active.eq.true,is_active.is.null')
        .order('member_name');

      if (error) throw error;

      const { unique, duplicateIds } = uniqueActiveMembers(data);
      await deactivateDuplicateMembers(duplicateIds);

      res.json({
        success: true,
        data: unique,
      });
    } catch (error) {
      console.error('Error in getByClass:', error);
      next(error);
    }
  },

  // Add a member to a class
  create: async (req, res, next) => {
    try {
      const { class_id } = req.body;
      const member_name = normalizeName(req.body.member_name);

      if (!class_id || !member_name) {
        return res.status(400).json({
          success: false,
          message: 'class_id and member_name are required',
        });
      }

      // One class lookup, then one name lookup for the whole quarter (was 3–4 sequential queries)
      const { data: targetClass, error: classError } = await supabase
        .from('classes')
        .select('id, class_name, quarter_id')
        .eq('id', class_id)
        .single();

      if (classError || !targetClass) {
        return res.status(404).json({
          success: false,
          message: 'Class not found',
        });
      }

      const { data: sameClassRows } = await supabase
        .from('class_members')
        .select('id, class_id, member_name, is_active')
        .eq('class_id', class_id);

      const { duplicateIds: duplicateInClass } = uniqueActiveMembers(sameClassRows);
      await deactivateDuplicateMembers(duplicateInClass);

      const existingInClass = findActiveMemberByName(sameClassRows, member_name);
      if (existingInClass) {
        return res.status(400).json({
          success: false,
          message: duplicateInClassMessage(existingInClass.member_name, member_name),
        });
      }

      let quarterMembers = [];
      let classById = new Map();

      if (targetClass.quarter_id) {
        const quarterContext = await loadQuarterMemberContext(targetClass.quarter_id);
        quarterMembers = quarterContext.members;
        classById = quarterContext.classById;
      }

      const activeInOtherClass = targetClass.quarter_id
        ? findActiveMemberByNameInList(quarterMembers, member_name, { excludeClassId: class_id })
        : null;

      if (activeInOtherClass) {
        const cls = classById.get(activeInOtherClass.class_id);
        return res.status(400).json({
          success: false,
          message: duplicateInQuarterMessage(
            activeInOtherClass.member_name,
            cls?.class_name || 'another class',
            cls?.teacher_name || ''
          ),
        });
      }

      const inactiveInClass = (sameClassRows || []).find(
        (m) => m.class_id === class_id && m.is_active === false && namesMatch(m.member_name, member_name)
      );
      if (inactiveInClass) {
        const { data: restored, error: restoreError } = await supabase
          .from('class_members')
          .update({ is_active: true, member_name: inactiveInClass.member_name || member_name })
          .eq('id', inactiveInClass.id)
          .select()
          .single();

        if (restoreError) throw restoreError;

        return res.status(200).json({
          success: true,
          message: 'Member restored to class',
          data: restored,
        });
      }

      // Insert without quarter_id — that column does not exist on class_members
      const { data, error } = await supabase
        .from('class_members')
        .insert([{ class_id, member_name, is_active: true }])
        .select()
        .single();

      if (error) {
        console.error('Supabase insert error:', error);

        if (error.code === '23505') {
          return res.status(400).json({
            success: false,
            message: duplicateInClassMessage(member_name, member_name),
          });
        }

        throw error;
      }

      res.status(201).json({
        success: true,
        message: 'Member added successfully',
        data,
      });
    } catch (error) {
      console.error('Unhandled error in create:', error);
      next(error);
    }
  },

  // Update member
  update: async (req, res, next) => {
    try {
      const { id } = req.params;
      const member_name = normalizeName(req.body.member_name);

      if (!member_name) {
        return res.status(400).json({
          success: false,
          message: 'member_name is required',
        });
      }

      const { data: currentMember, error: currentError } = await supabase
        .from('class_members')
        .select(`
          id,
          class_id,
          class:classes!inner (quarter_id, class_name)
        `)
        .eq('id', id)
        .single();

      if (currentError || !currentMember) {
        return res.status(404).json({
          success: false,
          message: 'Member not found',
        });
      }

      const quarterId = currentMember.class?.quarter_id;

      const { data: sameClassRows } = await supabase
        .from('class_members')
        .select('id, member_name, is_active')
        .eq('class_id', currentMember.class_id);

      const sameClass = (sameClassRows || []).find(
        (member) => member.id !== id && member.is_active !== false && namesMatch(member.member_name, member_name)
      );

      if (sameClass) {
        return res.status(400).json({
          success: false,
          message: duplicateInClassMessage(sameClass.member_name, member_name),
        });
      }

      // Duplicate name elsewhere in the same quarter
      if (quarterId) {
        const { data: quarterClasses } = await supabase
          .from('classes')
          .select('id, class_name, teacher_name')
          .eq('quarter_id', quarterId)
          .is('deleted_at', null);

        const classIds = (quarterClasses || []).map((cls) => cls.id);
        const classById = new Map((quarterClasses || []).map((cls) => [cls.id, cls]));
        let existing = null;

        if (classIds.length > 0) {
          const { data: existingMembers } = await supabase
            .from('class_members')
            .select('id, class_id, member_name, is_active')
            .in('class_id', classIds);

          existing = (existingMembers || []).find(
            (member) => member.id !== id && member.is_active !== false && namesMatch(member.member_name, member_name)
          );

          if (existing) {
            existing = {
              ...existing,
              class: classById.get(existing.class_id) || null,
            };
          }
        }

        if (existing && existing.class_id !== currentMember.class_id) {
          return res.status(400).json({
            success: false,
            message: duplicateInQuarterMessage(
              existing.member_name,
              existing.class?.class_name || 'another class',
              existing.class?.teacher_name || ''
            ),
          });
        }

        if (existing && existing.class_id === currentMember.class_id) {
          return res.status(400).json({
            success: false,
            message: duplicateInClassMessage(existing.member_name, member_name),
          });
        }
      }

      const { data, error } = await supabase
        .from('class_members')
        .update({ member_name })
        .eq('id', id)
        .select()
        .single();

      if (error) {
        console.error('Supabase update error:', error);

        if (error.code === '23505') {
          return res.status(400).json({
            success: false,
            message: duplicateInClassMessage(member_name, member_name),
          });
        }
        throw error;
      }

      res.json({
        success: true,
        message: 'Member updated successfully',
        data,
      });
    } catch (error) {
      console.error('Unhandled error in update:', error);
      next(error);
    }
  },

  // Remove all active members from a class (soft delete)
  deleteAllByClass: async (req, res, next) => {
    try {
      const { class_id } = req.params;

      const { data: classRow, error: classError } = await supabase
        .from('classes')
        .select('id, class_name')
        .eq('id', class_id)
        .single();

      if (classError || !classRow) {
        return res.status(404).json({
          success: false,
          message: 'Class not found',
        });
      }

      const { data: activeMembers, error: membersError } = await supabase
        .from('class_members')
        .select('id')
        .eq('class_id', class_id)
        .or('is_active.eq.true,is_active.is.null');

      if (membersError) throw membersError;

      if (!activeMembers || activeMembers.length === 0) {
        return res.json({
          success: true,
          message: 'No active members in this class',
          removedCount: 0,
          hadPayments: false,
        });
      }

      const memberIds = activeMembers.map((member) => member.id);

      const { data: paymentRows } = await supabase
        .from('member_payment_history')
        .select('member_id')
        .in('member_id', memberIds);

      const membersWithPayments = new Set((paymentRows || []).map((row) => row.member_id));

      const { error: updateError } = await supabase
        .from('class_members')
        .update({ is_active: false })
        .eq('class_id', class_id)
        .or('is_active.eq.true,is_active.is.null');

      if (updateError) throw updateError;

      const removedCount = activeMembers.length;

      res.json({
        success: true,
        message: membersWithPayments.size > 0
          ? `Removed ${removedCount} member(s) from ${classRow.class_name}. Payment history preserved.`
          : `Removed ${removedCount} member(s) from ${classRow.class_name}`,
        removedCount,
        hadPayments: membersWithPayments.size > 0,
      });
    } catch (error) {
      console.error('Unhandled error in deleteAllByClass:', error);
      next(error);
    }
  },

  // Delete member (soft delete - sets is_active to false, preserves payment history)
  delete: async (req, res, next) => {
    try {
      const { id } = req.params;

      const { data: paymentHistory } = await supabase
        .from('member_payment_history')
        .select('id')
        .eq('member_id', id)
        .limit(1);

      const hasPayments = paymentHistory && paymentHistory.length > 0;

      const { data, error } = await supabase
        .from('class_members')
        .update({ is_active: false })
        .eq('id', id)
        .select()
        .single();

      if (error) {
        console.error('Delete error:', error);
        throw error;
      }

      res.json({
        success: true,
        message: hasPayments
          ? 'Member removed from class. Payment history preserved.'
          : 'Member removed successfully',
        data,
        hadPayments: hasPayments,
      });
    } catch (error) {
      console.error('Unhandled error in delete:', error);
      next(error);
    }
  },

  // Restore a soft-deleted member
  restore: async (req, res, next) => {
    try {
      const { id } = req.params;

      const { data, error } = await supabase
        .from('class_members')
        .update({ is_active: true })
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;

      res.json({
        success: true,
        message: 'Member restored successfully',
        data,
      });
    } catch (error) {
      console.error('Unhandled error in restore:', error);
      next(error);
    }
  },
};

module.exports = classMemberController;
