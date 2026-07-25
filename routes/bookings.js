const express = require('express');
const mongoose = require('mongoose');
const Booking = require('../models/Booking');
const Room = require('../models/Room');
const { protect, authorize } = require('../middleware/auth');

const router = express.Router();

/**
 * @route   POST /api/bookings
 * @desc    Create a new booking (with transaction for double-booking prevention)
 * @access  Agency only
 */
router.post('/', protect, authorize('agency'), async (req, res) => {
  const session = await mongoose.startSession();
  session.startTransaction();

  try {
    const { room, checkIn, checkOut, guestName, guestPhone, numberOfGuests, notes } = req.body;

    if (!room || !checkIn || !checkOut || !guestName || !numberOfGuests) {
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({
        message: 'Please provide room, checkIn, checkOut, guestName, and numberOfGuests',
      });
    }

    const checkInDate = new Date(checkIn);
    const checkOutDate = new Date(checkOut);

    if (isNaN(checkInDate.getTime()) || isNaN(checkOutDate.getTime())) {
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({ message: 'Invalid date format' });
    }

    if (checkInDate >= checkOutDate) {
      await session.abortTransaction();
      session.endSession();
      return res.status(400).json({ message: 'Check-in date must be before check-out date' });
    }

    // Fetch the room within the transaction
    const roomDoc = await Room.findById(room).session(session);

    if (!roomDoc || !roomDoc.isActive) {
      await session.abortTransaction();
      session.endSession();
      return res.status(404).json({ message: 'Room not found or inactive' });
    }

    // Check for overlapping bookings within the transaction (CRITICAL)
    // Overlap: existing.checkIn < requestedCheckOut AND existing.checkOut > requestedCheckIn
    const conflictingBooking = await Booking.findOne({
      room: room,
      status: { $in: ['pending', 'confirmed'] },
      checkIn: { $lt: checkOutDate },
      checkOut: { $gt: checkInDate },
    }).session(session);

    if (conflictingBooking) {
      await session.abortTransaction();
      session.endSession();
      return res.status(409).json({
        message: 'Room is already booked for the requested dates',
        conflict: {
          checkIn: conflictingBooking.checkIn,
          checkOut: conflictingBooking.checkOut,
          status: conflictingBooking.status,
        },
      });
    }

    // Calculate total price: number of nights × price per night
    const nights = Math.ceil(
      (checkOutDate.getTime() - checkInDate.getTime()) / (1000 * 60 * 60 * 24)
    );
    const totalPrice = nights * roomDoc.pricePerNight;

    // Create booking inside the transaction
    const bookingData = {
      room: roomDoc._id,
      hotel: roomDoc.hotel,
      agency: req.user._id,
      checkIn: checkInDate,
      checkOut: checkOutDate,
      guestName,
      guestPhone,
      numberOfGuests,
      totalPrice,
      notes,
      status: 'pending',
    };

    const booking = await Booking.create([bookingData], { session });

    // Commit the transaction
    await session.commitTransaction();
    session.endSession();

    // Populate the response
    const populatedBooking = await Booking.findById(booking[0]._id)
      .populate('room', 'roomNumber type pricePerNight')
      .populate('hotel', 'name location phone')
      .populate('agency', 'name email phone');

    res.status(201).json(populatedBooking);
  } catch (error) {
    await session.abortTransaction();
    session.endSession();
    res.status(500).json({ message: error.message });
  }
});

/**
 * @route   GET /api/bookings
 * @desc    Get bookings filtered by user role
 * @access  Protected (role-based filtering)
 */
router.get('/', protect, async (req, res) => {
  try {
    let filter = {};

    if (req.user.role === 'agency') {
      // Agencies see only their own bookings
      filter.agency = req.user._id;
    } else if (req.user.role === 'hotel') {
      // Hotel managers see only their hotel's bookings
      if (!req.user.hotelId) {
        return res.status(400).json({ message: 'No hotel associated with this account' });
      }
      filter.hotel = req.user.hotelId;
    }
    // Admin sees all bookings (no filter)

    const bookings = await Booking.find(filter)
      .populate('room', 'roomNumber type')
      .populate('hotel', 'name location')
      .populate('agency', 'name phone')
      .sort({ createdAt: -1 });

    res.json({ count: bookings.length, items: bookings });
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/**
 * @route   GET /api/bookings/:id
 * @desc    Get single booking (fully populated)
 * @access  Protected
 */
router.get('/:id', protect, async (req, res) => {
  try {
    const booking = await Booking.findById(req.params.id)
      .populate('room', 'roomNumber type pricePerNight maxGuests description')
      .populate('hotel', 'name location phone email')
      .populate('agency', 'name email phone');

    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    // Restrict access based on role
    if (
      req.user.role === 'agency' &&
      booking.agency._id.toString() !== req.user._id.toString()
    ) {
      return res.status(403).json({ message: 'Not authorized to view this booking' });
    }

    if (
      req.user.role === 'hotel' &&
      (!req.user.hotelId || booking.hotel._id.toString() !== req.user.hotelId.toString())
    ) {
      return res.status(403).json({ message: 'Not authorized to view this booking' });
    }

    res.json(booking);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

/**
 * @route   PATCH /api/bookings/:id/status
 * @desc    Update booking status
 * @access  Protected
 *          - hotel can set: confirmed, cancelled, completed
 *          - agency can only cancel their own pending bookings
 */
router.patch('/:id/status', protect, async (req, res) => {
  try {
    const { status } = req.body;

    if (!status) {
      return res.status(400).json({ message: 'Please provide a status' });
    }

    const booking = await Booking.findById(req.params.id);

    if (!booking) {
      return res.status(404).json({ message: 'Booking not found' });
    }

    // --- Role-based status update rules ---

    if (req.user.role === 'agency') {
      // Agency can only cancel their own pending bookings
      if (booking.agency.toString() !== req.user._id.toString()) {
        return res.status(403).json({ message: 'Not authorized to update this booking' });
      }
      if (status !== 'cancelled') {
        return res.status(403).json({ message: 'Agencies can only cancel bookings' });
      }
      if (booking.status !== 'pending') {
        return res.status(400).json({
          message: 'Only pending bookings can be cancelled by agencies',
        });
      }
    } else if (req.user.role === 'hotel') {
      // Hotel manager can set: confirmed, cancelled, completed
      if (!req.user.hotelId || booking.hotel.toString() !== req.user.hotelId.toString()) {
        return res.status(403).json({ message: 'Not authorized to update this booking' });
      }
      if (!['confirmed', 'cancelled', 'completed'].includes(status)) {
        return res.status(400).json({
          message: 'Hotel can only set status to confirmed, cancelled, or completed',
        });
      }
    } else if (req.user.role === 'admin') {
      // Admin can set any valid status
      if (!['pending', 'confirmed', 'cancelled', 'completed'].includes(status)) {
        return res.status(400).json({ message: 'Invalid status value' });
      }
    } else {
      return res.status(403).json({ message: 'Not authorized to update booking status' });
    }

    booking.status = status;
    await booking.save();

    const updatedBooking = await Booking.findById(booking._id)
      .populate('room', 'roomNumber type')
      .populate('hotel', 'name location')
      .populate('agency', 'name phone');

    res.json(updatedBooking);
  } catch (error) {
    res.status(500).json({ message: error.message });
  }
});

module.exports = router;
