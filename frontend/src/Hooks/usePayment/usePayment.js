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
        throw new Error('Failed to initiate checkout. Please try again.');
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

            const verifyResult = await verifyResponse.json();
            if (verifyResult.success) {
              alert('Payment successful!');
              window.location.href = '/thank-you';
            } else {
              alert('Payment verification failed.');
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