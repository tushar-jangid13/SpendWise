import { createAsyncRouter } from '../async-router.js';
import { userRows } from '../database.js';

const router = createAsyncRouter();

function csvCell(value) {
  let text = String(value ?? '');
  if (/^\s*[=+\-@\t\r]/.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}

// Export expenses to CSV
router.get('/csv', async (req, res) => {
  const { account_type } = req.query;
  let expenses = await userRows(req, 'expenses');
  if (account_type && account_type !== 'all') {
    expenses = expenses.filter(e => e.account_type === account_type);
  }

  const headers = ['ID', 'Date', 'Title', 'Category', 'Amount (INR)', 'Payment Method', 'Account Type', 'Vendor', 'GST Rate %', 'Note'];
  const rows = expenses.map(e => [
    e.id, e.date, e.title, e.category || 'General', e.amount, e.payment_method || 'UPI',
    e.account_type || 'personal', e.vendor || '', e.gst_rate || 0, e.note || ''
  ].map(csvCell).join(','));

  const csvContent = [headers.map(csvCell).join(','), ...rows].join('\n');

  res.setHeader('Content-Type', 'text/csv');
  res.setHeader('Content-Disposition', 'attachment; filename="spendwise-expenses.csv"');
  res.status(200).send(csvContent);
});

// JSON Report for PDF / Print view
router.get('/report', async (req, res) => {
  const [expenses, incomes, budgets] = await Promise.all([userRows(req, 'expenses'), userRows(req, 'incomes'), userRows(req, 'categories')]);

  const totalSpent = expenses.reduce((s, e) => s + Number(e.amount || 0), 0);
  const totalIncome = incomes.reduce((s, i) => s + Number(i.amount || 0), 0);
  const netSavings = totalIncome - totalSpent;

  res.json({
    success: true,
    reportDate: new Date().toISOString(),
    period: 'November 2026',
    totalSpent,
    totalIncome,
    netSavings,
    expensesCount: expenses.length,
    expenses
  });
});

export default router;
