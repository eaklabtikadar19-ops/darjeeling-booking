const express = require('express');
const Room = require('../models/Room');
const Booking = require('../models/Booking');
const Hotel = require('../models/Hotel');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

/**
 * @route   POST /api/rooms
 * @desc    Create a new room
 * @access  Admin or Hotel manager
 */
router.post('/', protect, authorize('admin', 'hotel'), async (req, res) => {
  try {
    const { hotel, roomNumber, type, pricePerNight, maxGuests, description } = req.body;

    if (!hotel || !roomNumber || !type || pricePerNight === undefined || !maxGuests) {
      return res.status(400).json({
        message: 'Please provide hotel, roomNumber, type, pricePerNight, and maxGuests',
      });
    }

    // Hotel managers can only add rooms to their own hotel
    if (req.user.role === 'hotel') {
      if (!req.user.hotelId || req.user.hotelId.toString() !== hotel) {
        return res.status(403).json({ message: 'Not authorized to add rooms to this hotel' });
      }
    }

    // Verify hotel exists
    const hotelDoc = await Hotel.findById(hotel);
    if (!hotelDoc || !hotelDoc.isActive) {
      return res.status(404).json({ message: 'Hotel not found or inactive' });
    }

    const room = await Room.create({
      hotel,
      roomNumber,
      type,
      pricePerNight,
      maxGuests,
      description,
    });

    res.status(201).json(room);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({
        message: 'A room with this number already exists in this hotel',
      });
    }
    res.status(500).json({ message: error.message });
  }
});

/**
 * @route   GET /api/rooms/hotel/:hotelId
 * @desc    Get all active rooms for a specific hotel
 * @access  All logged-in users
 */
router.get('/hotel/:hotelId', protect, async (req, res) => {
  try {
    const rooms = await Room.find({
      hotel: req.params.hotelId,
      isActive: true,
    })
      .populate('hotel', 'name location phone')
      .sort({ roomNumber: 1 });

    res.json({ count: rooms.length, items: rooms });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/**
 * @route   GET /api/rooms/available
 * @desc    Get rooms available for a date range
 * @access  All logged-in users
 * @query   checkIn (required), checkOut (required), hotelId (optional)
 */
router.get('/available', protect, async (req, res) => {
  try {
    const { checkIn, checkOut, hotelId } = req.query;

    if (!checkIn || !checkOut) {
      return res.status(400).json({
        message: 'Please provide checkIn and checkOut query parameters',
      });
    }

    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);

    if (isNaN(checkInDate.getTime()) || isNaN(checkOutDate.getTime())) {
      return res.status(400).json({ message: 'Invalid date format' });
    }

    if (checkInDate >= checkOutDate) {
      return res.status(400).json({ message: 'checkIn must be before checkOut' });
    }

    // Find all bookings that overlap the requested date range
    // Overlap condition: booking.checkIn < requestedCheckOut AND booking.checkOut > requestedCheckIn
    const overlapQuery = {
      status: { $in: ['pending', 'confirmed'] },
      checkIn: { $lt: checkOutDate },
      checkOut: { $gt: checkInDate },
    };

    const overlappingBookings = await Booking.find(overlapQuery).select('room');
    const bookedRoomIds = overlappingBookings.map((b) => b.room);

    // Build room query — active rooms not in booked list
    const roomQuery = {
      isActive: true,
      _id: { $nin: bookedRoomIds },
    };

    if (hotelId) {
      roomQuery.hotel = hotelId;
    }

    const rooms = await Room.find(roomQuery)
      .populate('hotel', 'name location phone')
      .sort({ pricePerNight: 1 });

    res.json({ count: rooms.length, items: rooms });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/**
 * @route   PUT /api/rooms/:id
 * @desc    Update a room
 * @access  Admin or Hotel manager
 */
router.put('/:id', protect, authorize('admin', 'hotel'), async (req, res) => {
  try {
    const room = await Room.findById(req.params.id);

    if (!room) {
      return res.status(404).json({ message: 'Room not found' });
    }

    // Hotel managers can only update rooms of their own hotel
    if (req.user.role === 'hotel') {
      if (!req.user.hotelId || req.user.hotelId.toString() !== room.hotel.toString()) {
        return res.status(403).json({ message: 'Not authorized to update this room' });
      }
    }

    const { roomNumber, type, pricePerNight, maxGuests, description } = req.body;

    if (roomNumber !== undefined) room.roomNumber = roomNumber;
    if (type !== undefined) room.type = type;
    if (pricePerNight !== undefined) room.pricePerNight = pricePerNight;
    if (maxGuests !== undefined) room.maxGuests = maxGuests;
    if (description !== undefined) room.description = description;

    await room.save();

    res.json(room);
  } catch (error) {
    if (error.code === 11000) {
      return res.status(400).json({
        message: 'A room with this number already exists in this hotel',
      });
    }
    res.status(500).json({ message: error.message });
  }
});

/**
 * @route   DELETE /api/rooms/:id
 * @desc    Soft-delete a room (set isActive to false)
 * @access  Admin or Hotel manager
 */
router.delete('/:id', protect, authorize('admin', 'hotel'), async (req, res) => {
  try {
    const room = await Room.findById(req.params.id);

    if (!room) {
      return res.status(404).json({ message: 'Room not found' });
    }

    // Hotel managers can only delete rooms of their own hotel
    if (req.user.role === 'hotel') {
      if (!req.user.hotelId || req.user.hotelId.toString() !== room.hotel.toString()) {
        return res.status(403).json({ message: 'Not authorized to delete this room' });
      }
    }

    room.isActive = false;
    await room.save();

    res.json({ message: 'Room deactivated successfully' });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
