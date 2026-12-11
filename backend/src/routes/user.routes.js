const express = require('express');
const router = express.Router();
const supabase = require('../config/database');
const authenticate = require('../middleware/auth');
const checkRole = require('../middleware/roleCheck');
const { hashPassword } = require('../utils/passwordHelper');

router.use(authenticate);

// Get all users (admin only)
router.get('/', checkRole('admin'), async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('id, email, full_name, role, is_active, created_at')
      .order('created_at', { ascending: false });

    if (error) throw error;

    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

// Get secretaries (for class assignment)
router.get('/secretaries', async (req, res, next) => {
  try {
    const { data, error } = await supabase
      .from('users')
      .select('id, full_name, email')
      .eq('role', 'ss_secretary')
      .eq('is_active', true)
      .order('full_name');

    if (error) throw error;

    res.json({ success: true, data });
  } catch (error) {
    next(error);
  }
});

// Create user (admin only)
router.post('/', checkRole('admin'), async (req, res, next) => {
  try {
    const { email, password, full_name, role } = req.body;

    if (!email || !password || !full_name) {
      return res.status(400).json({
        success: false,
        message: 'Email, password, and full name are required',
      });
    }

    const validRoles = ['admin', 'ss_secretary', 'viewer'];
    const userRole = role || 'viewer';
    if (!validRoles.includes(userRole)) {
      return res.status(400).json({
        success: false,
        message: `Invalid role. Must be one of: ${validRoles.join(', ')}`,
      });
    }

    const normalizedEmail = email.trim().toLowerCase();

    const { data: existingUser } = await supabase
      .from('users')
      .select('id')
      .ilike('email', normalizedEmail)
      .single();

    if (existingUser) {
      return res.status(409).json({
        success: false,
        message: 'User with this email already exists',
      });
    }

    const password_hash = await hashPassword(password);

    const { data, error } = await supabase
      .from('users')
      .insert([{ email: normalizedEmail, password_hash, full_name: full_name.trim(), role: userRole, is_active: true }])
      .select('id, email, full_name, role, is_active, created_at')
      .single();

    if (error) throw error;

    res.status(201).json({
      success: true,
      message: 'User created successfully',
      data,
    });
  } catch (error) {
    next(error);
  }
});

// Update user (admin only)
router.put('/:id', checkRole('admin'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const { password, ...rest } = req.body;

    const updates = { ...rest };

    // If a new password was provided, hash it before saving
    if (password) {
      updates.password_hash = await hashPassword(password);
    }

    // Never send raw 'password' field to Supabase
    delete updates.password;

    const { data, error } = await supabase
      .from('users')
      .update(updates)
      .eq('id', id)
      .select('id, email, full_name, role, is_active, created_at')
      .single();

    if (error) throw error;

    res.json({
      success: true,
      message: 'User updated successfully',
      data
    });
  } catch (error) {
    next(error);
  }
});

// Delete user (admin only)
router.delete('/:id', checkRole('admin'), async (req, res, next) => {
  try {
    const { id } = req.params;
    const currentUserId = req.user.userId;

    if (id === currentUserId) {
      return res.status(400).json({
        success: false,
        message: 'You cannot delete your own account',
      });
    }

    const { data: existingUser, error: fetchError } = await supabase
      .from('users')
      .select('id, email')
      .eq('id', id)
      .single();

    if (fetchError || !existingUser) {
      return res.status(404).json({
        success: false,
        message: 'User not found',
      });
    }

    const { error: deleteError } = await supabase
      .from('users')
      .delete()
      .eq('id', id);

    if (deleteError) throw deleteError;

    res.json({
      success: true,
      message: 'User deleted successfully',
    });
  } catch (error) {
    next(error);
  }
});

module.exports = router;