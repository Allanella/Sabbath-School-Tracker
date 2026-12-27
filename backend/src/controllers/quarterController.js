const supabase = require('../config/database');
const { nameKey: memberNameKey } = require('../utils/memberNameUtils');

const normalizeName = (value) => String(value || '').trim().toLowerCase();

const copyQuarterClassesAndMembers = async (sourceQuarterId, targetQuarterId) => {
  const { data: sourceClasses, error: classesError } = await supabase
    .from('classes')
    .select('*')
    .eq('quarter_id', sourceQuarterId)
    .is('deleted_at', null);

  if (classesError) throw classesError;

  const { data: existingTargetClasses, error: targetError } = await supabase
    .from('classes')
    .select('id, class_name')
    .eq('quarter_id', targetQuarterId)
    .is('deleted_at', null);

  if (targetError) throw targetError;

  const targetByName = new Map(
    (existingTargetClasses || []).map((cls) => [normalizeName(cls.class_name), cls])
  );

  let totalClassesCopied = 0;
  let totalMembersCopied = 0;

  for (const sourceClass of sourceClasses || []) {
    let targetClass = targetByName.get(normalizeName(sourceClass.class_name));

    if (!targetClass) {
      const { data: newClass, error: newClassError } = await supabase
        .from('classes')
        .insert({
          quarter_id: targetQuarterId,
          class_name: sourceClass.class_name,
          teacher_name: sourceClass.teacher_name || '',
          secretary_name: sourceClass.secretary_name || '',
          secretary_id: sourceClass.secretary_id || null,
          church_name: sourceClass.church_name || 'Kanyanya SDA Church',
          is_active: true,
        })
        .select()
        .single();

      if (newClassError) {
        console.error(`Error creating class ${sourceClass.class_name}:`, newClassError);
        continue;
      }

      targetClass = newClass;
      targetByName.set(normalizeName(newClass.class_name), newClass);
      totalClassesCopied += 1;
    }

    const { data: sourceMembers, error: membersError } = await supabase
      .from('class_members')
      .select('member_name, is_active')
      .eq('class_id', sourceClass.id)
      .or('is_active.eq.true,is_active.is.null');

    if (membersError) {
      console.error(`Error fetching members for class ${sourceClass.class_name}:`, membersError);
      continue;
    }

    const { data: existingMembers } = await supabase
      .from('class_members')
      .select('member_name')
      .eq('class_id', targetClass.id);

    const existingKeys = new Set((existingMembers || []).map((m) => memberNameKey(m.member_name)));
    const seenSourceKeys = new Set();
    const membersToInsert = (sourceMembers || [])
      .filter((member) => {
        const key = memberNameKey(member.member_name);
        if (!key || existingKeys.has(key) || seenSourceKeys.has(key)) return false;
        seenSourceKeys.add(key);
        return true;
      })
      .map((member) => ({
        class_id: targetClass.id,
        member_name: member.member_name,
        is_active: true,
      }));

    if (membersToInsert.length === 0) continue;

    const { data: newMembers, error: insertMembersError } = await supabase
      .from('class_members')
      .insert(membersToInsert)
      .select();

    if (insertMembersError) {
      console.error(`Error inserting members for ${targetClass.class_name}:`, insertMembersError);
    } else if (newMembers) {
      totalMembersCopied += newMembers.length;
    }
  }

  return {
    classes_copied: totalClassesCopied,
    members_copied: totalMembersCopied,
  };
};

const quarterController = {
  // Create new quarter with optional class/member copying from a previous quarter
  create: async (req, res, next) => {
    try {
      const { name, year, start_date, end_date, copy_from_quarter_id } = req.body;

      if (!name || !year || !start_date || !end_date) {
        return res.status(400).json({
          success: false,
          message: 'name, year, start_date, and end_date are required fields.'
        });
      }

      // 1. Check for duplicates
      const { data: existing } = await supabase
        .from('quarters')
        .select('id')
        .eq('name', name)
        .eq('year', parseInt(year, 10))
        .maybeSingle();

      if (existing) {
        return res.status(409).json({
          success: false,
          message: `Quarter ${name} for year ${year} already exists.`
        });
      }

      // 2. Insert new quarter
      const { data: newQuarter, error: createError } = await supabase
        .from('quarters')
        .insert([
          {
            name,
            year: parseInt(year, 10),
            start_date,
            end_date,
            is_active: false
          }
        ])
        .select()
        .single();

      if (createError) throw createError;

      let copyResult = { classes_copied: 0, members_copied: 0 };

      if (copy_from_quarter_id) {
        copyResult = await copyQuarterClassesAndMembers(copy_from_quarter_id, newQuarter.id);
      }

      return res.status(201).json({
        success: true,
        message: `Quarter created successfully.${
          copy_from_quarter_id
            ? ` Copied ${copyResult.classes_copied} classes and ${copyResult.members_copied} members.`
            : ''
        }`,
        data: {
          ...newQuarter,
          copied_classes_count: copyResult.classes_copied,
          copied_members_count: copyResult.members_copied,
        }
      });
    } catch (error) {
      next(error);
    }
  },

  // Get all quarters
  getAll: async (req, res, next) => {
    try {
      const { data, error } = await supabase
        .from('quarters')
        .select('*')
        .order('year', { ascending: false })
        .order('name', { ascending: false });

      if (error) throw error;

      return res.json({
        success: true,
        data: data || []
      });
    } catch (error) {
      next(error);
    }
  },

  // Get active quarter
  getActive: async (req, res, next) => {
    try {
      const { data, error } = await supabase
        .from('quarters')
        .select('*')
        .eq('is_active', true)
        .maybeSingle();

      if (error) throw error;

      return res.json({
        success: true,
        data: data || null
      });
    } catch (error) {
      next(error);
    }
  },

  // Set active quarter
  setActive: async (req, res, next) => {
    try {
      const { quarter_id } = req.body;

      if (!quarter_id) {
        return res.status(400).json({
          success: false,
          message: 'quarter_id is required'
        });
      }

      // Deactivate currently active quarter
      const { error: deactivateError } = await supabase
        .from('quarters')
        .update({ is_active: false })
        .eq('is_active', true);

      if (deactivateError) throw deactivateError;

      // Activate target quarter
      const { data, error } = await supabase
        .from('quarters')
        .update({ is_active: true })
        .eq('id', quarter_id)
        .select()
        .single();

      if (error) throw error;

      return res.json({
        success: true,
        message: 'Active quarter updated',
        data
      });
    } catch (error) {
      next(error);
    }
  },

  // Copy classes and active members from a source quarter to a target quarter
  copyMembers: async (req, res, next) => {
    try {
      const { source_quarter_id, target_quarter_id } = req.body;

      console.log('Copying quarter data:', { source_quarter_id, target_quarter_id });

      if (!source_quarter_id || !target_quarter_id) {
        return res.status(400).json({
          success: false,
          message: 'source_quarter_id and target_quarter_id are required'
        });
      }

      const copyResult = await copyQuarterClassesAndMembers(source_quarter_id, target_quarter_id);

      return res.json({
        success: true,
        message: 'Quarter data copied successfully',
        data: copyResult
      });
    } catch (error) {
      next(error);
    }
  }
};

module.exports = quarterController;