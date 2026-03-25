// ============================================
// controllers/expenseController.js — Expense CRUD & Analytics
// ============================================

const Expense = require('../models/Expense');
const User = require('../models/User');

/**
 * @desc    Add or update daily expense
 * @route   POST /api/expenses
 * @access  Private
 * 
 * If an entry for the same date already exists, it updates it (upsert).
 */
const addExpense = async (req, res) => {
  try {
    const { date, breakfast, lunch, dinner, travel, other, note } = req.body;

    if (!date) {
      return res.status(400).json({
        success: false,
        message: 'Date is required (YYYY-MM-DD)',
      });
    }

    // Validate date format
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      return res.status(400).json({
        success: false,
        message: 'Date must be in YYYY-MM-DD format',
      });
    }

    // Build expense data with defaults
    const expenseData = {
      breakfast: Number(breakfast) || 0,
      lunch: Number(lunch) || 0,
      dinner: Number(dinner) || 0,
      travel: Number(travel) || 0,
      other: Number(other) || 0,
      note: note || '',
    };

    // Auto-calculate total
    expenseData.total =
      expenseData.breakfast +
      expenseData.lunch +
      expenseData.dinner +
      expenseData.travel +
      expenseData.other;

    // Upsert: update if exists, create if not
    const expense = await Expense.findOneAndUpdate(
      { userId: req.user._id, date },
      { $set: expenseData },
      { new: true, upsert: true, runValidators: true, setDefaultsOnInsert: true }
    );

    // Budget warning check
    let budgetWarning = null;
    if (req.user.monthlyBudget > 0) {
      const monthStart = date.substring(0, 7) + '-01'; // YYYY-MM-01
      const monthEnd = date.substring(0, 7) + '-31';   // YYYY-MM-31

      const monthlyTotal = await Expense.aggregate([
        {
          $match: {
            userId: req.user._id,
            date: { $gte: monthStart, $lte: monthEnd },
          },
        },
        { $group: { _id: null, total: { $sum: '$total' } } },
      ]);

      const spent = monthlyTotal[0]?.total || 0;
      const pct = Math.round((spent / req.user.monthlyBudget) * 100);

      if (pct >= 90) {
        budgetWarning = {
          level: 'critical',
          message: `⚠️ You have spent ${pct}% of your ₹${req.user.monthlyBudget} monthly budget!`,
          spent,
          budget: req.user.monthlyBudget,
        };
      } else if (pct >= 75) {
        budgetWarning = {
          level: 'warning',
          message: `You have used ${pct}% of your monthly budget.`,
          spent,
          budget: req.user.monthlyBudget,
        };
      }
    }

    res.status(201).json({
      success: true,
      message: 'Expense saved successfully',
      data: expense,
      budgetWarning,
    });
  } catch (error) {
    // Handle duplicate key error
    if (error.code === 11000) {
      return res.status(400).json({
        success: false,
        message: 'An expense entry for this date already exists. Use PUT to update.',
      });
    }
    res.status(500).json({
      success: false,
      message: 'Failed to save expense',
      error: error.message,
    });
  }
};

/**
 * @desc    Get expense for a specific date
 * @route   GET /api/expenses/:date
 * @access  Private
 */
const getExpenseByDate = async (req, res) => {
  try {
    const { date } = req.params;

    const expense = await Expense.findOne({
      userId: req.user._id,
      date,
    });

    if (!expense) {
      return res.status(404).json({
        success: false,
        message: `No expense record found for ${date}`,
      });
    }

    res.status(200).json({
      success: true,
      data: expense,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to fetch expense',
      error: error.message,
    });
  }
};

/**
 * @desc    Get all expenses (with optional pagination & date range)
 * @route   GET /api/expenses?page=1&limit=30&from=2026-03-01&to=2026-03-31
 * @access  Private
 */
const getAllExpenses = async (req, res) => {
  try {
    const { page = 1, limit = 30, from, to } = req.query;

    const filter = { userId: req.user._id };

    // Optional date range filter
    if (from || to) {
      filter.date = {};
      if (from) filter.date.$gte = from;
      if (to) filter.date.$lte = to;
    }

    const expenses = await Expense.find(filter)
      .sort({ date: -1 }) // Most recent first
      .skip((page - 1) * limit)
      .limit(Number(limit));

    const total = await Expense.countDocuments(filter);

    res.status(200).json({
      success: true,
      count: expenses.length,
      total,
      page: Number(page),
      totalPages: Math.ceil(total / limit),
      data: expenses,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to fetch expenses',
      error: error.message,
    });
  }
};

/**
 * @desc    Delete expense for a specific date
 * @route   DELETE /api/expenses/:date
 * @access  Private
 */
const deleteExpense = async (req, res) => {
  try {
    const { date } = req.params;

    const expense = await Expense.findOneAndDelete({
      userId: req.user._id,
      date,
    });

    if (!expense) {
      return res.status(404).json({
        success: false,
        message: `No expense found for ${date}`,
      });
    }

    res.status(200).json({
      success: true,
      message: `Expense for ${date} deleted`,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to delete expense',
      error: error.message,
    });
  }
};

/**
 * @desc    Get weekly summary (last 7 days)
 * @route   GET /api/expenses/summary/week
 * @access  Private
 */
