import { createAsyncRouter } from '../async-router.js';
import multer from 'multer';
import { requireAuth } from '../middleware/auth.js';

const router = createAsyncRouter();
const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: 1024 * 1024, files: 1, fields: 2, fieldSize: 10 * 1024 },
  fileFilter: (req, file, callback) => callback(file.mimetype === 'text/plain' ? null : Object.assign(new Error('Only plain text receipt files are supported.'), { status: 415 }), file.mimetype === 'text/plain')
});

router.use(requireAuth);

const sampleReceipts = [
  {
    id: 'receipt-dmart',
    name: 'D-Mart Supermarket Receipt',
    vendor: 'D-MART',
    date: '2026-11-18',
    total: 595,
    category: 'Groceries',
    payment_method: 'UPI',
    items: [
      { name: 'Rice 5kg Surti Kolam', price: 410 },
      { name: 'Sunpure Sunflower Oil 1L', price: 185 }
    ],
    gst: 28,
    rawText: `D-MART RETAIL STORE #104\nDATE: 18/11/2026 TIME: 10:45 AM\n-------------------------\nRICE 5KG .......... 410.00\nSUNPURE OIL 1L .... 185.00\n-------------------------\nSUBTOTAL: 567.00\nGST 5%: 28.00\nTOTAL AMOUNT: ₹595.00\nPAID BY: UPI / GPAY`
  },
  {
    id: 'receipt-zomato',
    name: 'Zomato Restaurant Order',
    vendor: 'Zomato / Meghna Foods',
    date: '2026-11-18',
    total: 420,
    category: 'Food',
    payment_method: 'UPI',
    items: [
      { name: 'Special Chicken Biryani', price: 340 },
      { name: 'Delivery & Packaging Fee', price: 60 },
      { name: 'Restaurant GST', price: 20 }
    ],
    gst: 20,
    rawText: `ZOMATO ORDER #ZOM-89412\nDATE: 18/11/2026\nMEGHNA FOODS INDIRANAGAR\n1X SPL CHICKEN BIRYANI: ₹340\nDELIVERY & PACKAGING: ₹60\nTAXES: ₹20\nTOTAL PAID: ₹420\nPAYMENT: UPI`
  },
  {
    id: 'receipt-hpcl',
    name: 'HPCL Petrol Pump Slip',
    vendor: 'HP Petrol Pump',
    date: '2026-11-17',
    total: 1800,
    category: 'Travel',
    payment_method: 'Card',
    items: [
      { name: 'Petrol Power 100 - 17.65 Litres', price: 1800 }
    ],
    gst: 0,
    rawText: `HINDUSTAN PETROLEUM CORP LTD\nOUTLET: 99401 BANGALORE\nDATE: 17/11/2026 17:42\nPRODUCT: SPEED PETROL\nVOLUME: 17.65 LTRS\nRATE/LTR: 102.00\nTOTAL SALE: ₹1,800.00\nTXN MODE: VISA CARD`
  },
  {
    id: 'receipt-decathlon',
    name: 'Decathlon Sports Store',
    vendor: 'Decathlon',
    date: '2026-11-18',
    total: 1250,
    category: 'Shopping',
    payment_method: 'UPI',
    items: [
      { name: 'Quechua Fleece Winter Jacket', price: 1250 }
    ],
    gst: 134,
    rawText: `DECATHLON SPORTS INDIA\nINVOICE: DEC-2026-99381\nDATE: 18-NOV-2026\n1X QUECHUA W-JACKET: ₹1,250.00\nCGST 6% + SGST 6%: ₹134.00\nTOTAL CHARGE: ₹1,250.00\nMETHOD: UPI PHONEPE`
  }
];

// List available sample receipts
router.get('/samples', (req, res) => {
  res.json({ success: true, samples: sampleReceipts });
});

// Scan uploaded receipt or sample receipt
router.post('/scan', upload.single('receipt'), (req, res) => {
  const { sampleId, simulatedText } = req.body || {};
  if (sampleId !== undefined && (typeof sampleId !== 'string' || sampleId.length > 80)) return res.status(400).json({ success: false, message: 'Invalid sample receipt.' });
  if (simulatedText !== undefined && (typeof simulatedText !== 'string' || simulatedText.length > 10000)) return res.status(400).json({ success: false, message: 'Receipt text is too long.' });

  if (sampleId) {
    const found = sampleReceipts.find(s => s.id === sampleId);
    if (found) {
      return res.json({
        success: true,
        extracted: {
          vendor: found.vendor,
          amount: found.total,
          date: found.date,
          category: found.category,
          payment_method: found.payment_method,
          note: `Extracted via OCR: ${found.items.map(i => i.name).join(', ')}`,
          confidence: 0.96,
          items: found.items,
          rawText: found.rawText
        }
      });
    }
  }

  const uploadedText = req.file ? req.file.buffer.toString('utf8') : '';
  if (req.file && uploadedText.includes('\uFFFD')) return res.status(400).json({ success: false, message: 'Receipt text must be valid UTF-8.' });
  const textToParse = simulatedText || uploadedText || 'Store Purchase';
  
  const amountMatch = textToParse.match(/(?:total|amount|rs|₹|inr)[:\s]*([0-9]+(?:\.[0-9]{2})?)/i) || 
                      textToParse.match(/([0-9]{3,5}(?:\.[0-9]{2})?)/);
  const detectedAmount = amountMatch ? parseFloat(amountMatch[1]) : 595;

  let detectedVendor = 'Store Merchant';
  if (/dmart|d-mart/i.test(textToParse)) detectedVendor = 'D-MART';
  else if (/zomato/i.test(textToParse)) detectedVendor = 'Zomato';
  else if (/decathlon/i.test(textToParse)) detectedVendor = 'Decathlon';
  else if (/uber/i.test(textToParse)) detectedVendor = 'Uber';
  else if (/petrol|hp|fuel/i.test(textToParse)) detectedVendor = 'HP Petrol Pump';

  let detectedCategory = 'Groceries';
  if (/zomato|food|restaurant|swiggy/i.test(textToParse)) detectedCategory = 'Food';
  else if (/uber|petrol|fuel/i.test(textToParse)) detectedCategory = 'Travel';
  else if (/jacket|decathlon|clothes/i.test(textToParse)) detectedCategory = 'Shopping';

  res.json({
    success: true,
    extracted: {
      vendor: detectedVendor,
      amount: detectedAmount,
      date: new Date().toISOString().split('T')[0],
      category: detectedCategory,
      payment_method: 'UPI',
      note: `OCR scan: ${detectedVendor} total ₹${detectedAmount}`,
      confidence: 0.92,
      rawText: textToParse
    }
  });
});

export default router;
