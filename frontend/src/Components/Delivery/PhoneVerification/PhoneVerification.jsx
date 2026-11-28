import React, { useState, useEffect } from 'react';
import { auth } from '../../../Config/firebaseConfig';
import { RecaptchaVerifier, signInWithPhoneNumber } from 'firebase/auth';
import { toast } from 'react-toastify';

const PhoneVerification = ({ mobileNumber, onVerificationComplete }) => {
  const [otp, setOtp] = useState('');
  const [isOtpSent, setIsOtpSent] = useState(false);
  const [confirmationResult, setConfirmationResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const [showRecaptcha, setShowRecaptcha] = useState(true);

  // Initialize ReCaptcha only if not already initialized
  const setupRecaptcha = () => {
    if (!window.recaptchaVerifier) {
      window.recaptchaVerifier = new RecaptchaVerifier(auth, 'recaptcha-container', {
        size: 'invisible',
        'expired-callback': () => {
          toast.error('ReCAPTCHA expired, please try again.');
          if (window.recaptchaVerifier) {
            try {
              window.recaptchaVerifier.clear();
            } catch (error) {
              console.error('Error clearing RecaptchaVerifier:', error);
            }
            window.recaptchaVerifier = null; // Reset reference
          }
        },
      });

      // Patch the internal _reset method to increase timeout to 10 seconds
      if (window.recaptchaVerifier._reset) {
        const originalReset = window.recaptchaVerifier._reset.bind(window.recaptchaVerifier);
        window.recaptchaVerifier._reset = function () {
          clearTimeout(this._timer); // Clear any existing timer
          this._timer = setTimeout(() => {
            if (typeof this._clear === 'function') {
              this._clear();
            }
            if (typeof this._reject === 'function') {
              this._reject("Timeout");
            }
          }, 10000); // Increase timeout to 10 seconds
          this._resolve = undefined;
          this._reject = undefined;
        };
      }
    }
  };

  // Send OTP
  const handleSendOtp = async () => {
    if (!mobileNumber || !/^\+\d{10,15}$/.test(mobileNumber)) {
      toast.error('Please enter a valid phone number with country code.');
      return;
    }

    setLoading(true);
    setupRecaptcha(); // Setup ReCAPTCHA before sending OTP
    const appVerifier = window.recaptchaVerifier;

    try {
      const result = await signInWithPhoneNumber(auth, mobileNumber, appVerifier);
      setConfirmationResult(result); // Store the confirmation result
      setIsOtpSent(true);
      toast.success('OTP sent successfully!');
    } catch (error) {
      console.error('Error sending OTP:', error);
      toast.error('Failed to send OTP. Please try again.');
      if (window.recaptchaVerifier) {
        try {
          window.recaptchaVerifier.clear();
        } catch (clearError) {
          console.error('Error clearing RecaptchaVerifier after failed OTP:', clearError);
        }
        window.recaptchaVerifier = null;
      }
    } finally {
      setLoading(false);
    }
  };

  // Verify OTP
  const handleVerifyOtp = async () => {
    if (!otp || !confirmationResult) {
      toast.error('Please enter the OTP.');
      return;
    }

    setLoading(true);
    try {
      await confirmationResult.confirm(otp); // Confirm the OTP
      onVerificationComplete(true); // Indicate successful verification

      // Remove the reCAPTCHA container from the DOM
      setShowRecaptcha(false);

      // Clear reCAPTCHA after successful OTP verification
      if (window.recaptchaVerifier) {
        try {
          window.recaptchaVerifier.clear();
        } catch (clearError) {
          console.error('Error clearing RecaptchaVerifier after verification:', clearError);
        }
        window.recaptchaVerifier = null; // Reset reference
      }
    } catch (error) {
      console.error('Error verifying OTP:', error);
      if (error.code === 'auth/invalid-verification-code') {
        toast.error('The OTP entered is incorrect. Please try again.');
      } else {
        toast.error('Failed to verify OTP. Please try again.');
      }
    } finally {
      setLoading(false);
    }
  };

  // Cleanup ReCAPTCHA on component unmount
  useEffect(() => {
    return () => {
      if (window.recaptchaVerifier) {
        try {
          window.recaptchaVerifier.clear();
        } catch (error) {
          console.error('Error during component unmount cleanup:', error);
        }
        window.recaptchaVerifier = null;
      }
    };
  }, []);

  return (
    <div className='mb-4'>
      {!isOtpSent ? (
        <div>
          {showRecaptcha && <div id="recaptcha-container"></div>}
          <button onClick={handleSendOtp} disabled={loading} className='mt-3 px-2 py-1 rounded btn-primary'>
            {loading ? 'Sending...' : 'Send OTP'}
          </button>
        </div>
      ) : (
        <div>
          <h3>Enter the OTP</h3>
          <input
            type="text"
            value={otp}
            onChange={(e) => setOtp(e.target.value)}
            placeholder="Enter OTP"
          />
          <button onClick={handleVerifyOtp} disabled={loading}>
            {loading ? 'Verifying...' : 'Verify OTP'}
          </button>
        </div>
      )}
    </div>
  );
};

export default PhoneVerification;