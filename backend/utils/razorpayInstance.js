const Razorpay = require("razorpay");

const getRazorpayConfig = () => {
  const keyId = typeof process.env.RAZORPAY_KEY_ID === "string" ? process.env.RAZORPAY_KEY_ID.trim() : "";
  const keySecret = typeof process.env.RAZORPAY_KEY_SECRET === "string" ? process.env.RAZORPAY_KEY_SECRET.trim() : "";
  if (!keyId || !keySecret) {
    return null;
  }
  return { keyId, keySecret };
};

let cachedClient = null;
let cachedKeyId = null;
let cachedKeySecret = null;

const getRazorpayClient = () => {
  const config = getRazorpayConfig();
  if (!config) {
    return null;
  }
  if (!cachedClient || cachedKeyId !== config.keyId || cachedKeySecret !== config.keySecret) {
    cachedClient = new Razorpay({
      key_id: config.keyId,
      key_secret: config.keySecret,
    });
    cachedKeyId = config.keyId;
    cachedKeySecret = config.keySecret;
  }
  return cachedClient;
};

// Lazy proxy so missing env vars do not crash server startup before HTTP 503 handling.
const razorpayInstance = {
  orders: {
    create: (...args) => {
      const client = getRazorpayClient();
      if (!client) {
        throw new Error("Razorpay is not configured");
      }
      return client.orders.create(...args);
    },
  },
  payments: {
    fetch: (...args) => {
      const client = getRazorpayClient();
      if (!client) {
        throw new Error("Razorpay is not configured");
      }
      return client.payments.fetch(...args);
    },
  },
  getConfig: getRazorpayConfig,
};

module.exports = razorpayInstance;