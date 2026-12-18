const supabase = require('../config/database');

const normalizeName = (name) => String(name || '').trim().replace(/\s+/g, ' ');

const classMemberController = {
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

      // Extra safety: unique by lowercased name within the class
      const seen = new Set();
      const unique = (data || []).filter((member) => {
        const key = normalizeName(member.member_name).toLowerCase();
        if (!key || seen.has(key)) return false;
        seen.add(key);
        return true;
      });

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

      // Get the quarter of the target class (quarter_id is on classes, not class_members)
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

      // If the same name was soft-deleted in THIS class, restore instead of inserting again
      const { data: inactiveInClass } = await supabase
        .from('class_members')
        .select('id, member_name, is_active')
        .eq('class_id', class_id)
        .ilike('member_name', member_name)
        .eq('is_active', false)
        .limit(1);

      if (inactiveInClass && inactiveInClass.length > 0) {
        const { data: restored, error: restoreError } = await supabase
          .from('class_members')
          .update({ is_active: true, member_name })
          .eq('id', inactiveInClass[0].id)
          .select()
          .single();

        if (restoreError) throw restoreError;

        return res.status(200).json({
          success: true,
          message: 'Member restored to class',
          data: restored,
        });
      }

      // Block duplicate active member in the same class
      const { data: sameClassActive } = await supabase
        .from('class_members')
        .select('id')
        .eq('class_id', class_id)
        .ilike('member_name', member_name)
        .or('is_active.eq.true,is_active.is.null')
        .limit(1);

      if (sameClassActive && sameClassActive.length > 0) {
        return res.status(400).json({
          success: false,
          message: `"${member_name}" is already in this class`,
        });
      }

      // Block duplicate active member in ANY class of the same quarter
      if (targetClass.quarter_id) {
        const { data: existingMembers, error: checkError } = await supabase
          .from('class_members')
          .select(`
            id,
            class_id,
            member_name,
            is_active,
            class:classes!inner (
              class_name,
              teacher_name,
              quarter_id
            )
          `)
          .ilike('member_name', member_name)
          .eq('class.quarter_id', targetClass.quarter_id)
          .or('is_active.eq.true,is_active.is.null');

        if (checkError) {
          console.error('Error checking existing member:', checkError);
        }

        const existing = existingMembers && existingMembers.length > 0 ? existingMembers[0] : null;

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

        // Surface schema-cache mistakes clearly
        if (error.message && error.message.includes('quarter_id')) {
          return res.status(500).json({
            success: false,
            message: 'Member create failed due to an outdated API field. Please retry after the latest deploy.',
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

      // Duplicate name in same class
      const { data: sameClass } = await supabase
        .from('class_members')
        .select('id')
        .eq('class_id', currentMember.class_id)
        .ilike('member_name', member_name)
        .or('is_active.eq.true,is_active.is.null')
        .neq('id', id)
        .limit(1);

      if (sameClass && sameClass.length > 0) {
        return res.status(400).json({
          success: false,
          message: `"${member_name}" is already in this class`,
        });
      }

      // Duplicate name elsewhere in the same quarter
      if (quarterId) {
        const { data: existingMembers } = await supabase
          .from('class_members')
          .select(`
            id,
            member_name,
            class:classes!inner (
              class_name,
              teacher_name,
              quarter_id
            )
          `)
          .ilike('member_name', member_name)
          .eq('class.quarter_id', quarterId)
          .or('is_active.eq.true,is_active.is.null')
          .neq('id', id);

        const existing = existingMembers && existingMembers.length > 0 ? existingMembers[0] : null;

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
