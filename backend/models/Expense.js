// ============================================
// models/Expense.js — Daily Expense Schema
// ============================================

const mongoose = require('mongoose');

const expenseSchema = new mongoose.Schema(
  {
    userId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: [true, 'User ID is required'],
      index: true,
    },
    date: {
      type: String, // Stored as 'YYYY-MM-DD' for easy querying
      required: [true, 'Date is required'],
      match: [/^\d{4}-\d{2}-\d{2}$/, 'Date must be in YYYY-MM-DD format'],
    },

    // --- Expense Categories ---
    breakfast: {
      type: Number,
      default: 0,
      min: [0, 'Breakfast amount cannot be negative'],
    },
    lunch: {
      type: Number,
      default: 0,
      min: [0, 'Lunch amount cannot be negative'],
    },
    dinner: {
      type: Number,
      default: 0,
      min: [0, 'Dinner amount cannot be negative'],
    },
    travel: {
      type: Number,
      default: 0,
      min: [0, 'Travel amount cannot be negative'],
    },
    other: {
      type: Number,
      default: 0,
      min: [0, 'Other amount cannot be negative'],
    },

    // --- Auto-calculated total ---
    total: {
      type: Number,
      default: 0,
    },

    // --- Optional note ---
    note: {
      type: String,
      trim: true,
      maxlength: 200,
    },
  },
  {
    timestamps: true,
  }
);

// --- Compound index: one entry per user per day ---
expenseSchema.index({ userId: 1, date: 1 }, { unique: true });

// --- Middleware: Auto-calculate total before saving ---
expenseSchema.pre('save', function (next) {
  this.total =
    (this.breakfast || 0) +
    (this.lunch || 0) +
    (this.dinner || 0) +
    (this.travel || 0) +
    (this.other || 0);
  next();
});

// Also recalculate on findOneAndUpdate
expenseSchema.pre('findOneAndUpdate', function (next) {
  const update = this.getUpdate();
  if (update.$set) {
    const b = update.$set.breakfast ?? 0;
    const l = update.$set.lunch ?? 0;
    const d = update.$set.dinner ?? 0;
    const t = update.$set.travel ?? 0;
    const o = update.$set.other ?? 0;
    update.$set.total = b + l + d + t + o;
  }
  next();
});

module.exports = mongoose.model('Expense', expenseSchema);
