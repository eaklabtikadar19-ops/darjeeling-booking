const express = require('express');
const Hotel = require('../models/Hotel');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

/**
 * @route   POST /api/hotels
 * @desc    Create a new hotel
 * @access  Admin only
 */
router.post('/', protect, authorize('admin'), async (req, res) => {
  try {
    const { name, location, description, phone, email, amenities, images, managedBy } = req.body;

    if (!name || !location) {
      return res.status(400).json({ message: 'Please provide hotel name and location' });
    }

    const hotel = await Hotel.create({
      name,
      location,
      description,
      phone,
      email,
      amenities,
      images,
      managedBy,
    });

    res.status(201).json(hotel);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/**
 * @route   GET /api/hotels
 * @desc    Get all active hotels
 * @access  All logged-in users
 */
router.get('/', protect, async (req, res) => {
  try {
    const hotels = await Hotel.find({ isActive: true })
      .populate('managedBy', 'name email phone')
      .sort({ name: 1 });

    res.json({ count: hotels.length, items: hotels });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/**
 * @route   GET /api/hotels/:id
 * @desc    Get single hotel by ID
 * @access  All logged-in users
 */
router.get('/:id', protect, async (req, res) => {
  try {
    const hotel = await Hotel.findById(req.params.id).populate(
      'managedBy',
      'name email phone'
    );

    if (!hotel) {
      return res.status(404).json({ message: 'Hotel not found' });
    }

    res.json(hotel);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/**
 * @route   PUT /api/hotels/:id
 * @desc    Update a hotel
 * @access  Admin or the hotel's own manager
 */
router.put('/:id', protect, authorize('admin', 'hotel'), async (req, res) => {
  try {
    const hotel = await Hotel.findById(req.params.id);

    if (!hotel) {
      return res.status(404).json({ message: 'Hotel not found' });
    }

    // Hotel managers can only update their own hotel
    if (
      req.user.role === 'hotel' &&
      (!req.user.hotelId || req.user.hotelId.toString() !== hotel._id.toString())
    ) {
      return res.status(403).json({ message: 'Not authorized to update this hotel' });
    }

    const { name, location, description, phone, email, amenities, images, managedBy } = req.body;

    if (name !== undefined) hotel.name = name;
    if (location !== undefined) hotel.location = location;
    if (description !== undefined) hotel.description = description;
    if (phone !== undefined) hotel.phone = phone;
    if (email !== undefined) hotel.email = email;
    if (amenities !== undefined) hotel.amenities = amenities;
    if (images !== undefined) hotel.images = images;
    // Only admin can change who manages the hotel
    if (managedBy !== undefined && req.user.role === 'admin') {
      hotel.managedBy = managedBy;
    }

    await hotel.save();

    res.json(hotel);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/**
 * @route   DELETE /api/hotels/:id
 * @desc    Soft-delete a hotel (set isActive to false)
 * @access  Admin only
 */
router.delete('/:id', protect, authorize('admin'), async (req, res) => {
  try {
    const hotel = await Hotel.findById(req.params.id);

    if (!hotel) {
      return res.status(404).json({ message: 'Hotel not found' });
    }

    hotel.isActive = false;
    await hotel.save();

    res.json({ message: 'Hotel deactivated successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