const getWeeklySummary = async (req, res) => {
  try {
    const today = new Date();
    const weekAgo = new Date(today);
    weekAgo.setDate(today.getDate() - 6);

    const startDate = weekAgo.toISOString().split('T')[0];
    const endDate = today.toISOString().split('T')[0];

    const expenses = await Expense.find({
      userId: req.user._id,
      date: { $gte: startDate, $lte: endDate },
    }).sort({ date: 1 });

    // Aggregate category totals
    const summary = expenses.reduce(
      (acc, exp) => {
        acc.breakfast += exp.breakfast;
        acc.lunch += exp.lunch;
        acc.dinner += exp.dinner;
        acc.travel += exp.travel;
        acc.other += exp.other;
        acc.total += exp.total;
        return acc;
      },
      { breakfast: 0, lunch: 0, dinner: 0, travel: 0, other: 0, total: 0 }
    );

    // Daily average
    const daysWithData = expenses.length || 1;
    const dailyAverage = Math.round(summary.total / daysWithData);

    // Highest spending day
    let highestDay = null;
    if (expenses.length > 0) {
      const max = expenses.reduce((a, b) => (a.total > b.total ? a : b));
      highestDay = { date: max.date, total: max.total };
    }

    res.status(200).json({
      success: true,
      period: { from: startDate, to: endDate },
      daysTracked: expenses.length,
      summary,
      dailyAverage,
      highestDay,
      dailyBreakdown: expenses,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to get weekly summary',
      error: error.message,
    });
  }
};

/**
 * @desc    Get monthly summary (current or specified month)
 * @route   GET /api/expenses/summary/month?month=2026-03
 * @access  Private
 */
const getMonthlySummary = async (req, res) => {
  try {
    // Default to current month
    const month = req.query.month || new Date().toISOString().substring(0, 7);
    const startDate = month + '-01';
    const endDate = month + '-31';

    const expenses = await Expense.find({
      userId: req.user._id,
      date: { $gte: startDate, $lte: endDate },
    }).sort({ date: 1 });

    // Aggregate
    const summary = expenses.reduce(
      (acc, exp) => {
        acc.breakfast += exp.breakfast;
        acc.lunch += exp.lunch;
        acc.dinner += exp.dinner;
        acc.travel += exp.travel;
        acc.other += exp.other;
        acc.total += exp.total;
        return acc;
      },
      { breakfast: 0, lunch: 0, dinner: 0, travel: 0, other: 0, total: 0 }
    );

    const daysWithData = expenses.length || 1;
    const dailyAverage = Math.round(summary.total / daysWithData);

    // Category-wise analytics (percentages)
    const categories = ['breakfast', 'lunch', 'dinner', 'travel', 'other'];
    const analytics = categories.map((cat) => ({
      category: cat,
      total: summary[cat],
      percentage: summary.total > 0
        ? Math.round((summary[cat] / summary.total) * 100)
        : 0,
    }));

    // Budget tracking
    let budgetInfo = null;
    if (req.user.monthlyBudget > 0) {
      const budget = req.user.monthlyBudget;
      const spent = summary.total;
      const remaining = budget - spent;
      const pct = Math.round((spent / budget) * 100);

      budgetInfo = {
        budget,
        spent,
        remaining,
        percentUsed: pct,
        status: pct >= 100 ? 'exceeded' : pct >= 75 ? 'warning' : 'ok',
      };
    }

    // Highest spending day
    let highestDay = null;
    if (expenses.length > 0) {
      const max = expenses.reduce((a, b) => (a.total > b.total ? a : b));
      highestDay = { date: max.date, total: max.total };
    }

    res.status(200).json({
      success: true,
      month,
      daysTracked: expenses.length,
      summary,
      dailyAverage,
      highestDay,
      categoryAnalytics: analytics,
      budgetInfo,
      dailyBreakdown: expenses,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Failed to get monthly summary',
      error: error.message,
    });
  }
};

/**
 * @desc    Get category-wise analytics for a date range
 * @route   GET /api/expenses/analytics?from=2026-01-01&to=2026-03-31
 * @access  Private
 */
const getCategoryAnalytics = async (req, res) => {
  try {
    const { from, to } = req.query;

    if (!from || !to) {
      return res.status(400).json({
        success: false,
        message: 'Please provide "from" and "to" dates',
      });
    }

    const result = await Expense.aggregate([
      {
        $match: {
          userId: req.user._id,
          date: { $gte: from, $lte: to },
        },
      },
      {
        $group: {
          _id: null,
          totalBreakfast: { $sum: '$breakfast' },
          totalLunch: { $sum: '$lunch' },
          totalDinner: { $sum: '$dinner' },
          totalTravel: { $sum: '$travel' },
          totalOther: { $sum: '$other' },
          grandTotal: { $sum: '$total' },
          count: { $sum: 1 },
        },
      },
    ]);

    if (result.length === 0) {
      return res.status(200).json({
        success: true,
        message: 'No data found for the given range',
        data: null,
      });
    }

    const data = result[0];
    const categories = [
      { name: 'Breakfast', value: data.totalBreakfast },
      { name: 'Lunch', value: data.totalLunch },
      { name: 'Dinner', value: data.totalDinner },
      { name: 'Travel', value: data.totalTravel },
      { name: 'Other', value: data.totalOther },
    ].map((cat) => ({
      ...cat,
      percentage: data.grandTotal > 0
        ? Math.round((cat.value / data.grandTotal) * 100)
        : 0,
    }));

    res.status(200).json({
      success: true,
      period: { from, to },
      daysTracked: data.count,
      grandTotal: data.grandTotal,
      categories,
    });
  } catch (error) {
    res.status(500).json({
      success: false,
      message: 'Analytics failed',
      error: error.message,
    });
  }
};

module.exports = {
  addExpense,
  getExpenseByDate,
  getAllExpenses,
  deleteExpense,
  getWeeklySummary,
  getMonthlySummary,
  getCategoryAnalytics,
};
