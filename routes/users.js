const express = require('express');
const User = require('../models/User');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

/**
 * @route   GET /api/users
 * @desc    Get all users (with optional role filter)
 * @access  Admin only
 * @query   role (optional) — filter by 'hotel' or 'agency'
 */
router.get('/', protect, authorize('admin'), async (req, res) => {
  try {
    const filter = {};

    if (req.query.role && ['hotel', 'agency', 'admin'].includes(req.query.role)) {
      filter.role = req.query.role;
    }

    const users = await User.find(filter)
      .select('-password')
      .populate('hotelId', 'name location')
      .sort({ createdAt: -1 });

    res.json({ count: users.length, items: users });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/**
 * @route   GET /api/users/:id
 * @desc    Get single user by ID
 * @access  Admin only
 */
router.get('/:id', protect, authorize('admin'), async (req, res) => {
  try {
    const user = await User.findById(req.params.id)
      .select('-password')
      .populate('hotelId', 'name location');

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    res.json(user);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/**
 * @route   PUT /api/users/:id
 * @desc    Update a user (assign hotelId, toggle isActive, update info)
 * @access  Admin only
 */
router.put('/:id', protect, authorize('admin'), async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    const { name, phone, hotelId, isActive } = req.body;

    if (name !== undefined) user.name = name;
    if (phone !== undefined) user.phone = phone;
    if (hotelId !== undefined) user.hotelId = hotelId || null;
    if (isActive !== undefined) user.isActive = isActive;

    await user.save();

    // Return populated user
    const updatedUser = await User.findById(user._id)
      .select('-password')
      .populate('hotelId', 'name location');

    res.json(updatedUser);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/**
 * @route   DELETE /api/users/:id
 * @desc    Soft-delete a user (set isActive to false)
 * @access  Admin only
 */
router.delete('/:id', protect, authorize('admin'), async (req, res) => {
  try {
    const user = await User.findById(req.params.id);

    if (!user) {
      return res.status(404).json({ message: 'User not found' });
    }

    // Prevent admin from deactivating themselves
    if (user._id.toString() === req.user._id.toString()) {
      return res.status(400).json({ message: 'Cannot deactivate your own account' });
    }

    user.isActive = false;
    await user.save();

    res.json({ message: 'User deactivated successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
