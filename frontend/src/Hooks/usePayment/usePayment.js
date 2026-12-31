import { useState } from 'react';
import Cookies from 'js-cookie';
import { API_URL } from '../../services/api';

const usePayment = (userProfile) => {
  const [isLoading, setIsLoading] = useState(false);

  const handleCheckout = async (finalTotal) => {
    setIsLoading(true);
    try {
      // Generate Razorpay order ID
      const response = await fetch(`${API_URL}/api/v1/payment/checkout`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${Cookies.get('authToken')}`,
        },
        body: JSON.stringify({ amount: finalTotal * 100 }), // Amount in paise
      });

      if (!response.ok) {
        let errorMessage = 'Failed to initiate checkout. Please try again.';
        try {
          const errorBody = await response.json();
          if (typeof errorBody?.message === 'string' && errorBody.message.trim()) {
            errorMessage = errorBody.message.trim();
          }
        } catch (_) {
          // Keep safe fallback for malformed or non-JSON error responses
        }
        throw new Error(errorMessage);
      }

      const { order, key } = await response.json();
      if (!key) {
        throw new Error('Razorpay key is missing in the response');
      }

      // Razorpay options
      const options = {
        key,
        amount: order.amount,
        currency: order.currency,
        name: 'Marwar Shop',
        description: 'Test Transaction',
        order_id: order.id,
        handler: async (response) => {
          try {
            const verifyResponse = await fetch(`${API_URL}/api/v1/payment/verify`, {
              method: 'POST',
              headers: {
                'Content-Type': 'application/json',
                Authorization: `Bearer ${Cookies.get('authToken')}`,
              },
              body: JSON.stringify(response),
            });

            let verifyResult = null;
            try {
              verifyResult = await verifyResponse.json();
            } catch (_) {
              verifyResult = null;
            }
            if (verifyResponse.ok && verifyResult?.success) {
              alert('Payment successful!');
              window.location.href = '/thank-you';
            } else {
              const verifyError =
                typeof verifyResult?.message === 'string' && verifyResult.message.trim()
                  ? verifyResult.message.trim()
                  : 'Payment verification failed.';
              alert(verifyError);
            }
          } catch (verificationError) {
            console.error('Payment verification error:', verificationError);
            alert('Error verifying payment. Please contact support.');
          }
        },
        prefill: {
          name: userProfile.name,
          email: userProfile.email,
        },
        theme: { color: '#3399cc' },
      };

      /* global Razorpay */
      const rzp = new Razorpay(options);
      rzp.open();
    } catch (error) {
      alert(error.message || 'Something went wrong. Please try again.');
      console.error(error);
    } finally {
      setIsLoading(false);
    }
  };

  return { handleCheckout, isLoading };
};

export default usePayment;