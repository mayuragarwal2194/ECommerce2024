const express = require("express");
const { checkout, verifyPayment } = require("../controllers/paymentController");
const { authMiddleware } = require("../middleware/authMiddleware");
const router = express.Router();

router.post('/checkout', authMiddleware, checkout);
router.post("/verify", authMiddleware, verifyPayment);

module.exports = router;