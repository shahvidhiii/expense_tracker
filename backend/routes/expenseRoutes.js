// ============================================
// routes/expenseRoutes.js — Expense API Routes
// ============================================

const express = require('express');
const router = express.Router();
const {
  addExpense,
  getExpenseByDate,
  getAllExpenses,
  deleteExpense,
  getWeeklySummary,
  getMonthlySummary,
  getCategoryAnalytics,
} = require('../controllers/expenseController');
const { protect } = require('../middleware/auth');

// All expense routes are protected
router.use(protect);

// Summary & Analytics routes (defined BEFORE /:date to avoid route conflicts)
router.get('/summary/week', getWeeklySummary);
router.get('/summary/month', getMonthlySummary);
router.get('/analytics', getCategoryAnalytics);

// CRUD routes
router.post('/', addExpense);
router.get('/', getAllExpenses);
router.get('/:date', getExpenseByDate);
router.delete('/:date', deleteExpense);

module.exports = router;
