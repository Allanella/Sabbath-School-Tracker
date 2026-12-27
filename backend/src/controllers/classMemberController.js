const supabase = require('../config/database');

const normalizeName = (name) => String(name || '').trim().replace(/\s+/g, ' ');
const namesMatch = (a, b) => normalizeName(a).toLowerCase() === normalizeName(b).toLowerCase();

const uniqueActiveMembers = (rows) => {
  const seen = new Map();
  const duplicateIds = [];

  for (const member of rows || []) {
    if (member.is_active === false) continue;
    const key = normalizeName(member.member_name).toLowerCase();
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

const classMemberController = {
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

      let matches = [];
      if (targetClass.quarter_id) {
        const { data: quarterClasses, error: quarterClassError } = await supabase
          .from('classes')
          .select('id, class_name, teacher_name, quarter_id')
          .eq('quarter_id', targetClass.quarter_id)
          .is('deleted_at', null);

        if (quarterClassError) {
          console.error('Error loading quarter classes for duplicate check:', quarterClassError);
        }

        const classIds = (quarterClasses || []).map((cls) => cls.id);
        const classById = new Map((quarterClasses || []).map((cls) => [cls.id, cls]));

        if (classIds.length > 0) {
          const { data: existingMembers, error: checkError } = await supabase
            .from('class_members')
            .select('id, class_id, member_name, is_active')
            .in('class_id', classIds);

          if (checkError) {
            console.error('Error checking existing member:', checkError);
          } else {
            matches = (existingMembers || [])
              .filter((member) => namesMatch(member.member_name, member_name))
              .map((member) => ({
                ...member,
                class: classById.get(member.class_id) || null,
              }));
          }
        }
      } else {
        const { data: sameClassRows } = await supabase
          .from('class_members')
          .select('id, class_id, member_name, is_active')
          .eq('class_id', class_id);
        matches = (sameClassRows || []).filter((member) => namesMatch(member.member_name, member_name));
      }

      const inactiveInClass = matches.find(
        (m) => m.class_id === class_id && m.is_active === false
      );
      if (inactiveInClass) {
        const { data: restored, error: restoreError } = await supabase
          .from('class_members')
          .update({ is_active: true, member_name })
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

      const activeMatch = matches.find((m) => m.is_active !== false);
      if (activeMatch) {
        if (activeMatch.class_id === class_id) {
          return res.status(400).json({
            success: false,
            message: `"${member_name}" is already in this class`,
          });
        }

        const className = activeMatch.class?.class_name || 'another class';
        const teacherName = activeMatch.class?.teacher_name || '';
        const errorMsg = teacherName
          ? `"${member_name}" is already a member of ${className} (Teacher: ${teacherName}) this quarter`
          : `"${member_name}" is already a member of ${className} this quarter`;

        return res.status(400).json({
          success: false,
          message: errorMsg,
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
            message: `"${member_name}" already exists in this class`,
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
          message: `"${member_name}" is already in this class`,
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

        if (existing) {
          const className = existing.class?.class_name || 'another class';
          const teacherName = existing.class?.teacher_name || '';
          const errorMsg = teacherName
            ? `"${member_name}" is already a member of ${className} (Teacher: ${teacherName}) this quarter`
            : `"${member_name}" is already a member of ${className} this quarter`;

          return res.status(400).json({
            success: false,
            message: errorMsg,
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
            message: `"${member_name}" already exists in this class`,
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
