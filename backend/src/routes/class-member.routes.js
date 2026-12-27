const express = require('express');
const router = express.Router();
const classMemberController = require('../controllers/classMemberController');
const authenticate = require('../middleware/auth');
const checkRole = require('../middleware/roleCheck');

router.use(authenticate);

// Case-insensitive member name check across the quarter
router.get('/quarter/:quarter_id/check', classMemberController.checkNameInQuarter);

// Member totals per class for a quarter
router.get('/quarter/:quarter_id/summary', classMemberController.getQuarterSummary);

// Get members by class (quarter comes from the class, not class_members)
router.get('/class/:class_id', classMemberController.getByClass);

// Remove all active members from a class
router.delete('/class/:class_id/all', checkRole('admin', 'ss_secretary'), classMemberController.deleteAllByClass);

// Add a member to a class
router.post('/', checkRole('admin', 'ss_secretary'), classMemberController.create);

// Update a member
router.put('/:id', checkRole('admin', 'ss_secretary'), classMemberController.update);

// Soft-delete a member
router.delete('/:id', checkRole('admin', 'ss_secretary'), classMemberController.delete);

// Restore a soft-deleted member
router.put('/:id/restore', checkRole('admin', 'ss_secretary'), classMemberController.restore);

module.exports = router;
